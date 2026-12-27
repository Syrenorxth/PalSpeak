// Lớp bảo vệ chung cho mọi API của PalSpeak: chặn yêu cầu không hợp lệ TRƯỚC khi gọi (và trả tiền cho) nhà cung cấp AI.
//
// Biến môi trường (Cloudflare Pages > Settings > Variables and Secrets):
//   AI_API_KEY                        Secret, chỉ cần khi dùng OpenAI hoặc Gemini; AI_PROVIDER=cloudflare thì không cần
//   AI_ACCESS_CODE                    Secret. Bắt buộc khi chưa bật tài khoản; khi đã bật thì chỉ cần cho tài khoản demo
//   AI_PROVIDER                       "cloudflare" hoặc "simulated" (xem provider.js); để trống thì dùng AI_API_KEY
//   AI_BASE_URL, AI_MODEL             nhà cung cấp và model
//   AI_REASONING_EFFORT, AI_OUTPUT_FORMAT   tùy chọn
//   AI_LIMIT_PER_MINUTE, AI_LIMIT_PER_DAY   tùy chọn
//   AI_USER_LIMIT_PER_DAY, SPEECH_USER_STT_SECONDS_PER_DAY, SPEECH_USER_TTS_CHARS_PER_DAY   tùy chọn, trần của một tài khoản
//   Giọng nói: xem speech.js. Tài khoản: xem users.js
// Liên kết D1 tên DB (nên có): bộ đếm lượt gọi dùng chung cho mọi máy chủ Cloudflare.
import { ApiError } from './errors.js'
import { errorJson, hitMemory, ipOf, json, parseObject, readBody, requireSameOrigin, sha256, tooFast } from './http.js'
import { createProvider } from './provider.js'
import { accountsOn, userOf, withDb } from './users.js'

export const LIMITS = {
  bodyBytes: 256 * 1024,
  audioBytes: 3 * 1024 * 1024, // hơn 90 giây WAV 16 kHz một kênh
  perMinute: 60, // theo địa chỉ mạng; cả lớp dùng chung Wi-Fi thường chung một địa chỉ
  perDay: 3000 // số lần gọi AI toàn hệ thống, tính cả lần gọi lại khi AI trả lời sai định dạng
}
// Trần sử dụng mỗi ngày của toàn hệ thống cho từng loại dịch vụ tốn tiền: [biến môi trường, mặc định, lời báo khi hết].
export const QUOTAS = {
  ai: ['AI_LIMIT_PER_DAY', LIMITS.perDay, 'Hôm nay hệ thống đã dùng hết lượt AI. Bạn có thể tiếp tục ở chế độ demo.'],
  stt: ['SPEECH_STT_SECONDS_PER_DAY', 7200, 'Hôm nay hệ thống đã dùng hết lượt nhận diện giọng nói. Bạn vẫn luyện được bằng cách gõ.'],
  tts: ['SPEECH_TTS_CHARS_PER_DAY', 3000, 'Hôm nay hệ thống đã dùng hết lượt đọc thành tiếng.'],
  // 570 giây/ngày giữ cả tháng dưới 5 giờ của gói miễn phí Azure F0.
  assess: ['PRONUNCIATION_SECONDS_PER_DAY', 570, 'Hôm nay hệ thống đã dùng hết lượt chấm phát âm.']
}
// Trần mỗi ngày của một tài khoản đăng nhập, thay cho mã truy cập dùng chung.
const USER_QUOTAS = {
  ai: ['AI_USER_LIMIT_PER_DAY', 80, 'Hôm nay bạn đã dùng hết lượt AI. Bạn có thể tiếp tục ở chế độ demo.'],
  stt: ['SPEECH_USER_STT_SECONDS_PER_DAY', 900, 'Hôm nay bạn đã dùng hết lượt nhận diện giọng nói. Bạn vẫn luyện được bằng cách gõ.'],
  tts: ['SPEECH_USER_TTS_CHARS_PER_DAY', 1500, 'Hôm nay bạn đã dùng hết lượt đọc thành tiếng.'],
  assess: ['PRONUNCIATION_USER_SECONDS_PER_DAY', 120, 'Hôm nay bạn đã dùng hết lượt chấm phát âm.']
}
const MINUTE = 60_000
const DAY = 86_400_000

