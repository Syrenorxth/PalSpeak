// Phần tính toán của "npm run scoring": phiếu chấm, đọc phiếu người chấm đã điền, so sánh điểm.
import { CRITERIA } from '../src/data/rubric.js'
import { averageOf } from '../src/lib/scoring.js'
import { questionOf } from './questions.js'

const IDS = CRITERIA.map((c) => c.id)
export const TARGET = { within: 1.5, share: 0.8 } // tiêu chuẩn hoàn thành Phase 2 trong docs/PROJECT_ROADMAP.md

// ---------- CSV ----------
const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`

// Phiếu trống để người chấm điền. Không có cột "type" để người chấm không biết trước ý định của câu mẫu.
export function ratingSheet(samples) {
  const rows = samples.map((s) => [s.id, s.language, questionOf(s.question)[s.language], s.text, ...IDS.map(() => '')])
  return '\uFEFF' + [['id', 'language', 'question', 'answer', ...IDS], ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

// Đọc CSV do Excel hoặc Google Sheets lưu: dấu phân cách "," hoặc ";" (Excel tiếng Việt), có ô nhiều dòng.
export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, '')
  const head = src.split(/\r?\n/, 1)[0]
  const sep = [';', '\t', ','].find((c) => head.split(c).length > 3) || ','
  const rows = [[]]
  let value = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { value += '"'; i++ } else if (c === '"') quoted = false
      else value += c
    } else if (c === '"') quoted = true
    else if (c === sep || c === '\n') {
      rows[rows.length - 1].push(value.replace(/\r$/, ''))
      value = ''
      if (c === '\n') rows.push([])
    } else value += c
  }
  rows[rows.length - 1].push(value)
  return rows.filter((r) => r.some((v) => v.trim()))
}

// Trả về { ratings: { id: { relevance, clarity, structure } }, problems: [...] }. Ô trống được bỏ qua, ô sai được báo lại.
export function readRatings(text, samples) {
  const [head = [], ...rows] = parseCsv(text)
  const col = Object.fromEntries(['id', ...IDS].map((name) => [name, head.findIndex((h) => h.trim().toLowerCase() === name)]))
  const missing = Object.keys(col).filter((k) => col[k] < 0)
  if (missing.length) return { ratings: {}, problems: [`Thiếu cột: ${missing.join(', ')}`] }
  const ratings = {}
  const problems = []
  for (const r of rows) {
    const id = r[col.id]?.trim()
    const raw = IDS.map((k) => (r[col[k]] ?? '').trim().replace(',', '.'))
    if (raw.every((v) => !v)) continue
    const values = raw.map((v) => (v ? Number(v) : NaN))
    if (!samples.some((s) => s.id === id)) problems.push(`Không có câu mã "${id}"`)
    else if (ratings[id]) problems.push(`Câu ${id} được chấm hai lần`)
    else if (values.some((v) => !(v >= 1 && v <= 10))) problems.push(`Câu ${id}: cần đủ ${IDS.length} điểm từ 1 đến 10`)
    else ratings[id] = Object.fromEntries(IDS.map((k, i) => [k, values[i]]))
  }
  return { ratings, problems }
}

// ---------- So sánh ----------
// raters: danh sách ratings, mỗi người một phần tử. scores: { id: { relevance, clarity, structure } } của bộ chấm cần kiểm tra.
export function compareScores(samples, raters, scores) {
  const rows = []
  for (const s of samples) {
    const given = raters.map((r) => r[s.id]).filter(Boolean)
    if (!given.length || !scores[s.id]) continue
    const human = given.reduce((sum, r) => sum + averageOf(r), 0) / given.length
    const app = averageOf(scores[s.id])
    rows.push({ id: s.id, raters: given.length, human, app, diff: app - human })
  }
  const within = rows.filter((r) => Math.abs(r.diff) <= TARGET.within + 1e-9).length
  const share = rows.length ? within / rows.length : null
  return { rows, within, share, complete: rows.length === samples.length, passed: rows.length === samples.length && share >= TARGET.share }
}
