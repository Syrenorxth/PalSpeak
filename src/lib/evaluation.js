// Kiểm tra kết quả chấm của AI và ghép với câu trả lời gốc. Máy chủ và trình duyệt dùng chung:
// máy chủ kiểm tra để gọi lại AI khi sai, trình duyệt kiểm tra lại để không bao giờ hiện dữ liệu hỏng.
import { CRITERIA } from '../data/rubric.js'
import { finalize } from './scoring.js'
import { cleanList, cleanText, splitSentences } from './text.js'

// Điểm hợp lệ là số từ 0 đến 10 (0 được nâng lên 1). Ngoài khoảng đó là AI chấm sai, phải chấm lại.
function readScore(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+(\.\d+)?\s*(\/\s*10)?\s*$/.test(v) ? parseFloat(v) : NaN
  return n >= 0 && n <= 10 ? Math.max(1, Math.round(n)) : null
}

// Đọc các dòng chấm theo số câu (n = 1, 2...). Câu bị chấm hai lần hoặc điểm sai thì bỏ, coi như chưa chấm.
// Trả về Map: chỉ số câu (từ 0) → kết quả đã làm sạch, chỉ gồm các câu trong wanted.
export function readResults(data, wanted) {
  const rows = (Array.isArray(data?.results) ? data.results : []).filter((r) => r && typeof r === 'object')
  const out = new Map()
  for (const i of wanted) {
    const mine = rows.filter((r) => Number(r.n) === i + 1)
    if (mine.length !== 1) continue
    const [r] = mine
    const scores = Object.fromEntries(CRITERIA.map(({ id }) => [id, readScore(r[id])]))
    if (Object.values(scores).includes(null)) continue
    out.set(i, {
      n: i + 1,
      ...scores,
      strengths: cleanList(r.strengths),
      improvements: cleanList(r.improvements),
      sentences: (Array.isArray(r.sentences) ? r.sentences : [])
        .map((x) => ({ text: cleanText(x?.text), issue: cleanText(x?.issue), fix: cleanText(x?.fix) }))
        .filter((x) => x.text && (x.issue || x.fix))
        .slice(0, 4),
      better: cleanText(r.better),
      model_answer: cleanText(r.model_answer)
    })
  }
  return out
}

// So khớp câu AI trích với câu trả lời gốc, bỏ qua khác biệt về khoảng trắng, dấu câu và chữ hoa.
const plain = (t) => t.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

function locate(sentences, quote) {
  const q = plain(quote)
  if (!q) return -1
  return sentences.findIndex((s) => { const p = plain(s); return p && (p.includes(q) || q.includes(p)) })
}

// Ghép kết quả chấm với hội thoại của cả buổi. data: đúng nội dung /api/interview/evaluate trả về.
export function resultFromTurns(plan, turns, language, data) {
  const saidIn = (q) => turns.filter((t) => t.who === 'candidate' && t.q === q).map(({ text, timedOut, spoken }) => ({ text, timedOut, spoken }))
  // Bản nháp cũ (trước Phase 2) có thể thiếu câu mà AI đã bỏ qua: không chấm câu chưa từng được hỏi.
  const asked = plan.map((_, i) => i).filter((i) => turns.some((t) => t.who === 'interviewer' && t.q === i))
  const all = readResults(data, asked)
  const questions = asked.map((i) => ({ question: plan[i][language], outline: plan[i].outline, parts: saidIn(i) }))
  const results = new Map(asked.map((i, k) => [k, all.get(i)]).filter(([, r]) => r))
  const result = assembleResult(questions, results, data.summary, data.simulated === true ? 'simulated' : 'ai')
  result.reverse = saidIn(plan.length)[0] || null
  return result
}

// questions: [{ question, parts: [{ text, timedOut, spoken }], outline }], results: Map từ readResults.
// Câu trả lời hiển thị luôn là bản gốc của người học, không lấy bản chép lại của AI.
export function assembleResult(questions, results, summary, mode) {
  const answers = questions.map(({ question, parts, outline }, i) => {
    const answer = parts.map((p) => p.text.trim()).filter(Boolean).join(' ')
    const base = { question, answer, spoken: parts.some((p) => p.spoken), timedOut: parts.some((p) => p.timedOut) }
    if (!answer) {
      return { ...base, relevance: 1, clarity: 1, structure: 1, strengths: [], improvements: ['Bạn chưa trả lời câu này.'], sentenceIssues: [], better: outline || '', model: '' }
    }
    const r = results.get(i)
    if (!r) throw new Error('AI chấm thiếu câu trả lời.')
    const sentences = splitSentences(answer)
    return {
      ...base,
      ...Object.fromEntries(CRITERIA.map(({ id }) => [id, r[id]])),
      strengths: r.strengths,
      improvements: r.improvements,
      // Câu AI trích mà không có trong câu trả lời gốc là câu bịa, không hiển thị.
      sentenceIssues: r.sentences.map((x) => ({ index: locate(sentences, x.text), ...x })).filter((x) => x.index >= 0),
      better: r.better || outline || '',
      model: r.model_answer
    }
  })
  return finalize(answers, cleanText(summary), mode)
}
