// Dịch vụ giọng nói ở máy chủ: nói thành chữ và đọc chữ thành tiếng qua Cloudflare Workers AI (REST API).
// Tùy chọn: chưa cấu hình thì app dùng giọng nói có sẵn trong trình duyệt.
//
//   CLOUDFLARE_ACCOUNT_ID   mã tài khoản
//   CLOUDFLARE_API_TOKEN    Secret. Token chỉ cần quyền Workers AI (Read và Edit). Không bao giờ gửi xuống trình duyệt.
//   CLOUDFLARE_STT_MODEL    mặc định @cf/openai/whisper-large-v3-turbo
//   CLOUDFLARE_TTS_MODEL    mặc định @cf/deepgram/aura-2-en (chỉ tiếng Anh)
//   SPEECH_PROVIDER         "simulated" để thử luồng ghi âm: luôn trả về một câu soạn sẵn, không nghe âm thanh
//   SPEECH_ENABLED          "true" lúc build trên Cloudflare, khi token để dạng Secret nên bước build không thấy
// Âm thanh chỉ nằm trong bộ nhớ khi xử lý yêu cầu, không được lưu hay ghi log.
import { ApiError } from './errors.js'
import { pronunciationOn } from './pronunciation.js'

const DEFAULTS = { stt: '@cf/openai/whisper-large-v3-turbo', tts: '@cf/deepgram/aura-2-en' }
const TIMEOUT = 60_000
export const MAX_TTS_CHARS = 1200
export const MAX_AUDIO_SECONDS = 92
export const SIMULATED_TRANSCRIPT = 'This is a simulated transcript, not your real words.'

// Trình duyệt được dùng gì (vite.config.js đọc lúc build). Không chứa giá trị bí mật nào.
export function speechFeatures(env) {
  const cloudflare = Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) || env.SPEECH_ENABLED === 'true'
  const simulated = env.SPEECH_PROVIDER === 'simulated'
  return { stt: cloudflare || simulated, tts: cloudflare && !simulated, assess: pronunciationOn(env) }
}

// Đọc phần đầu file WAV. Chỉ nhận PCM 16 bit, 16 kHz, một kênh (src/lib/recorder.js luôn ghi như vậy).
export function wavSeconds(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at) => String.fromCharCode(...bytes.subarray(at, at + 4))
  const ok = bytes.length > 44 && tag(0) === 'RIFF' && tag(8) === 'WAVE' && tag(12) === 'fmt ' && tag(36) === 'data' &&
    view.getUint16(20, true) === 1 && view.getUint16(22, true) === 1 && view.getUint32(24, true) === 16_000 && view.getUint16(34, true) === 16
  if (!ok) throw new ApiError(400, 'audio', 'Bản ghi âm không đúng định dạng.')
  const seconds = (bytes.length - 44) / 32_000
  if (seconds > MAX_AUDIO_SECONDS) throw new ApiError(413, 'size', 'Bản ghi âm quá dài.')
  if (seconds < 0.3) throw new ApiError(400, 'audio', 'Bản ghi âm quá ngắn.')
  return seconds
}

function toBase64(bytes) {
  if (bytes.toBase64) return bytes.toBase64()
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

async function runModel(env, model, body) {
  let res
  try {
    res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT)
    })
  } catch (e) {
    if (e?.name === 'TimeoutError') throw new ApiError(504, 'timeout', 'Dịch vụ giọng nói phản hồi quá lâu. Hãy thử lại.')
    console.error('Không gọi được dịch vụ giọng nói.')
    throw new ApiError(502, 'provider', 'Không kết nối được với dịch vụ giọng nói. Hãy thử lại hoặc gõ câu trả lời.')
  }
  if (res.ok) return res
  console.error(`Dịch vụ giọng nói trả lỗi ${res.status}.`)
  if (res.status === 401 || res.status === 403) throw new ApiError(502, 'config', 'Dịch vụ giọng nói từ chối cấu hình của máy chủ.')
  if (res.status === 429) throw new ApiError(429, 'provider', 'Dịch vụ giọng nói đang quá tải hoặc hết hạn mức. Bạn vẫn luyện được bằng cách gõ.')
  throw new ApiError(502, 'provider', 'Dịch vụ giọng nói đang gặp sự cố. Hãy thử lại hoặc gõ câu trả lời.')
}

const modelOf = (value, fallback) => {
  const model = value || fallback
  if (!/^@cf\/[\w.-]+\/[\w.-]+$/.test(model)) throw new ApiError(503, 'config', 'Tên model giọng nói trên máy chủ không hợp lệ.')
  return model
}

// Dùng với guarded(work, { create: speechService }). Mỗi lần gọi đều trừ vào trần sử dụng trong ngày.
export function speechService(env, spend) {
  if (env.SPEECH_PROVIDER === 'simulated') {
    return {
      simulated: true,
      transcribe: async (audio) => { await spend('stt', wavSeconds(audio)); return SIMULATED_TRANSCRIPT },
      synthesize: async () => { throw new ApiError(503, 'config', 'Chế độ giọng nói mô phỏng không đọc thành tiếng.') }
    }
  }
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_API_TOKEN) throw new ApiError(503, 'config', 'Máy chủ chưa cấu hình dịch vụ giọng nói.')
  if (!/^[\w-]+$/.test(env.CLOUDFLARE_ACCOUNT_ID)) throw new ApiError(503, 'config', 'CLOUDFLARE_ACCOUNT_ID trên máy chủ không hợp lệ.')
  return {
    simulated: false,
    async transcribe(audio, language) {
      const seconds = wavSeconds(audio)
      const model = modelOf(env.CLOUDFLARE_STT_MODEL, DEFAULTS.stt)
      await spend('stt', seconds)
      const res = await runModel(env, model, { audio: toBase64(audio), language, vad_filter: true })
      const text = (await res.json().catch(() => null))?.result?.text
      if (typeof text !== 'string') throw new ApiError(502, 'provider', 'Dịch vụ giọng nói trả về dữ liệu không đọc được.')
      return text.trim()
    },
    async synthesize(text) {
      const model = modelOf(env.CLOUDFLARE_TTS_MODEL, DEFAULTS.tts)
      await spend('tts', text.length)
      const res = await runModel(env, model, { text })
      const type = res.headers.get('Content-Type') || ''
      if (!type.startsWith('audio/')) throw new ApiError(502, 'provider', 'Dịch vụ giọng nói trả về dữ liệu không đọc được.')
      return { type, body: await res.arrayBuffer() }
    }
  }
}