function decodeHeader(request, name) {
  try {
    return decodeURIComponent(request.headers.get(name) || '')
  } catch {
    return ''
  }
}

// ---------- Giới hạn lượt gọi ----------
// Bộ đếm trong D1 dùng chung cho mọi máy chủ. Chưa gắn D1 (hoặc D1 lỗi) thì đếm trong bộ nhớ,
// yếu hơn vì mỗi máy chủ Cloudflare có bộ nhớ riêng.
export async function hit(env, key, windowMs, now, amount = 1) {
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

// Tên bộ đếm trong ngày của từng dịch vụ; 'all' là tên cũ của lượt gọi AI.
export const quotaKey = (kind) => (kind === 'ai' ? 'all' : kind)
export const limitOf = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback)

// Bọc một API: kiểm tra cấu hình, nguồn gọi, mã truy cập, kích thước, số lượt; rồi chạy
// work({ input, provider, audio, user, env }) và trả kết quả dạng JSON (hoặc một Response). work báo lỗi bằng ApiError.
//   create: tạo dịch vụ mà API này cần (mặc định là AI ngôn ngữ), ném lỗi nếu máy chủ chưa cấu hình
//   audio: true khi thân yêu cầu là âm thanh, còn tham số nằm trong tiêu đề X-Params
export function guarded(work, { create = aiService, audio = false } = {}) {
  return async ({ request, env }) => {
    try {
      const { data, provider } = await run(request, env, work, { create, audio })
      if (data instanceof Response) return data
      return json({ ...data, simulated: provider.simulated }, 200)
    } catch (e) {
      return errorJson(e)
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
  let user = null
  const spend = async (kind, amount) => {
    if (user) {
      const [limit, most, notice] = USER_QUOTAS[kind]
      const used = await withDb(() => env.DB.prepare(
        'INSERT INTO ai_usage (user_id, day, kind, amount) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(user_id, day, kind) DO UPDATE SET amount = amount + ?4 RETURNING amount'
      ).bind(user.id, new Date().toISOString().slice(0, 10), kind, Math.ceil(amount)).first('amount'))
      if (used > limitOf(env[limit], most)) throw new ApiError(429, 'quota', notice)
    }
    const [name, fallback, message] = QUOTAS[kind]
    if ((await hit(env, quotaKey(kind), DAY, Date.now(), Math.ceil(amount))) > limitOf(env[name], fallback)) throw new ApiError(429, 'quota', message)
  }
  const provider = create(env, spend)
  const accounts = accountsOn(env)
  if (!local && !env.AI_ACCESS_CODE && !accounts) throw new ApiError(503, 'config', 'Máy chủ chưa cấu hình AI_ACCESS_CODE nên chế độ AI đang tắt.')
  requireSameOrigin(request)

  const now = Date.now()
  const perMinute = limitOf(env.AI_LIMIT_PER_MINUTE, LIMITS.perMinute)
  const ip = await ipOf(request, env.AI_API_KEY || env.CLOUDFLARE_API_TOKEN)
  // Đếm cả lượt sai mã để không dò được mã truy cập.
  if (hitMemory(`ip:${ip}`, MINUTE, now) > perMinute) throw tooFast()

  // Người đã đăng nhập dùng hạn mức riêng; tài khoản demo cần mã truy cập.
  user = await withDb(() => userOf(request, env))
  if (!user && env.AI_ACCESS_CODE && (await sha256(decodeHeader(request, 'X-Access-Code'))) !== (await sha256(env.AI_ACCESS_CODE))) {
    throw new ApiError(401, 'access', 'Cần mã truy cập AI hợp lệ do nhóm PalSpeak cung cấp.')
  }
  if (!user && !env.AI_ACCESS_CODE && !local) throw new ApiError(401, 'login', 'Hãy đăng nhập bằng Google để dùng AI.')

  const bytes = await readBody(request, audio ? LIMITS.audioBytes : LIMITS.bodyBytes)
  if (bytes === null) throw new ApiError(413, 'size', 'Nội dung gửi lên quá lớn.')
  const input = parseObject(audio ? decodeHeader(request, 'X-Params') || '{}' : new TextDecoder().decode(bytes))
  if (!input) throw new ApiError(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')

  if ((await hit(env, `ip:${ip}`, MINUTE, now)) > perMinute) throw tooFast()

  return { data: await work({ input, provider, audio: audio ? bytes : null, user, env }), provider }
}
