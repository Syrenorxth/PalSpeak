// Người phỏng vấn dùng AI thật (qua /api/chat, xem functions/api/chat.js).
import { PERSONAS, TOPICS, POSITIONS, COMPANIES, REVERSE_QUESTION, careerById, careerOf } from '../data/content.js'
import { finalize, splitSentences, buildPlan } from './mockEngine.js'
import { storage } from '../services/storage.js'

/* global __AI_ENABLED__ */
export const AI_ENABLED = typeof __AI_ENABLED__ !== 'undefined' && __AI_ENABLED__

const END = '[KẾT THÚC]'
const SITUATION = '[TÌNH HUỐNG]'
const REVERSE = '[HỎI LẠI]'
const NO_ANSWER = '(không trả lời)'
const CLIENT_TIMEOUT = 75_000 // dài hơn thời gian chờ của máy chủ để nhận được thông báo lỗi rõ ràng

const CLOSING = {
  vi: 'Cảm ơn bạn, buổi phỏng vấn kết thúc tại đây.',
  en: 'Thank you, that is all for today.'
}

// Mã truy cập AI trong giai đoạn thử nghiệm, lưu trên trình duyệt này.
const ACCESS_KEY = 'palspeak:ai-access-code'
export const getAccessCode = () => storage.get(ACCESS_KEY, '')
export const setAccessCode = (code) => (code.trim() ? storage.set(ACCESS_KEY, code.trim()) : storage.remove(ACCESS_KEY))

export async function chat(messages, temperature = 0.7, signal) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  let tooSlow = false
  const timer = setTimeout(() => { tooSlow = true; cancel() }, CLIENT_TIMEOUT)
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel)
  const code = getAccessCode()
  let res
  let data
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(code ? { 'X-Access-Code': encodeURIComponent(code) } : {}) },
      body: JSON.stringify({ messages, temperature }),
      signal: controller.signal
    })
    data = await res.json().catch((e) => { if (controller.signal.aborted) throw e; return null })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new Error(tooSlow ? 'AI phản hồi quá lâu.' : 'Không kết nối được với máy chủ. Hãy kiểm tra mạng.', { cause: e })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
  if (!res.ok) {
    const error = new Error(typeof data?.error === 'string' ? data.error : `Máy chủ AI trả lỗi ${res.status}.`)
    error.status = res.status
    error.code = data?.code
    throw error
  }
  const text = data?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw new Error('AI không trả về nội dung.')
  return text.trim()
}

// Phần giới thiệu bối cảnh: buổi theo lộ trình (doanh nghiệp mô phỏng + chủ đề)
// hoặc buổi tạo từ CV và JD của chính sinh viên (ctx.custom, xem lib/cvJd.js).
function contextLines(ctx) {
  const career = careerById(ctx.careerId || careerOf(ctx.companyId))
  if (ctx.custom) {
    const c = ctx.custom
    return `Doanh nghiệp: ${c.company || 'doanh nghiệp đăng tin tuyển dụng (JD) bên dưới'}.
Ngành: ${career.name}.
Vị trí ứng tuyển: ${c.role} (cấp độ ${c.level}).
Buổi phỏng vấn được tạo từ CV của ứng viên và mô tả công việc (JD) họ tự gửi. Khi hỏi đào sâu, hãy bám vào chi tiết thật trong CV và yêu cầu trong JD.
Tóm tắt JD: ${c.jdSummary}
Tóm tắt CV: ${c.cvSummary}${c.jdText ? `\nJD (trích):\n"""${c.jdText}"""` : ''}${c.cvText ? `\nCV (trích):\n"""${c.cvText}"""` : ''}`
  }
  const topic = TOPICS.find((t) => t.id === ctx.topicId)
  const company = COMPANIES.find((c) => c.id === ctx.companyId)
  return `Doanh nghiệp: ${company.name} (${company.kind}, mức độ ${company.level}). ${company.desc}
Ngành: ${career.name}.
Vị trí ứng tuyển: ${ctx.position} (${POSITIONS[ctx.position]}).
Chủ đề: ${topic.name}. Mục tiêu: ${topic.goal}`
}

