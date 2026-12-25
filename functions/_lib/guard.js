// Lớp bảo vệ chung cho mọi API của PalSpeak: chặn yêu cầu không hợp lệ TRƯỚC khi gọi (và trả tiền cho) nhà cung cấp AI.
//
// Biến môi trường (Cloudflare Pages > Settings > Variables and Secrets):
//   AI_API_KEY, AI_ACCESS_CODE        Secret, bắt buộc
//   AI_PROVIDER                       "simulated" để dùng AI mô phỏng, không cần key (xem provider.js)
//   AI_BASE_URL, AI_MODEL             nhà cung cấp và model
//   AI_REASONING_EFFORT, AI_OUTPUT_FORMAT   tùy chọn
//   AI_LIMIT_PER_MINUTE, AI_LIMIT_PER_DAY   tùy chọn
// Liên kết D1 tên DB (nên có): bộ đếm lượt gọi dùng chung cho mọi máy chủ Cloudflare.
import { ApiError } from './errors.js'
import { createProvider } from './provider.js'

export const LIMITS = {
  bodyBytes: 256 * 1024,
  perMinute: 60, // theo địa chỉ mạng; cả lớp dùng chung Wi-Fi thường chung một địa chỉ
  perDay: 3000 // số lần gọi AI toàn hệ thống, tính cả lần gọi lại khi AI trả lời sai định dạng
}
const MINUTE = 60_000
const DAY = 86_400_000

const json = (data, status, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  })

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function decodeCode(request) {
  try {
    return decodeURIComponent(request.headers.get('X-Access-Code') || '')
  } catch {
    return ''
  }
}

// Đọc nội dung nhưng dừng ngay khi vượt giới hạn, không tin vào Content-Length.
async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > LIMITS.bodyBytes) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > LIMITS.bodyBytes) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

// ---------- Giới hạn lượt gọi ----------
const memory = new Map()

function hitMemory(key, windowMs, now) {
  const slot = Math.floor(now / windowMs)
  if (memory.size > 5000) memory.clear()
  const entry = memory.get(key)
  const count = entry?.slot === slot ? entry.count + 1 : 1
  memory.set(key, { slot, count })
  return count
}

// Bộ đếm trong D1 dùng chung cho mọi máy chủ. Chưa gắn D1 (hoặc D1 lỗi) thì đếm trong bộ nhớ,
// yếu hơn vì mỗi máy chủ Cloudflare có bộ nhớ riêng.
async function hit(env, key, windowMs, now) {
  if (env.DB) {
    const slot = Math.floor(now / windowMs)
    const add = () => env.DB.prepare(
      'INSERT INTO ai_rate_limits (id, count, expires_at) VALUES (?1, 1, ?2) ON CONFLICT(id) DO UPDATE SET count = count + 1 RETURNING count'
    ).bind(`${key}:${slot}`, (slot + 2) * windowMs).first('count')
    try {
      const count = await add()
      if (count === 1) await env.DB.prepare('DELETE FROM ai_rate_limits WHERE expires_at < ?1').bind(now).run()
      return count
    } catch (e) {
      if (String(e?.message).includes('no such table')) {
        try {
          await env.DB.prepare('CREATE TABLE IF NOT EXISTS ai_rate_limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)').run()
          return await add()
        } catch { /* dùng bộ nhớ bên dưới */ }
      }
      console.error('Bộ đếm D1 không dùng được, tạm đếm trong bộ nhớ.')
    }
  }
  return hitMemory(`db:${key}`, windowMs, now)
}

const limitOf = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback)

// Bọc một API: kiểm tra cấu hình, nguồn gọi, mã truy cập, kích thước, số lượt; rồi chạy
// work({ input, provider }) và trả kết quả dạng JSON. work báo lỗi bằng ApiError.
export function guarded(work) {
  return async ({ request, env }) => {
    try {
      const { data, provider } = await run(request, env, work)
      return json({ ...data, simulated: provider.simulated }, 200)
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message, code: e.code }, e.status, e.headers)
      // Không ghi nội dung lỗi: có thể chứa câu trả lời của người học.
      console.error(`Lỗi không mong đợi trong API (${e?.name}).`)
      return json({ error: 'Máy chủ gặp lỗi. Hãy thử lại.', code: 'server' }, 500)
    }
  }
}

async function run(request, env, work) {
  const local = env.AI_LOCAL === 'true' // chỉ do vite.config.js đặt khi chạy trên máy lập trình viên
  const provider = createProvider(env)
  if (!local && !env.AI_ACCESS_CODE) throw new ApiError(503, 'config', 'Máy chủ chưa cấu hình AI_ACCESS_CODE nên chế độ AI đang tắt.')

  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    throw new ApiError(403, 'origin', 'Yêu cầu không đến từ trang PalSpeak.')
  }

  const now = Date.now()
  const perMinute = limitOf(env.AI_LIMIT_PER_MINUTE, LIMITS.perMinute)
  const ip = await sha256(`${env.AI_API_KEY || ''}:${request.headers.get('CF-Connecting-IP') || 'local'}`)
  const tooFast = () => new ApiError(429, 'rate', 'Bạn gửi quá nhanh. Hãy đợi một phút rồi thử lại.', { 'Retry-After': '60' })
  // Đếm cả lượt sai mã để không dò được mã truy cập.
  if (hitMemory(`ip:${ip}`, MINUTE, now) > perMinute) throw tooFast()

  if (env.AI_ACCESS_CODE && (await sha256(decodeCode(request))) !== (await sha256(env.AI_ACCESS_CODE))) {
    throw new ApiError(401, 'access', 'Cần mã truy cập AI hợp lệ do nhóm PalSpeak cung cấp.')
  }

  const text = await readBody(request)
  if (text === null) throw new ApiError(413, 'size', 'Nội dung gửi lên quá lớn.')
  let input
  try {
    input = JSON.parse(text)
  } catch {
    input = null
  }
  if (!input || typeof input !== 'object') throw new ApiError(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')

  if ((await hit(env, `ip:${ip}`, MINUTE, now)) > perMinute) throw tooFast()

  // Mỗi lần gọi AI (kể cả gọi lại) đều tính vào hạn mức ngày của toàn hệ thống.
  const counted = {
    ...provider,
    complete: async (task) => {
      if ((await hit(env, 'all', DAY, Date.now())) > limitOf(env.AI_LIMIT_PER_DAY, LIMITS.perDay)) {
        throw new ApiError(429, 'quota', 'Hôm nay hệ thống đã dùng hết lượt AI. Bạn có thể tiếp tục ở chế độ demo.')
      }
      return provider.complete(task)
    }
  }
  return { data: await work({ input, provider: counted }), provider }
}
