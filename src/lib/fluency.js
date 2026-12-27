// Phân tích lời nói tiếng Anh bằng quy tắc: tốc độ, từ đệm, vốn từ, lỗi ngữ pháp hay gặp, so sánh câu nói lại.
// Mọi kết quả tính trên CHỮ đã nhận diện, không nghe được âm thanh. Vì vậy đây là ước tính và KHÔNG phải điểm phát âm:
// trình duyệt có thể bỏ từ đệm hoặc tự sửa lỗi trước khi app nhìn thấy.
import { countWords, hasPhrase, splitSentences, tokensOf } from './text.js'

export const FLUENCY_VERSION = 1

// ---------- Tốc độ ----------
const PACE = [
  [90, 'slow', 'Hơi chậm. Thử nói theo cụm 3–4 từ thay vì từng từ.'],
  [160, 'good', 'Tốc độ dễ nghe.'],
  [Infinity, 'fast', 'Khá nhanh. Dừng ngắn sau mỗi ý để người nghe kịp theo dõi.']
]
// Chỉ đo khi nói bằng micro và nói đủ dài; gõ chữ thì không có tốc độ nói.
export function paceOf(words, seconds) {
  if (!(seconds >= 5) || words < 10) return null
  const wpm = Math.round((words / seconds) * 60)
  const [, level, note] = PACE.find(([max]) => wpm <= max)
  return { wpm, level, note }
}

// ---------- Từ đệm ----------
const FILLERS = ['um', 'umm', 'uh', 'uhm', 'er', 'erm', 'hmm', 'you know', 'i mean', 'kind of', 'sort of', 'basically']
export function fillersIn(text) {
  const clean = ` ${tokensOf(text).join(' ')} `
  const list = FILLERS.map((word) => ({ word, count: clean.split(` ${word} `).length - 1 })).filter((x) => x.count)
  return { count: list.reduce((n, x) => n + x.count, 0), list }
}

// ---------- Ngữ pháp: chỉ những lỗi có thể nhận ra chắc chắn, hay gặp ở người Việt ----------
const START = String.raw`(^|[,;]\s*|\b(?:but|because|so|when|while)\s+)`
const THIRD = { go: 'goes', have: 'has', do: 'does', like: 'likes', want: 'wants', work: 'works', need: 'needs', make: 'makes', study: 'studies', play: 'plays', live: 'lives', love: 'loves', know: 'knows', think: 'thinks' }
const PAST = { go: 'went', have: 'had', do: 'did', make: 'made', meet: 'met', eat: 'ate', see: 'saw', buy: 'bought', get: 'got', come: 'came', take: 'took', learn: 'learned', work: 'worked', finish: 'finished', start: 'started' }
const BASE = { went: 'go', had: 'have', made: 'make', saw: 'see', has: 'have', goes: 'go', did: 'do', took: 'take', came: 'come', got: 'get', knew: 'know', bought: 'buy' }
const UNCOUNT = { informations: 'information', advices: 'advice', equipments: 'equipment', homeworks: 'homework', knowledges: 'knowledge', softwares: 'software', furnitures: 'furniture', feedbacks: 'feedback', staffs: 'staff members' }
const PLURAL = { friend: 'friends', teacher: 'teachers', project: 'projects', hobby: 'hobbies', classmate: 'classmates', colleague: 'colleagues', goal: 'goals', teammate: 'teammates' }
const keys = (o) => Object.keys(o).join('|')

const RULES = [
  [/\b(I|we|you|they) (?:am|are) (agree|disagree)\b/i, (m) => `${m[1]} ${m[2]}`, '"agree" là động từ, không dùng thêm "am/are".'],
  [/\b(I|we|you|they) very (like|love|want|enjoy|hope)\b/i, (m) => `${m[1]} really ${m[2]}`, 'Trước động từ dùng "really", không dùng "very".'],
  [/\bmore (better|worse|easier|cheaper|faster|bigger|smaller|higher|lower)\b/i, (m) => m[1], 'Tính từ này đã ở dạng so sánh hơn, bỏ "more".'],
  [new RegExp(`${START}(he|she|it) (${keys(THIRD)})\\b`, 'i'), (m) => `${m[1]}${m[2]} ${THIRD[m[3].toLowerCase()]}`, 'Chủ ngữ he/she/it: động từ hiện tại cần thêm -s/-es.'],
  [/(?<!\bof )\b(we|they|you) was\b/i, (m) => `${m[1]} were`, 'Với we/you/they dùng "were".'],
  [new RegExp(`^(yesterday|last (?:night|week|month|year)),? (I|we|he|she|they) (${keys(PAST)})\\b`, 'i'), (m) => `${m[1]}, ${m[2]} ${PAST[m[3].toLowerCase()]}`, 'Việc đã xảy ra: dùng thì quá khứ.'],
  [new RegExp(`\\b(didn't|did not|doesn't|does not|don't) (${keys(BASE)})\\b`, 'i'), (m) => `${m[1]} ${BASE[m[2].toLowerCase()]}`, 'Sau do/does/did (not) dùng động từ nguyên mẫu.'],
  [/\bdiscuss(ed|ing)? about\b(?!\s+(?:\d|half|two|three|four|five|six|ten|a (?:dozen|hundred)))/i, (m) => `discuss${m[1] || ''}`, '"discuss" đi thẳng với tân ngữ, không có "about".'],
  [/\bdepend(s?) of\b/i, (m) => `depend${m[1]} on`, 'Dùng "depend on".'],
  [/\bcan able to\b/i, () => 'can', 'Chọn một: "can" hoặc "be able to".'],
  [new RegExp(`\\b(${keys(UNCOUNT)})\\b`, 'i'), (m) => UNCOUNT[m[1].toLowerCase()], 'Danh từ này không thêm -s.'],
  [/\bthere is (many|several|two|three|four|five|six)\b/i, (m) => `there are ${m[1]}`, 'Danh từ số nhiều: dùng "there are".'],
  [new RegExp(`\\bone of (my|our|the) (${keys(PLURAL)})\\b(?!')`, 'i'), (m) => `one of ${m[1]} ${PLURAL[m[2].toLowerCase()]}`, 'Sau "one of" là danh từ số nhiều.'],
  [/\ba (apple|idea|hour|example|important|interesting|easy|old|engineer|app|internship|interview|office|English|online|opportunity|email|issue)\b/i, (m) => `an ${m[1]}`, 'Trước nguyên âm dùng "an".'],
  [/\ban (university|useful|user|unique|European)\b/i, (m) => `a ${m[1]}`, 'Từ này bắt đầu bằng âm /j/, dùng "a".'],
  [/\blisten(s|ed|ing)? (music|the teacher|podcasts?)\b/i, (m) => `listen${m[1] || ''} to ${m[2]}`, 'Dùng "listen to".'],
  [/\bmarried with\b/i, () => 'married to', 'Dùng "married to".'],
  [/\bpeoples\b/i, () => 'people', '"people" đã là số nhiều.']
]