function systemPrompt(ctx, plan) {
  const persona = PERSONAS[ctx.personaId]
  const topic = TOPICS.find((t) => t.id === ctx.topicId)
  const lang = ctx.language === 'en' ? 'en' : 'vi'
  const language = lang === 'en'
    ? 'English'
    : 'Tiếng Việt, giữ nguyên thuật ngữ chuyên ngành tiếng Anh như cách người phỏng vấn ở Việt Nam thường nói'
  const order = plan
    .map((q, i) => `${i + 1}. [${q.stage}]${q.bridge ? ` Câu chuyển ý trước khi hỏi: "${q.bridge[lang]}".` : ''} Câu hỏi: "${q[lang]}"`)
    .join('\n')

  return `Bạn đóng vai người phỏng vấn trong PalSpeak, nền tảng luyện phỏng vấn cho sinh viên Việt Nam ở nhiều ngành nghề.
Vai của bạn: ${persona.name} – ${persona.role}. Phong cách: ${persona.trait}.
${contextLines(ctx)}
Ngôn ngữ phỏng vấn: ${language}.

Buổi phỏng vấn đi theo đúng trình tự của một buổi phỏng vấn thật. Hỏi ĐÚNG ${plan.length} câu hỏi chính sau, ĐÚNG thứ tự, không thêm câu chính khác, không đảo thứ tự:
${order}

Quy tắc:
1. Mỗi lượt chỉ hỏi MỘT câu, tối đa 60 từ. Có thể diễn đạt lại câu hỏi cho tự nhiên theo phong cách của vai, nhưng giữ nguyên ý.
2. Lượt đầu tiên: chào ngắn theo đúng phong cách của vai, rồi hỏi câu chính thứ nhất.
3. Khi chuyển sang câu chính tiếp theo: cảm ơn thật ngắn, nói câu chuyển ý (nếu có) rồi hỏi câu đó.
4. Nếu câu trả lời mơ hồ, quá ngắn hoặc thiếu kết quả cụ thể, hỏi thêm tối đa MỘT câu đào sâu cho câu chính đó, bám vào chính điều ứng viên vừa nói.
${topic?.situationChange ? `5. Câu chính cuối cùng là tình huống thay đổi. Bắt đầu lượt đó bằng "${SITUATION}".` : '5. Không có tình huống thay đổi trong buổi này.'}
6. Không nhận xét, không chấm điểm, không gợi ý đáp án trong lúc phỏng vấn.
7. Khi ứng viên đã trả lời xong câu chính cuối cùng (và câu đào sâu nếu có), bắt đầu lượt bằng "${REVERSE}" rồi hỏi đúng ý: "${REVERSE_QUESTION[lang]}"
8. Sau khi ứng viên trả lời lượt đó: nếu họ có hỏi thì trả lời ngắn gọn 1–2 câu theo vai, cảm ơn và kết thúc bằng đúng chuỗi "${END}".
9. Nếu ứng viên trả lời lạc đề hoặc không nghiêm túc, nhắc nhẹ và hỏi lại.
10. Mỗi lượt hỏi câu chính bắt đầu bằng "[CÂU n]", n là số thứ tự câu chính ở trên. Lượt đào sâu hoặc hỏi lại thì không ghi.`
}

// Tách các dấu hiệu điều khiển ([CÂU n], [HỎI LẠI]...) khỏi lời người phỏng vấn.
function toMessage(raw) {
  const done = raw.includes(END)
  const kind = done ? 'closing' : raw.includes(REVERSE) ? 'reverse' : raw.includes(SITUATION) ? 'situation' : 'question'
  const marker = raw.match(/\[\s*CÂU\s*(\d+)\s*\]/i)
  const text = [END, REVERSE, SITUATION].reduce((t, m) => t.replaceAll(m, ''), raw).replace(/\[\s*CÂU\s*\d+\s*\]/gi, '').trim()
  return { done, number: marker ? Number(marker[1]) : null, message: { role: 'interviewer', kind, text, ask: !done } }
}

export function createAiSession(ctx) {
  const plan = ctx.custom ? ctx.custom.plan : buildPlan(ctx.topicId, ctx.careerId || careerOf(ctx.companyId))
  return {
    ctx,
    plan,
    messages: [{ role: 'system', content: systemPrompt(ctx, plan) }],
    turns: 0,
    transcript: [],
    index: 0, // câu chính đang hỏi
    guessed: false, // có lần phải đoán thứ tự câu vì AI quên ghi [CÂU n]
    answers: plan.map(() => []), // câu trả lời gốc theo từng câu chính, dùng khi chuyển sang chế độ demo
    reverseAsked: false,
    localReverse: false,
    reverse: null
  }
}

