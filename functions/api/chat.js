// Cloudflare Pages Function cho POST /api/chat, cũng được vite.config.js dùng lại khi chạy trên máy.
// Giữ API key ở máy chủ và chặn yêu cầu không hợp lệ TRƯỚC khi gọi (và trả tiền cho) nhà cung cấp AI.
//
// Biến môi trường (Cloudflare Pages > Settings > Variables and Secrets):
//   AI_API_KEY, AI_ACCESS_CODE        Secret, bắt buộc
//   AI_BASE_URL, AI_MODEL             nhà cung cấp và model
//   AI_REASONING_EFFORT               tùy chọn, ví dụ "none"
//   AI_LIMIT_PER_MINUTE, AI_LIMIT_PER_DAY   tùy chọn
// Liên kết D1 tên DB (nên có): bộ đếm lượt gọi dùng chung cho mọi máy chủ Cloudflare.

export const LIMITS = {
  bodyBytes: 256 * 1024,
  messages: 60,
  chars: 80_000,
  outputTokens: 12_000,
  timeoutMs: 60_000,
  perMinute: 60, // theo địa chỉ mạng; cả lớp dùng chung Wi-Fi thường chung một địa chỉ
  perDay: 3000 // toàn hệ thống
}
const DEFAULT_MODEL = 'gpt-6-luna'
const ROLES = ['system', 'user', 'assistant']
const MINUTE = 60_000
const DAY = 86_400_000

const json = (data, status, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  })
const refuse = (status, code, error, headers) => json({ error, code }, status, headers)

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

function cleanMessages(list) {
  if (!Array.isArray(list) || !list.length || list.length > LIMITS.messages) return null
  let chars = 0
  const out = []
  for (const m of list) {
    if (!m || !ROLES.includes(m.role) || typeof m.content !== 'string') return null
    chars += m.content.length
    out.push({ role: m.role, content: m.content })
  }
  return chars <= LIMITS.chars ? out : null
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

// ---------- Gọi nhà cung cấp ----------
function upstreamBody(env, base, messages, temperature) {
  const model = env.AI_MODEL || DEFAULT_MODEL
  const openai = new URL(base).hostname === 'api.openai.com'
  const body = { model, messages }
  // OpenAI đã bỏ max_tokens; các dịch vụ tương thích khác vẫn dùng tên cũ.
  body[openai ? 'max_completion_tokens' : 'max_tokens'] = LIMITS.outputTokens
  if (env.AI_REASONING_EFFORT) body.reasoning_effort = env.AI_REASONING_EFFORT
  // Model suy luận của OpenAI (gpt-5 trở lên, dòng o) có thể từ chối temperature khác mặc định.
  if (!/^(gpt-([5-9]|\d{2,})|o\d)/.test(model)) {
    body.temperature = typeof temperature === 'number' ? Math.max(0, Math.min(1, temperature)) : 0.7
  }
  return body
}

export async function onRequestPost({ request, env }) {
  const local = env.AI_LOCAL === 'true' // chỉ do vite.config.js đặt khi chạy trên máy lập trình viên
  if (!env.AI_API_KEY) return refuse(503, 'config', 'Máy chủ chưa cấu hình AI_API_KEY.')
  if (!local && !env.AI_ACCESS_CODE) return refuse(503, 'config', 'Máy chủ chưa cấu hình AI_ACCESS_CODE nên chế độ AI đang tắt.')

  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return refuse(403, 'origin', 'Yêu cầu không đến từ trang PalSpeak.')
  }

  const now = Date.now()
  const perMinute = limitOf(env.AI_LIMIT_PER_MINUTE, LIMITS.perMinute)
  const ip = await sha256(`${env.AI_API_KEY}:${request.headers.get('CF-Connecting-IP') || 'local'}`)
  const tooFast = () => refuse(429, 'rate', 'Bạn gửi quá nhanh. Hãy đợi một phút rồi thử lại.', { 'Retry-After': '60' })
  // Đếm cả lượt sai mã để không dò được mã truy cập.
  if (hitMemory(`ip:${ip}`, MINUTE, now) > perMinute) return tooFast()

  if (env.AI_ACCESS_CODE && (await sha256(decodeCode(request))) !== (await sha256(env.AI_ACCESS_CODE))) {
    return refuse(401, 'access', 'Cần mã truy cập AI hợp lệ do nhóm PalSpeak cung cấp.')
  }

  const text = await readBody(request)
  if (text === null) return refuse(413, 'size', 'Nội dung gửi lên quá lớn.')
  let input
  try {
    input = JSON.parse(text)
  } catch {
    return refuse(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')
  }
  const messages = cleanMessages(input?.messages)
  if (!messages) return refuse(400, 'invalid', 'Danh sách messages không hợp lệ hoặc quá dài.')

  if ((await hit(env, `ip:${ip}`, MINUTE, now)) > perMinute) return tooFast()
  if ((await hit(env, 'all', DAY, now)) > limitOf(env.AI_LIMIT_PER_DAY, LIMITS.perDay)) {
    return refuse(429, 'quota', 'Hôm nay hệ thống đã dùng hết lượt AI. Bạn có thể tiếp tục ở chế độ demo.')
  }

  const base = (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify(upstreamBody(env, base, messages, input.temperature)),
      signal: AbortSignal.timeout(LIMITS.timeoutMs)
    })
    if (!res.ok) {
      // Chỉ ghi mã lỗi: nội dung lỗi của nhà cung cấp có thể chứa thông tin tài khoản hoặc câu trả lời.
      console.error(`Nhà cung cấp AI trả lỗi ${res.status}.`)
      if (res.status === 429) return refuse(429, 'provider', 'Dịch vụ AI đang quá tải hoặc hết hạn mức. Hãy thử lại sau.')
      if (res.status === 401 || res.status === 403) return refuse(502, 'config', 'Dịch vụ AI từ chối API key của máy chủ.')
      return refuse(502, 'provider', 'Dịch vụ AI đang gặp sự cố. Hãy thử lại.')
    }
    const content = (await res.json())?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) return refuse(502, 'provider', 'Dịch vụ AI trả về nội dung trống.')
    return json({ choices: [{ message: { content } }] }, 200)
  } catch (e) {
    if (e?.name === 'TimeoutError') return refuse(504, 'timeout', 'Dịch vụ AI phản hồi quá lâu. Hãy thử lại.')
    console.error('Không gọi được nhà cung cấp AI.')
    return refuse(502, 'provider', 'Không kết nối được với dịch vụ AI. Hãy thử lại.')
  }
}
