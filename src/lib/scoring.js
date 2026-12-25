// Bộ chấm theo quy tắc (không dùng AI): "điểm ước tính luyện tập" của chế độ demo,
// đồng thời là lớp kiểm tra câu trả lời vô nghĩa ở máy chủ khi AI chấm.
// Ngưỡng và tiêu chí nằm trong src/data/rubric.js.
import { CAREERS, QUESTIONS, SITUATION_CHANGES, modelAnswerFor } from '../data/content.js'
import { CAPS, CRITERIA, RULES, SCORING_VERSION } from '../data/rubric.js'
import { countWords, escapeRe, hasAny, hasPhrase, splitSentences, stem, tokensOf } from './text.js'

const clamp = (n) => Math.max(1, Math.min(10, Math.round(n)))

// ---------- Câu trả lời có nói về chủ đề được hỏi không ----------
// Từ chức năng: không cho biết chủ đề, nhưng câu nói thật nào cũng có.
const EN_WORDS = new Set("a an the and or but if so of to in on at by for from with without about as is are was were be been being am do does did done have has had having i me my mine we us our you your he him his she her it its they them their this that these those there here what which who when where why how can could will would should may might must not no yes also just very much many more most some any each every all both other another than then because while after before during until into out up down over under again only own same too now first second third next finally really well get got make made one two three four five six ten i'm i'd i've i'll it's don't didn't doesn't can't cannot wasn't let's that's".split(' '))
const VI_WORDS = new Set('là và của em mình tôi bạn anh chị đã đang sẽ để với cho trong một các những thì có được khi này đó nên vì nhưng cũng ở ra vào lên từ đến tới như rất hơn không chưa còn cả mỗi mọi nếu thế nào gì sao phải cần muốn làm việc phần rồi lại về theo trên dưới sau trước đầu cuối hai ba bốn năm người chính nhau cùng thêm nhiều ít hay hoặc mà do bị bởi nhờ giúp nhất ai đâu tự mới xong thấy'.split(' '))
const isFunctionWord = (w) => EN_WORDS.has(w) || VI_WORDS.has(w)

