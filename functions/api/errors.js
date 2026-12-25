// POST /api/errors: nhận báo lỗi giao diện và vi phạm chính sách nội dung (CSP). Chỉ đếm theo ngày.
// Chỉ giữ tên lỗi, file mã nguồn và tên trang; KHÔNG nhận thông điệp lỗi vì có thể chứa câu trả lời hay CV.
import { errorJson, hitMemory, ipOf, parseObject, readBody, tooFast } from '../_lib/http.js'

const MAX_KEYS = 200 // mỗi ngày, để không ai làm đầy cơ sở dữ liệu
const word = (v, pattern) => (typeof v === 'string' && pattern.test(v) ? v : '?')

function keyOf(input) {
  const csp = input['csp-report']
  if (csp && typeof csp === 'object') {
    const blocked = String(csp['blocked-uri'] || '')
    let from = word(blocked, /^[a-z-]{1,20}$/)
    try { from = new URL(blocked).host.slice(0, 80) || from } catch { /* từ khóa như "inline" */ }
    return `csp ${word(csp['effective-directive'] || csp['violated-directive'], /^[a-z-]{1,30}/).split(' ')[0]} ${from}`
  }
  return `ui ${word(input.name, /^[A-Za-z]{1,40}$/)} ${word(input.place, /^[\w.-]{1,60}:\d{1,6}:\d{1,6}$/)} /${word(input.page, /^[a-z-]{1,20}$/)}`
}

export async function onRequestPost({ request, env }) {
  try {
    const now = Date.now()
    if (hitMemory(`err:${await ipOf(request)}`, 60_000, now) > 20) throw tooFast()
    const bytes = await readBody(request, 8 * 1024)
    const input = bytes && parseObject(new TextDecoder().decode(bytes))
    if (!input) return new Response(null, { status: 400 })
    const key = keyOf(input)
    console.error(`Báo lỗi: ${key}`)
    if (env.DB) {
      const day = new Date(now).toISOString().slice(0, 10)
      try {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM error_events WHERE day < ?1').bind(new Date(now - 90 * 86_400_000).toISOString().slice(0, 10)),
          env.DB.prepare(
            `INSERT INTO error_events (day, key, count) SELECT ?1, ?2, 1 WHERE (SELECT COUNT(*) FROM error_events WHERE day = ?1) < ${MAX_KEYS} OR EXISTS (SELECT 1 FROM error_events WHERE day = ?1 AND key = ?2)
             ON CONFLICT(day, key) DO UPDATE SET count = count + 1`
          ).bind(day, key)
        ])
      } catch { /* chưa tạo bảng hoặc D1 lỗi: dòng log ở trên vẫn còn */ }
    }
    return new Response(null, { status: 204 })
  } catch (e) {
    return errorJson(e)
  }
}
