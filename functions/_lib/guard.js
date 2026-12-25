// Lớp bảo vệ chung cho mọi API của PalSpeak: chặn yêu cầu không hợp lệ TRƯỚC khi gọi (và trả tiền cho) nhà cung cấp AI.
//
// Biến môi trường (Cloudflare Pages > Settings > Variables and Secrets):
//   AI_API_KEY, AI_ACCESS_CODE        Secret, bắt buộc
//   AI_PROVIDER                       "simulated" để dùng AI mô phỏng, không cần key (xem provider.js)
//   AI_BASE_URL, AI_MODEL             nhà cung cấp và model
//   AI_REASONING_EFFORT, AI_OUTPUT_FORMAT   tùy chọn
//   AI_LIMIT_PER_MINUTE, AI_LIMIT_PER_DAY   tùy chọn
//   Giọng nói: xem speech.js
// Liên kết D1 tên DB (nên có): bộ đếm lượt gọi dùng chung cho mọi máy chủ Cloudflare.
import { ApiError } from './errors.js'
import { createProvider } from './provider.js'

export const LIMITS = {
  bodyBytes: 256 * 1024,
  audioBytes: 3 * 1024 * 1024, // hơn 90 giây WAV 16 kHz một kênh
  perMinute: 60, // theo địa chỉ mạng; cả lớp dùng chung Wi-Fi thường chung một địa chỉ
  perDay: 3000 // số lần gọi AI toàn hệ thống, tính cả lần gọi lại khi AI trả lời sai định dạng
}
// Trần sử dụng mỗi ngày của toàn hệ thống cho từng loại dịch vụ tốn tiền: [biến môi trường, mặc định, lời báo khi hết].
const QUOTAS = {
  ai: ['AI_LIMIT_PER_DAY', LIMITS.perDay, 'Hôm nay hệ thống đã dùng hết lượt AI. Bạn có thể tiếp tục ở chế độ demo.'],
  stt: ['SPEECH_STT_SECONDS_PER_DAY', 7200, 'Hôm nay hệ thống đã dùng hết lượt nhận diện giọng nói. Bạn vẫn luyện được bằng cách gõ.'],
  tts: ['SPEECH_TTS_CHARS_PER_DAY', 3000, 'Hôm nay hệ thống đã dùng hết lượt đọc thành tiếng.']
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

function decodeHeader(request, name) {
  try {
    return decodeURIComponent(request.headers.get(name) || '')
  } catch {
    return ''
  }
}

// Đọc nội dung nhưng dừng ngay khi vượt giới hạn, không tin vào Content-Length.
async function readBody(request, max) {
  if (Number(request.headers.get('Content-Length')) > max) return null
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const c of chunks) { all.set(c, at); at += c.byteLength }
  return all
}

function parseObject(text) {
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

// ---------- Giới hạn lượt gọi ----------
const memory = new Map()

function hitMemory(key, windowMs, now, amount = 1) {
  const slot = Math.floor(now / windowMs)
  if (memory.size > 5000) memory.clear()
  const entry = memory.get(key)
  const count = entry?.slot === slot ? entry.count + amount : amount
  memory.set(key, { slot, count })
  return count
}

// Bộ đếm trong D1 dùng chung cho mọi máy chủ. Chưa gắn D1 (hoặc D1 lỗi) thì đếm trong bộ nhớ,
// yếu hơn vì mỗi máy chủ Cloudflare có bộ nhớ riêng.
async function hit(env, key, windowMs, now, amount = 1) {
  if (env.DB) {
    const slot = Math.floor(now / windowMs)
    const add = () => env.DB.prepare(
      'INSERT INTO ai_rate_limits (id, count, expires_at) VALUES (?1, ?3, ?2) ON CONFLICT(id) DO UPDATE SET count = count + ?3 RETURNING count'
    ).bind(`${key}:${slot}`, (slot + 2) * windowMs, amount).first('count')
    try {
      const count = await add()
      if (count === amount) await env.DB.prepare('DELETE FROM ai_rate_limits WHERE expires_at < ?1').bind(now).run()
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
  return hitMemory(`db:${key}`, windowMs, now, amount)
}

const limitOf = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback)

// Bọc một API: kiểm tra cấu hình, nguồn gọi, mã truy cập, kích thước, số lượt; rồi chạy
// work({ input, provider, audio }) và trả kết quả dạng JSON (hoặc một Response). work báo lỗi bằng ApiError.
//   create: tạo dịch vụ mà API này cần (mặc định là AI ngôn ngữ), ném lỗi nếu máy chủ chưa cấu hình
//   audio: true khi thân yêu cầu là âm thanh, còn tham số nằm trong tiêu đề X-Params
export function guarded(work, { create = aiService, audio = false } = {}) {
  return async ({ request, env }) => {
    try {
      const { data, provider } = await run(request, env, work, { create, audio })
      if (data instanceof Response) return data
      return json({ ...data, simulated: provider.simulated }, 200)
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message, code: e.code }, e.status, e.headers)
      // Không ghi nội dung lỗi: có thể chứa câu trả lời của người học.
      console.error(`Lỗi không mong đợi trong API (${e?.name}).`)
      return json({ error: 'Máy chủ gặp lỗi. Hãy thử lại.', code: 'server' }, 500)
    }
  }
}

// Mỗi lần gọi AI (kể cả gọi lại) đều tính vào hạn mức ngày của toàn hệ thống.
function aiService(env, spend) {
  const provider = createProvider(env)
  return { ...provider, complete: async (task) => { await spend('ai', 1); return provider.complete(task) } }
}

async function run(request, env, work, { create, audio }) {
  const local = env.AI_LOCAL === 'true' // chỉ do vite.config.js đặt khi chạy trên máy lập trình viên
  const spend = async (kind, amount) => {
    const [name, fallback, message] = QUOTAS[kind]
    if ((await hit(env, kind === 'ai' ? 'all' : kind, DAY, Date.now(), Math.ceil(amount))) > limitOf(env[name], fallback)) throw new ApiError(429, 'quota', message)
  }
  const provider = create(env, spend)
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

  if (env.AI_ACCESS_CODE && (await sha256(decodeHeader(request, 'X-Access-Code'))) !== (await sha256(env.AI_ACCESS_CODE))) {
    throw new ApiError(401, 'access', 'Cần mã truy cập AI hợp lệ do nhóm PalSpeak cung cấp.')
  }

  const bytes = await readBody(request, audio ? LIMITS.audioBytes : LIMITS.bodyBytes)
  if (bytes === null) throw new ApiError(413, 'size', 'Nội dung gửi lên quá lớn.')
  const input = parseObject(audio ? decodeHeader(request, 'X-Params') || '{}' : new TextDecoder().decode(bytes))
  if (!input) throw new ApiError(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')

  if ((await hit(env, `ip:${ip}`, MINUTE, now)) > perMinute) throw tooFast()

  return { data: await work({ input, provider, audio: audio ? bytes : null }), provider }
}