// Bản nháp lưu trên trình duyệt: bỏ lời nhắc hệ thống và nội dung CV/JD, khi mở lại sẽ dựng lại lời nhắc.
export function packAiSession(session) {
  const { ctx, messages, ...rest } = session
  return { ...rest, messages: messages.slice(1) }
}

export function unpackAiSession(ctx, saved) {
  return { ...saved, ctx, messages: [{ role: 'system', content: systemPrompt(ctx, saved.plan) }, ...saved.messages] }
}

// Chuyển buổi đang dở sang chế độ demo, giữ nguyên câu hỏi và mọi câu đã trả lời.
export function toDemoSession(session) {
  const { ctx, plan, index, reverseAsked, reverse } = session
  return { ctx, plan, index, reverseAsked, reverse, answers: session.answers.map((a) => [...a]), followUpAsked: session.answers[index].length > 0 }
}

// Mỗi câu chính có thể kèm một câu đào sâu, cộng thêm vài lượt nhắc lại khi lạc đề.
const maxTurns = (session) => session.plan.length * 2 + 3

const wordsOf = (t) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])

// Lượt vừa nhận là câu chính thứ mấy? Ưu tiên dấu [CÂU n]; nếu AI quên ghi thì đoán theo nội dung.
function indexAfter(session, { number, message }) {
  const { index, plan, ctx } = session
  const last = plan.length - 1
  if (message.kind === 'situation' && plan[last].kind === 'situation') return last
  if (number) return Math.max(index, Math.min(last, number - 1))
  if (index === last) return last
  if (session.answers[index].length > 1) return index + 1 // đã có câu đào sâu
  const next = wordsOf(plan[index + 1][ctx.language] || '')
  const said = wordsOf(message.text)
  const shared = [...next].filter((w) => said.has(w)).length
  return next.size && shared / next.size >= 0.5 ? index + 1 : index
}

export async function aiStart(session, signal) {
  const opening = { role: 'user', content: 'Bắt đầu buổi phỏng vấn.' }
  const raw = await chat([...session.messages, opening], 0.7, signal)
  const { message } = toMessage(raw)
  const first = { ...message, kind: 'question', ask: true, text: message.text || session.plan[0][session.ctx.language] }
  session.messages.push(opening, { role: 'assistant', content: raw })
  session.turns = 1
  session.transcript.push({ who: 'Người phỏng vấn', text: first.text })
  return [first]
}

// Chỉ ghi vào session sau khi AI trả lời thành công, nên khi lỗi có thể gọi lại y nguyên.
export async function aiReply(session, answer, timedOut, spoken = false, signal) {
  const lang = session.ctx.language === 'en' ? 'en' : 'vi'
  const content = timedOut ? `${answer || NO_ANSWER}\n(Ứng viên hết thời gian trả lời)` : answer
  const said = { role: 'user', content }

  // Vừa trả lời lượt "Bạn có câu hỏi nào không?": luôn kết thúc, và không đưa vào phần chấm điểm.
  if (session.reverseAsked) {
    const text = session.localReverse ? '' : toMessage(await chat([...session.messages, said], 0.7, signal)).message.text
    session.spoken = session.spoken || spoken
    session.reverse = { text: answer, timedOut, spoken }
    return { done: true, messages: [{ role: 'interviewer', kind: 'closing', text: text || CLOSING[lang], ask: false }] }
  }

  const raw = session.turns < maxTurns(session) ? await chat([...session.messages, said], 0.7, signal) : null
  session.spoken = session.spoken || spoken
  session.messages.push(said)
  session.transcript.push({ who: 'Ứng viên', text: content })
  session.answers[session.index].push({ text: answer, timedOut, spoken })

  const next = raw === null ? null : toMessage(raw)
  if (raw !== null) {
    session.messages.push({ role: 'assistant', content: raw })
    session.turns += 1
  }
  // Hết lượt, hoặc AI kết thúc mà quên mời ứng viên hỏi lại: app tự hỏi câu cuối buổi.
  if (!next || next.done) {
    session.reverseAsked = true
    session.localReverse = true
    return { done: false, messages: [{ role: 'interviewer', kind: 'reverse', text: REVERSE_QUESTION[lang], ask: true }] }
  }
  const { message } = next
  if (message.kind === 'reverse') {
    session.reverseAsked = true
    return { done: false, messages: [{ ...message, text: message.text || REVERSE_QUESTION[lang] }] }
  }
  const index = indexAfter(session, next)
  if (index !== session.index && !next.number) session.guessed = true
  session.index = index
  if (!message.text) message.text = session.plan[session.index][lang]
  session.transcript.push({ who: 'Người phỏng vấn', text: message.text })
  return { done: false, messages: [message] }
}