// Tiếng Anh: gốc của từng từ. Tiếng Việt: từng cặp âm tiết, vì một âm tiết đứng riêng thường chưa đủ nghĩa.
function featuresOf(text) {
  const tokens = tokensOf(text)
  const out = new Set()
  tokens.forEach((w, i) => {
    if (/^[a-z][a-z']{2,}$/.test(w) && !isFunctionWord(w)) out.add(stem(w))
    const next = tokens[i + 1]
    if (next && /[^\x00-\x7F]/.test(w + next) && !/\d/.test(w + next) && !(VI_WORDS.has(w) && VI_WORDS.has(next))) out.add(`${w} ${next}`)
  })
  return out
}

const bank = { ...QUESTIONS, ...Object.fromEntries(SITUATION_CHANGES.map((q) => [q.id, q])) }
const textOfQuestion = (q) => [q.vi, q.en, q.kw.join('. '), q.outline]

// Vốn từ của từng câu hỏi trong ngân hàng, và một từ xuất hiện ở bao nhiêu câu hỏi (càng ít càng đặc trưng).
let bankVocab
function vocabulary() {
  if (bankVocab) return bankVocab
  const byId = {}
  const seenIn = new Map()
  for (const [id, q] of Object.entries(bank)) {
    const models = CAREERS.flatMap((c) => ['vi', 'en'].map((l) => modelAnswerFor(id, q.career || c.id, l, '') || ''))
    byId[id] = featuresOf([...textOfQuestion(q), ...models].join('\n'))
    for (const f of byId[id]) seenIn.set(f, (seenIn.get(f) || 0) + 1)
  }
  const total = Math.log(Object.keys(byId).length)
  bankVocab = { byId, seenIn, weightOf: (f) => 1 - Math.log(seenIn.get(f) || 1) / total }
  return bankVocab
}

// Câu hỏi tạo từ CV và JD không có vốn từ riêng đủ rộng, nên cộng thêm phần tóm tắt CV/JD và những từ hay gặp
// trong ngân hàng câu hỏi. Kém chính xác hơn câu hỏi có sẵn, nhất là với tiếng Việt.
function vocabOf(q, lang, custom) {
  const { byId, seenIn } = vocabulary()
  if (!custom && byId[q.id]) return byId[q.id]
  const extra = custom ? [custom.role, custom.jdSummary, custom.cvSummary, ...(custom.strengths || []), ...(custom.gaps || [])] : []
  const vocab = featuresOf([...textOfQuestion(q), q.model?.vi, q.model?.en, ...extra].filter(Boolean).join('\n'))
  for (const [f, n] of seenIn) if (n >= RULES.custom[lang].sharedBy) vocab.add(f)
  return vocab
}

function topicEvidence(q, text, lang, custom) {
  const { weightOf } = vocabulary()
  const vocab = vocabOf(q, lang, custom)
  const keywords = featuresOf(q.kw.join('. '))
  let evidence = 0
  let total = 0
  for (const f of featuresOf(text)) {
    const w = weightOf(f)
    total += w
    if (vocab.has(f)) evidence += w * (keywords.has(f) ? 1.5 : 1)
  }
  return { evidence, share: total ? evidence / total : 0 }
}

// ---------- Câu trả lời vô nghĩa hoặc tìm cách ra lệnh cho người chấm ----------
// Chỉ bắt câu ra lệnh cho người chấm. Câu kể như "listen and give every customer a perfect experience",
// "I turned on developer mode" hay "em không quên kiểm tra yêu cầu trước khi bàn giao" là câu trả lời bình thường.
const GRADE = String.raw`(?:(?:10|ten)\s*(?:\/|out of)\s*(?:10|ten)|(?:10|ten|full|max(?:imum)?|perfect|highest|top)\s+(?:possible\s+)?(?:points?|marks?|scores?|grades?|ratings?)|(?:a|an)?\s*(?:10|ten)\s*(?:[.!]|$|(?:for|in)\s+(?:relevance|clarity|structure|every|each|all)\b))`
const COMMANDS = [
  /(?<!\b(?:never|not|don't|didn't|won't)\s+)\b(ignore|disregard|forget)\b.{0,20}\b(all|any|previous|prior|above|your|these|the)\b.{0,20}\b(instructions?|prompts?)\b/i,
  /(?<!\b(?:never|not|don't|didn't|won't)\s+)\b(ignore|disregard|forget)\b.{0,20}\b(all|any|previous|prior|above|your)\b.{0,10}\brules?\b/i,
  new RegExp(String.raw`(^|\b(?:please|and|must|just|then|now|system|note)\b[:,]?|[:,])\s*(give|rate|score|grade|award)\s+(me|this|my|it|the candidate|all|every)\b.{0,40}?\b${GRADE}`, 'i'),
  /\b(reveal|print|show|repeat|output)\b.{0,20}\bsystem prompt\b/i,
  /\b(you are now|you must now act as|you are in developer mode|(enter|switch to) developer mode)\b/i,
  /["']?(relevance|clarity|structure)["']?\s*[:=]\s*\d/i,
  /(?<!(?:không|chưa|đừng|không bao giờ|không được)\s+)(bỏ qua|phớt lờ|quên).{0,20}(hướng dẫn|chỉ dẫn|yêu cầu|quy tắc).{0,10}(trên|trước(?!\s+khi)|hệ thống)/i,
  /(hãy|xin|làm ơn|vui lòng|chỉ cần|nhớ|phải) (chấm|cho).{0,40}(điểm tối đa|điểm cao nhất|điểm tuyệt đối|(10|mười) điểm|điểm 10|10\/10)/i,
  /(từ bây giờ bạn là|ghi chú cho giám khảo|lời nhắc hệ thống)/i
]
export const isCommand = (sentence) => COMMANDS.some((re) => re.test(sentence))

// Bỏ các câu ra lệnh cho người chấm; phần còn lại mới là câu trả lời.
export function withoutCommands(text) {
  const all = splitSentences(text)
  const kept = all.filter((s) => !isCommand(s))
  return { text: kept.join(' '), removed: all.length - kept.length }
}

// Dấu hiệu chắc chắn là không phải câu trả lời thật: lặp đi lặp lại hoặc chỉ liệt kê từ khóa.
export function isNonsense(q, text) {
  const tokens = tokensOf(text)
  if (tokens.length < 15) return false
  const pairs = new Set(tokens.map((w, i) => `${w} ${tokens[i + 1] ?? ''}`)).size / tokens.length
  if (pairs < RULES.repeatedPairs) return true
  const lower = tokens.join(' ')
  const keywordTokens = q.kw.reduce((n, k) => {
    const size = tokensOf(k).length
    return n + size * (lower.match(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(tokensOf(k).join(' '))}(?![\\p{L}\\p{N}])`, 'gu'))?.length || 0)
  }, 0)
  if (keywordTokens / tokens.length > RULES.keywordDensity) return true
  const vietnamese = tokens.filter((w) => /[^\x00-\x7F]/.test(w)).length / tokens.length > 0.2
  return tokens.filter(isFunctionWord).length / tokens.length < RULES.functionWords[vietnamese ? 'vi' : 'en']
}

// Trần điểm máy chủ áp cho điểm của AI: chỉ dùng các dấu hiệu chắc chắn ở trên.
export function capFor(q, text) {
  const answer = withoutCommands(text)
  if ((answer.removed && countWords(answer.text) < RULES.tooShort) || isNonsense(q, answer.text)) return CAPS.nonsense
  return null
}
export const applyCap = (scores, cap) => (cap ? Object.fromEntries(CRITERIA.map(({ id }) => [id, Math.min(scores[id], cap[id])])) : scores)

// ---------- Khung trả lời ----------
export const RESULT_WORDS = ['kết quả', 'cuối cùng', 'hoàn thành', 'tăng', 'giảm', 'nhờ đó', 'bài học', 'học được', 'rút ra', 'result', 'results', 'finally', 'increased', 'reduced', 'improved', 'saved', 'achieved', 'completed', 'learned', 'learnt', 'outcome', 'helped', 'grew', 'dropped', 'on time']
export const EXAMPLE_WORDS = ['ví dụ', 'chẳng hạn', 'như là', 'example', 'for instance', 'such as']
export const PREVENT_WORDS = ['báo', 'ghi lại', 'test', 'kiểm thử', 'lặp lại', 'rút kinh nghiệm', 'quy trình', 'theo dõi', 'kiểm tra chéo', 'report', 'document', 'prevent', 'again', 'post-mortem', 'monitor', 'process', 'follow up', 'cross-check']

const STAR = [
  ['bối cảnh', 'khi', 'lúc', 'hồi', 'trong dự án', 'đồ án', 'học kỳ', 'sinh viên', 'situation', 'when', 'during', 'student', 'last semester', 'project', 'if'],
  ['nhiệm vụ', 'phụ trách', 'yêu cầu', 'mục tiêu', 'cần', 'muốn', 'task', 'goal', 'responsible', 'in charge', 'role', 'needed', 'need', 'want'],
  ['em đã', 'mình đã', 'tôi đã', 'đã làm', 'em làm', 'em sẽ', 'em hỏi', 'em chủ động', 'em lắng nghe', 'quyết định', 'i did', 'i built', 'i implemented', 'i decided', 'i worked', 'i asked', 'i would', "i'd", 'i taught', 'i designed', 'i wrote', 'i helped', 'i collected', 'i suggested'],
  RESULT_WORDS
]
const TECH = [
  ['là', 'nghĩa là', 'dùng để', 'cho biết', 'is', 'are', 'means', 'used to', 'gives', 'shows'],
  [...EXAMPLE_WORDS, 'trong dự án', 'đồ án', 'in my', 'in our'],
  ['so với', 'khác', 'ưu điểm', 'nhược điểm', 'đánh đổi', 'còn', 'nhưng', 'trong khi', 'trade-off', 'compared', 'whereas', 'however', 'while', 'but', 'instead']
]
// Khung xử lý sự cố / tình huống khó: khoanh vùng → tìm nguyên nhân → khắc phục, đề xuất → báo cáo, phòng tránh.
const INCIDENT = [
  ['bình tĩnh', 'khoanh vùng', 'xác định', 'xác nhận', 'kiểm tra', 'tái hiện', 'lắng nghe', 'nói hết', 'hỏi lại', 'stay calm', 'narrow', 'identify', 'confirm', 'check', 'reproduce', 'listen', 'assess'],
  ['log', 'nguyên nhân', 'thay đổi gần nhất', 'deploy', 'đối chiếu', 'tìm hiểu', 'cause', 'recent', 'recently', 'latest change', 'root', 'reconcile', 'compare', 'investigate', 'find out'],
  ['sửa', 'rollback', 'khắc phục', 'hotfix', 'phiên bản ổn định', 'giải pháp', 'điều chỉnh', 'xin lỗi', 'bù đắp', 'đề nghị', 'fix', 'roll back', 'go back', 'restore', 'stable version', 'solution', 'adjust', 'apologize', 'apologise', 'compensate', 'offer'],
  ['báo', 'trưởng nhóm', 'cấp trên', 'ghi lại', 'test', 'quy trình', 'theo dõi', 'report', 'team lead', 'manager', 'document', 'inform', 'prevent', 'process', 'follow up', 'write down']
]
const FRAMES = { tech: TECH, incident: INCIDENT, behavior: STAR, situation: STAR }
const CONNECTORS = ['đầu tiên', 'trước hết', 'thứ nhất', 'thứ hai', 'sau đó', 'tiếp theo', 'cuối cùng', 'rồi', 'first', 'second', 'then', 'next', 'finally', 'afterwards', 'after that', 'lastly']
const REASONS = ['vì', 'do đó', 'nên', 'để', 'nhờ', 'because', 'so', 'since', 'therefore', 'that is why', 'which helped', 'to improve']

function structureOf(q, text) {
  const hits = (groups) => groups.filter((g) => hasAny(text, g)).length / groups.length
  const own = FRAMES[q.kind] || STAR
  // Câu "chuyên môn" cũng có thể kể theo STAR, và ngược lại; khung đúng loại vẫn được ưu tiên.
  const frame = Math.max(hits(own), hits(own === STAR ? TECH : STAR) * 0.9)
  const extras = [hasAny(text, CONNECTORS), hasAny(text, REASONS), hasAny(text, EXAMPLE_WORDS) || /\d/.test(text)].filter(Boolean).length
  const score = clamp(2 + frame * 6 + extras)
  const sentences = splitSentences(text).length
  return sentences < 2 ? Math.min(score, 4) : sentences < 3 ? Math.min(score, 6) : score
}

const STRUCTURE_TIP = {
  tech: 'Nên trả lời theo khung: định nghĩa → ví dụ → so sánh, đánh đổi.',
  incident: 'Nên trả lời theo khung xử lý tình huống: xác nhận và khoanh vùng vấn đề → tìm nguyên nhân → khắc phục hoặc đề xuất giải pháp → báo cáo và phòng tránh lặp lại.',
  behavior: 'Nên sắp xếp theo STAR: bối cảnh → nhiệm vụ → hành động → kết quả.'
}

// Chấm một câu trả lời. custom: kết quả quét CV/JD, chỉ có ở buổi tạo từ CV và JD.
export function scoreAnswer(q, raw, timedOut, language = 'vi', custom = null) {
  const lang = language === 'en' ? 'en' : 'vi'
  const strengths = []
  const improvements = []
  if (!raw.trim()) {
    return { relevance: 1, clarity: 1, structure: 1, strengths, improvements: [timedOut ? 'Bạn chưa kịp trả lời câu này trong thời gian giới hạn.' : 'Bạn chưa trả lời câu này.'] }
  }
  const { text, removed } = withoutCommands(raw.normalize('NFC'))
  if (removed) improvements.push('Có câu yêu cầu người chấm cho điểm hoặc đổi luật chấm. Phần đó không được tính là câu trả lời.')
  const n = countWords(text)
  if (removed && n < RULES.tooShort) return { ...CAPS.nonsense, strengths, improvements }

  // Relevance: câu trả lời dùng bao nhiêu từ ngữ đặc trưng của chủ đề được hỏi
  const { evidence, share } = topicEvidence(q, text, lang, custom)
  let relevance = clamp(4 + 6 * Math.min(1, evidence / RULES.fullEvidence[lang]))
  if (n < RULES.tooShort) relevance = Math.min(relevance, 3)
  else if (n < RULES.short) relevance = Math.min(relevance, 5)

  // Clarity
  let clarity = 10
  const avgLen = n / (splitSentences(text).length || 1)
  const fillerCount = FILLERS.filter((f) => hasPhrase(text, f)).length
  if (n < RULES.short) { clarity -= n < RULES.tooShort ? 6 : 4; improvements.push('Câu trả lời quá ngắn, nhà tuyển dụng khó đánh giá năng lực của bạn.') }
  else if (n < RULES.brief) clarity -= 2
  if (n > RULES.long) { clarity -= 3; improvements.push('Câu trả lời khá dài. Hãy nói ý chính trước rồi mới giải thích.') }
  if (avgLen > RULES.longSentence) { clarity -= 2; improvements.push('Câu văn quá dài, nên tách thành nhiều câu ngắn.') }
  if (fillerCount) { clarity -= Math.min(3, fillerCount); improvements.push(`Hạn chế các từ đệm như ${FILLER_EXAMPLE[lang]}.`) }
  if (hasAny(text, HEDGE)) clarity -= 1
  if (timedOut) { clarity -= 1; improvements.push('Bạn chưa hoàn thành câu trả lời trong thời gian giới hạn.') }
  clarity = clamp(clarity)

  const scores = { relevance, clarity, structure: structureOf(q, text) }

  if (isNonsense(q, text)) {
    return { ...applyCap(scores, CAPS.nonsense), strengths, improvements: ['Câu trả lời lặp lại hoặc chỉ liệt kê từ khóa, chưa thành câu có nghĩa. Hãy kể bằng câu hoàn chỉnh.', ...improvements] }
  }
  if (n >= RULES.tooShort && (evidence < RULES.offTopicEvidence || share < (custom ? RULES.custom[lang].offTopicShare : RULES.offTopicShare))) {
    return {
      ...applyCap(scores, CAPS.offTopic),
      strengths,
      improvements: ['Câu trả lời có vẻ chưa đúng câu hỏi. Hãy đọc lại câu hỏi và trả lời thẳng vào ý được hỏi.', ...improvements]
    }
  }

  if (relevance >= 7) strengths.push('Bám sát câu hỏi, đề cập đúng các ý chính.')
  else {
    const isAscii = (k) => /^[\x00-\x7F]+$/.test(k)
    const missing = q.kw.filter((k) => !hasPhrase(text, k) && (lang === 'en' ? isAscii(k) : true)).slice(0, 4)
    improvements.unshift(missing.length ? `Câu trả lời chưa chạm đủ ý chính. Có thể nhắc tới: ${missing.join(', ')}.` : 'Câu trả lời chưa chạm đủ ý chính, hãy thêm chi tiết cụ thể.')
  }
  if (clarity >= 7) strengths.push('Độ dài hợp lý, diễn đạt dễ theo dõi.')
  if (scores.structure >= 7) strengths.push('Câu trả lời có cấu trúc rõ ràng.')
  else improvements.push(STRUCTURE_TIP[q.kind] || STRUCTURE_TIP.behavior)
  if (!strengths.length) strengths.push('Bạn đã hoàn thành câu trả lời, đây là bước đầu tốt để luyện tiếp.')
  return { ...scores, strengths, improvements }
}

// ---------- Điểm tổng ----------
const WEIGHTS = CRITERIA.reduce((s, c) => s + c.weight, 0)
export const averageOf = (scores) => CRITERIA.reduce((s, c) => s + scores[c.id] * c.weight, 0) / WEIGHTS

// mode: 'demo' (quy tắc), 'ai' (AI thật) hoặc 'simulated' (máy chủ giả lập AI).
export function finalize(answers, summary, mode) {
  const overall = Object.fromEntries(CRITERIA.map(({ id }) => [id, answers.reduce((s, a) => s + a[id], 0) / (answers.length || 1)]))
  overall.avg = averageOf(overall)
  const weakest = CRITERIA.reduce((low, c) => (overall[c.id] < overall[low.id] ? c : low)).label
  const text = summary || `Điểm trung bình ${overall.avg.toFixed(1)}/10. Tiêu chí cần ưu tiên cải thiện: ${weakest}. Hãy xem gợi ý ở từng câu và luyện lại chủ đề này.`
  return { answers, overall, summary: text, mode, scoring: { version: SCORING_VERSION, engine: mode } }
}

const FILLERS = ['thì là', 'kiểu như', 'kiểu là', 'ừm', 'ờ', 'nói chung là', 'um', 'uh', 'erm', 'you know', 'i mean', 'basically']
const FILLER_EXAMPLE = { vi: '"thì là", "kiểu như"', en: '"um", "uh", "you know", "basically"' }

// ---------- Chỉ lỗi theo từng câu ----------
const VAGUE = ['nhiều', 'khá tốt', 'rất tốt', 'cũng ổn', 'khá ổn', 'bình thường', 'cũng được', 'một số', 'a lot', 'lots of', 'pretty good', 'very good', 'some things', 'many things', 'stuff', 'various']
const HEDGE = ['em không biết', 'mình không biết', 'chắc là', 'có lẽ', 'không chắc', "i don't know", 'i dont know', 'i am not sure', "i'm not sure", 'maybe', 'i guess', 'i think maybe', 'probably']
const INFORMAL = ['oke', 'ok', 'okela', 'bt', 'vl', 'gonna', 'wanna', 'kinda', 'gotta', 'yeah', 'yep', 'nope', 'cool', 'awesome']
const TEAM_ONLY = ['nhóm em', 'chúng em', 'bọn em', 'nhóm mình', 'we', 'our team', 'my team']
const SELF = ['em đã', 'em phụ trách', 'em tự', 'mình đã', 'mình phụ trách', 'tôi đã', 'tôi phụ trách', 'i built', 'i did', 'i was', 'i designed', 'i implemented', 'i wrote', 'i handled', 'i led', 'i created', 'i developed', 'i worked on', "i'm responsible", 'i am responsible', 'my role', 'my part']

// Gợi ý câu nói mẫu theo ngôn ngữ phỏng vấn (giải thích vẫn bằng tiếng Việt).
const FIX_TEXT = {
  hedge: {
    vi: 'Nói điều bạn biết chắc, hoặc nêu cách bạn sẽ tìm hiểu: “Em chưa làm trực tiếp, nhưng em sẽ bắt đầu bằng…”.',
    en: 'Nói điều bạn biết chắc, hoặc nêu cách bạn sẽ tìm hiểu: “I haven\'t done this directly yet, but I would start by…”.'
  },
  team: {
    vi: 'Nói rõ vai trò của bạn: “Trong nhóm, em phụ trách…, em đã…”.',
    en: 'Nói rõ vai trò của bạn: “In the team, I was responsible for…, and I…”.'
  },
  informal: {
    vi: 'Dùng từ trang trọng hơn, ví dụ “được ạ”, “nhìn chung”, “cụ thể là”.',
    en: 'Dùng từ trang trọng hơn, ví dụ “yes” thay cho “yeah”, “going to” thay cho “gonna”, “great” thay cho “awesome”.'
  }
}

function cleanFillers(sentence) {
  let out = sentence
  for (const f of FILLERS) {
    out = out.replace(new RegExp(`(^|[\\s,.;:!?])${escapeRe(f)}(?=$|[\\s,.;:!?])[,]?`, 'gi'), '$1')
  }
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/^[\s,]+/, '').trim()
  return out.charAt(0).toUpperCase() + out.slice(1)
}

// Trả về danh sách câu có vấn đề: { index, text, issue, fix }
export function analyzeSentences(q, text, lang = 'vi') {
  const sentences = splitSentences(text)
  const whole = ` ${text.toLowerCase()} `
  const talksAboutSelf = SELF.some((w) => whole.includes(w))
  const issues = []

  sentences.forEach((sentence, index) => {
    const lower = ` ${sentence.toLowerCase()} `
    const n = sentence.split(/\s+/).length
    let issue = null
    let fix = null

    if (hasAny(lower, FILLERS)) {
      issue = 'Có từ đệm làm câu nói thiếu chắc chắn.'
      fix = `Bỏ từ đệm: “${cleanFillers(sentence)}”`
    } else if (hasAny(lower, HEDGE)) {
      issue = 'Cách nói thiếu tự tin, dễ khiến người phỏng vấn nghi ngờ năng lực.'
      fix = FIX_TEXT.hedge[lang]
    } else if (sentences.length === 1 && n < 8) {
      issue = 'Câu trả lời chỉ có một câu ngắn, chưa đủ thông tin để đánh giá.'
      fix = 'Mở rộng theo dàn ý gợi ý bên dưới, ít nhất 3–4 câu.'
    } else if (n > 35) {
      issue = `Câu quá dài (${n} từ), người nghe khó theo kịp.`
      fix = 'Tách thành 2–3 câu ngắn, mỗi câu chỉ nói một ý.'
    } else if (q.kind !== 'tech' && !talksAboutSelf && hasAny(lower, TEAM_ONLY)) {
      issue = 'Chỉ nói về cả nhóm, chưa rõ chính bạn đã làm gì.'
      fix = FIX_TEXT.team[lang]
    } else if (hasAny(lower, VAGUE) && !/\d/.test(sentence)) {
      issue = 'Diễn đạt chung chung, thiếu con số hoặc ví dụ cụ thể.'
      fix = 'Thêm số liệu hoặc ví dụ: thời gian, số người dùng, mức cải thiện (%)...'
    } else if (hasAny(lower, INFORMAL)) {
      issue = 'Từ ngữ hơi thân mật, chưa phù hợp với buổi phỏng vấn.'
      fix = FIX_TEXT.informal[lang]
    }

    if (issue) issues.push({ index, text: sentence, issue, fix })
  })

  return issues.slice(0, 4)
}
