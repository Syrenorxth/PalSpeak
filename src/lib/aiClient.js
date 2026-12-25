// Gọi API của máy chủ PalSpeak (functions/api). Trình duyệt không giữ API key và không tự soạn lời nhắc cho AI.
import { storage } from '../services/storage.js'

/* global __AI_ENABLED__, __AI_SIMULATED__, __SPEECH__ */
export const AI_ENABLED = typeof __AI_ENABLED__ !== 'undefined' && __AI_ENABLED__
// Máy chủ dùng AI mô phỏng (AI_PROVIDER=simulated). Kết quả thật sự lấy theo trường "simulated" máy chủ trả về.
export const AI_SIMULATED = typeof __AI_SIMULATED__ !== 'undefined' && __AI_SIMULATED__
// Dịch vụ giọng nói của máy chủ: { stt, tts, assess }. Tất cả tắt ở chế độ demo.
export const SPEECH = typeof __SPEECH__ !== 'undefined' ? __SPEECH__ : { stt: false, tts: false, assess: false }

const CLIENT_TIMEOUT = 95_000 // dài hơn thời gian tối đa của máy chủ (functions/_lib/provider.js) để nhận được lỗi rõ ràng

// Mã truy cập AI trong giai đoạn thử nghiệm, lưu trên trình duyệt này.
const ACCESS_KEY = 'palspeak:ai-access-code'
export const getAccessCode = () => storage.get(ACCESS_KEY, '')
export const setAccessCode = (code) => (code.trim() ? storage.set(ACCESS_KEY, code.trim()) : storage.remove(ACCESS_KEY))

// Gửi yêu cầu; lỗi mạng, quá giờ và lỗi của máy chủ đều thành Error có lời giải thích, kèm status và code.
export async function callApi(path, { method = 'POST', headers = {}, body, signal, read = 'json' } = {}) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  let tooSlow = false
  const timer = setTimeout(() => { tooSlow = true; cancel() }, CLIENT_TIMEOUT)
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel)
  const code = getAccessCode()
  let res
  let data
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { ...headers, ...(code ? { 'X-Access-Code': encodeURIComponent(code) } : {}) },
      body,
      signal: controller.signal
    })
    data = res.ok && read === 'blob' ? await res.blob() : await res.json().catch((e) => { if (controller.signal.aborted) throw e; return null })
  } catch (e) {
    if (signal?.aborted) throw e
    throw Object.assign(new Error(tooSlow ? 'Máy chủ phản hồi quá lâu.' : 'Không kết nối được với máy chủ. Hãy kiểm tra mạng.', { cause: e }), { code: 'network' })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
  if (!res.ok) {
    const error = new Error(typeof data?.error === 'string' ? data.error : `Máy chủ trả lỗi ${res.status}.`)
    error.status = res.status
    error.code = data?.code
    throw error
  }
  if (!data || typeof data !== 'object') throw new Error('Máy chủ trả về dữ liệu không đọc được.')
  return data
}

const JSON_TYPE = { 'Content-Type': 'application/json' }
export const postApi = (path, body, signal) => callApi(path, { headers: JSON_TYPE, body: JSON.stringify(body), signal })
export const postForAudio = (path, body, signal) => callApi(path, { headers: JSON_TYPE, body: JSON.stringify(body), signal, read: 'blob' })
// Âm thanh nằm trong thân yêu cầu, tham số nằm trong tiêu đề X-Params.
export const postAudio = (path, blob, params = {}, signal) => callApi(path, { headers: { 'Content-Type': 'audio/wav', 'X-Params': encodeURIComponent(JSON.stringify(params)) }, body: blob, signal })