export function parseJson(text) {
  const cleaned = text.replace(/```json|```/g, '')
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  try {
    if (start < 0 || end < start) throw new Error('no json')
    return JSON.parse(cleaned.slice(start, end + 1))
  } catch (e) {
    throw new Error('Không đọc được kết quả AI trả về.', { cause: e })
  }
}

// ---------- Làm sạch dữ liệu AI trả về: không tin kiểu dữ liệu của bất kỳ trường nào ----------
export const cleanText = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
export const cleanList = (v, max = 6) => (Array.isArray(v) ? v : [v]).map(cleanText).filter(Boolean).slice(0, max)

function cleanScore(v) {
  const n = parseFloat(v)
  if (!Number.isFinite(n)) throw new Error('AI trả về điểm không hợp lệ.')
  return Math.max(1, Math.min(10, Math.round(n)))
}

export function cleanEvaluation(data, session) {
  const rows = (Array.isArray(data?.answers) ? data.answers : []).filter((a) => a && typeof a === 'object' && !Array.isArray(a))
  if (!rows.length) throw new Error('AI không trả về phần chấm điểm.')
  // Ghép từng dòng chấm với câu chính trong buổi: đủ mọi câu, chỉ các câu đã hỏi, hoặc chỉ các câu có trả lời.
  const all = session.plan.map((_, i) => i)
  const asked = all.filter((i) => session.answers[i].length)
  const replied = asked.filter((i) => session.answers[i].some((x) => x.text.trim()))
  const order = [all, asked, replied].find((list) => list.length === rows.length)
  if (rows.length < replied.length && !session.guessed) throw new Error('AI chấm thiếu câu trả lời.')
  const answers = rows.map((a, k) => {
    const i = order?.[k]
    const own = order ? session.answers[i] : []
    const said = own.map((x) => x.text).filter(Boolean).join(' ')
    const quoted = cleanText(a.answer)
    const answer = quoted.replaceAll(NO_ANSWER, '').replaceAll('(Ứng viên hết thời gian trả lời)', '').trim() || said
    const empty = own.length ? !said : !answer
    const sentences = splitSentences(answer)
    const base = {
      question: cleanText(a.question) || (order ? session.plan[i][session.ctx.language] : `Câu ${k + 1}`),
      answer: empty ? '' : answer,
      spoken: Boolean(session.spoken),
      timedOut: own.some((x) => x.timedOut) || a.timed_out === true,
      model: cleanText(a.model_answer),
      better: cleanText(a.better)
    }
    if (empty) return { ...base, relevance: 1, clarity: 1, structure: 1, strengths: [], improvements: ['Bạn chưa trả lời câu này.'], sentenceIssues: [] }
    return {
      ...base,
      relevance: cleanScore(a.relevance),
      clarity: cleanScore(a.clarity),
      structure: cleanScore(a.structure),
      strengths: cleanList(a.strengths),
      improvements: cleanList(a.improvements),
      sentenceIssues: (Array.isArray(a.sentences) ? a.sentences : [])
        .map((x) => ({ text: cleanText(x?.text), issue: cleanText(x?.issue), fix: cleanText(x?.fix) }))
        .filter((x) => x.text)
        .slice(0, 4)
        .map((x) => ({ index: sentences.findIndex((s) => s.includes(x.text) || x.text.includes(s)), ...x }))
    }
  })
  // Câu bỏ trống mà AI không nhắc tới vẫn phải có trong kết quả, nếu không im lặng lại được điểm cao.
  const missing = rows.length < asked.length ? asked.filter((i) => !replied.includes(i)).slice(0, asked.length - rows.length) : []
  for (const i of missing) {
    const q = session.plan[i]
    answers.push({
      question: q[session.ctx.language], answer: '', spoken: false, timedOut: true, model: '', better: q.outline || '',
      relevance: 1, clarity: 1, structure: 1, strengths: [], improvements: ['Bạn chưa trả lời câu này.'], sentenceIssues: []
    })
  }
  const result = finalize(answers, cleanText(data.summary), 'ai')
  result.reverse = session.reverse
  return result
}

