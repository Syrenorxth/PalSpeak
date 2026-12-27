// GET /api/health: cho dịch vụ giám sát bên ngoài (xem docs/VAN-HANH.md). 503 khi cơ sở dữ liệu hỏng;
// nearLimit là true khi một dịch vụ đã dùng từ 80% trần trong ngày. Không trả về số liệu cụ thể.
import { QUOTAS, limitOf, quotaKey } from '../_lib/guard.js'
import { errorJson, hitMemory, ipOf, json, tooFast } from '../_lib/http.js'

export async function onRequestGet({ request, env }) {
  if (hitMemory(`health:${await ipOf(request)}`, 60_000, Date.now()) > 30) return errorJson(tooFast())
  if (!env.DB) return json({ ok: true, database: 'off', nearLimit: false })
  try {
    const slot = Math.floor(Date.now() / 86_400_000)
    const kinds = Object.entries(QUOTAS)
    const used = await env.DB.batch(kinds.map(([kind]) => env.DB.prepare('SELECT COALESCE(MAX(count), 0) AS n FROM ai_rate_limits WHERE id = ?1').bind(`${quotaKey(kind)}:${slot}`)))
    const nearLimit = kinds.some(([, [name, fallback]], i) => used[i].results[0].n >= limitOf(env[name], fallback) * 0.8)
    return json({ ok: true, database: 'on', nearLimit })
  } catch (e) {
    console.error(`Kiểm tra D1 lỗi: ${e?.message}`) // chỉ ghi ở log máy chủ; hay gặp nhất là chưa chạy migration
    return json({ ok: false, database: 'error', nearLimit: false }, 503)
  }
}