export function grammarIn(text) {
  const out = []
  for (const sentence of splitSentences(text)) {
    for (const [re, fix, issue] of RULES) {
      const m = sentence.match(re)
      if (m) out.push({ text: sentence, issue, fix: sentence.replace(re, fix(m)) })
    }
  }
  return out.slice(0, 6)
}

// ---------- Vốn từ ----------
const STRONGER = { good: 'effective, helpful, solid', bad: 'poor, weak, disappointing', nice: 'pleasant, friendly', big: 'large, major, significant', things: 'nói rõ là thứ gì', important: 'essential, key', happy: 'pleased, delighted', interesting: 'engaging, fascinating', difficult: 'challenging, demanding', very: 'really, extremely, hoặc một tính từ mạnh hơn' }
export function vocabularyOf(text, targets = []) {
  const tokens = tokensOf(text)
  const counts = tokens.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map())
  return {
    unique: counts.size,
    used: targets.filter((w) => hasPhrase(text, w)),
    unused: targets.filter((w) => !hasPhrase(text, w)),
    repeated: Object.entries(STRONGER).filter(([w]) => counts.get(w) >= 3).map(([word, suggest]) => ({ word, count: counts.get(word), suggest }))
  }
}

// ---------- So sánh câu nói lại với câu gốc ----------
const FULL = { "can't": 'can not', cannot: 'can not', "won't": 'will not', "let's": 'let us', "it's": 'it is', "that's": 'that is', "what's": 'what is' }
const NUMBER = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' }
// Máy nhận diện có thể viết "3" thay cho "three", "realize" thay cho "realise": coi như giống nhau.
const plainWords = (text) => tokensOf(text).flatMap((w) => (FULL[w] || NUMBER[w] || w.replace(/is(e|ed|es|ing)$/, 'iz$1').replace(/n't$/, ' not').replace(/'m$/, ' am').replace(/'re$/, ' are').replace(/'ll$/, ' will').replace(/'ve$/, ' have')).split(' '))

// Căn hai câu theo dãy từ chung dài nhất. Trả về từng từ của câu gốc kèm đã nghe thấy hay chưa.
export function compareSpeech(target, said) {
  const a = plainWords(target)
  const b = plainWords(said)
  const len = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1])
  const words = a.map((word) => ({ word, ok: false }))
  const extra = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { words[i].ok = true; i++; j++ } else if (len[i + 1][j] >= len[i][j + 1]) i++
    else extra.push(b[j++])
  }
  extra.push(...b.slice(j))
  const matched = words.filter((w) => w.ok).length
  return { target, said, words, extra, percent: a.length ? Math.round((matched / Math.max(a.length, b.length)) * 100) : 0 }
}

// ---------- Kết quả của một buổi ----------
// turns: [{ who: 'partner' | 'me', text, seconds, spoken }]. seconds: thời gian nói bằng micro, 0 khi gõ.
// heard: số từ micro nhận được trong lượt đó, để phần gõ thêm không làm tốc độ nói bị tính cao. Buổi cũ không có heard.
export function analyzeSpeaking({ activity, item, turns, mode = 'demo' }) {
  const mine = turns.filter((t) => t.who === 'me' && t.text.trim())
  const text = mine.map((t) => t.text.trim()).join(' ')
  const voiced = mine.filter((t) => t.spoken)
  const seconds = Math.round(voiced.reduce((n, t) => n + (t.seconds || 0), 0))
  const base = {
    words: countWords(text), seconds, spoken: voiced.length > 0,
    pace: paceOf(voiced.reduce((n, t) => n + Math.min(countWords(t.text), t.heard ?? Infinity), 0), seconds),
    fillers: fillersIn(text),
    scoring: { version: FLUENCY_VERSION, engine: mode }
  }
  if (activity === 'shadowing') {
    const lines = item.lines.map((line, i) => compareSpeech(line, turns.filter((t) => t.who === 'me')[i]?.text || ''))
    return { ...base, shadow: { lines, percent: Math.round(lines.reduce((n, l) => n + l.percent, 0) / lines.length) } }
  }
  // Mỗi lượt là một đoạn riêng, tránh ghép hai lượt thành một câu.
  return { ...base, grammar: grammarIn(mine.map((t) => t.text).join('\n')), vocabulary: vocabularyOf(text, item.words) }
}