export async function aiEvaluate(session, signal) {
  const { ctx } = session
  const career = careerById(ctx.careerId || careerOf(ctx.companyId))
  const transcript = session.transcript.map((l) => `${l.who}: ${l.text}`).join('\n')
  const about = ctx.custom
    ? `vị trí ${ctx.custom.role}${ctx.custom.company ? ` tại ${ctx.custom.company}` : ''}, được tạo từ CV và JD của ứng viên. Đối chiếu câu trả lời với yêu cầu trong JD: ${ctx.custom.jdSummary}`
    : `vị trí ${ctx.position} tại ${COMPANIES.find((c) => c.id === ctx.companyId).name}, chủ đề "${TOPICS.find((t) => t.id === ctx.topicId).name}".`

  const prompt = `Bạn là chuyên gia đánh giá phỏng vấn tuyển dụng ngành ${career.name} tại Việt Nam.
Dưới đây là bản ghi buổi phỏng vấn ${about}
Chấm từng câu hỏi chính (gộp cả câu trả lời cho câu đào sâu của nó) theo 3 tiêu chí, thang 1–10:
- relevance: đúng trọng tâm câu hỏi
- clarity: diễn đạt rõ ràng, độ dài hợp lý
- structure: có cấu trúc (STAR với câu hành vi; định nghĩa → ví dụ → so sánh với câu kiến thức; khoanh vùng → tìm nguyên nhân → khắc phục → báo cáo với câu xử lý sự cố hoặc tình huống khó)
Chấm sát thực tế cấp độ ${ctx.position}, không cho điểm cao nếu câu trả lời sơ sài. Câu bị hết giờ thì trừ điểm clarity.${session.spoken ? '\nỨng viên trả lời bằng giọng nói được chuyển thành chữ tự động: bỏ qua lỗi chính tả hoặc dấu câu do máy nhận diện, chỉ đánh giá nội dung và cách diễn đạt.' : ''}
Với mỗi câu hỏi chính:
- "answer": chép NGUYÊN VĂN câu trả lời của ứng viên (gộp cả phần trả lời câu đào sâu), không tóm tắt.
- "sentences": chỉ ra tối đa 4 câu cụ thể có vấn đề. "text" phải trích NGUYÊN VĂN đúng một câu trong câu trả lời; "issue" nói rõ câu đó sai ở đâu (lạc đề, mơ hồ, thiếu số liệu, thiếu vai trò cá nhân, từ ngữ chưa phù hợp, thiếu tự tin, sai kiến thức...); "fix" viết lại chính câu đó cho tốt hơn, bằng ${ctx.language === 'en' ? 'tiếng Anh' : 'tiếng Việt'}. Nếu không câu nào có vấn đề thì để mảng rỗng.
- "timed_out": true nếu bản ghi có dòng "(Ứng viên hết thời gian trả lời)" ở câu đó.
- "model_answer": viết một câu trả lời mẫu hoàn chỉnh, tối ưu cho câu hỏi này, 80–150 từ, dùng lại kinh nghiệm và chi tiết ứng viên đã nêu (không bịa thêm thành tích lớn), theo cấu trúc STAR hoặc định nghĩa → ví dụ → so sánh, viết bằng ${ctx.language === 'en' ? 'tiếng Anh' : 'tiếng Việt'}.
Viết nhận xét bằng tiếng Việt, cụ thể, dựa trên chính câu trả lời của ứng viên.
Chỉ trả về JSON hợp lệ, không thêm chữ nào khác, theo mẫu:
{"answers":[{"question":"...","answer":"nguyên văn câu trả lời","relevance":0,"clarity":0,"structure":0,"timed_out":false,"strengths":["..."],"improvements":["..."],"sentences":[{"text":"câu nguyên văn","issue":"vấn đề","fix":"câu viết lại"}],"better":"Dàn ý ngắn để trả lời tốt hơn","model_answer":"câu trả lời mẫu hoàn chỉnh"}],"summary":"Nhận xét chung 2–3 câu"}

BẢN GHI:
${transcript}`

  return cleanEvaluation(parseJson(await chat([{ role: 'user', content: prompt }], 0.2, signal)), session)
}
