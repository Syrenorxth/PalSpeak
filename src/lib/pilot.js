// Chỉ số thử nghiệm MVP (mục 8 của tài liệu MVP). Dùng chung cho trình duyệt và máy chủ.
import { trendKey } from './progress.js'

const pct = (a, b) => (b ? (a / b) * 100 : null)

// people: [{ started, history }], history mới nhất trước, đã bỏ buổi mẫu và buổi nhập từ trình duyệt.
export function metricsOf(people) {
  let started = 0
  let finished = 0
  let active = 0
  let returning = 0
  const gains = []
  const surveys = []
  for (const p of people) {
    started += Math.max(p.started, p.history.length)
    finished += p.history.length
    if (p.history.length >= 1) active += 1
    if (p.history.length >= 2) returning += 1
    const groups = {}
    for (const h of [...p.history].reverse()) (groups[trendKey(h)] ||= []).push(h.avg)
    Object.values(groups).forEach((g) => { if (g.length >= 2) gains.push(g[1] - g[0]) })
    p.history.forEach((h) => { if (h.survey) surveys.push(h.survey) })
  }
  return {
    students: people.length,
    finished,
    surveys: surveys.length,
    completion: pct(finished, started),
    returning: pct(returning, active),
    gain: gains.length ? gains.reduce((s, x) => s + x, 0) / gains.length : null,
    helpful: pct(surveys.filter((s) => s.helpful >= 4).length, surveys.length),
    realism: pct(surveys.filter((s) => s.realism >= 4).length, surveys.length)
  }
}
