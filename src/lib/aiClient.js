// Gọi API của máy chủ PalSpeak (functions/api). Trình duyệt không giữ API key và không tự soạn lời nhắc cho AI.
import { storage } from '../services/storage.js'

/* global __AI_ENABLED__, __AI_SIMULATED__ */
export const AI_ENABLED = typeof __AI_ENABLED__ !== 'undefined' && __AI_ENABLED__
// Máy chủ dùng AI mô phỏng (AI_PROVIDER=simulated). Kết quả thật sự lấy theo trường "simulated" máy chủ trả về.
export const AI_SIMULATED = typeof __AI_SIMULATED__ !== 'undefined' && __AI_SIMULATED__

const CLIENT_TIMEOUT = 95_000 // dài hơn thời gian tối đa của máy chủ (functions/_lib/provider.js) để nhận được lỗi rõ ràng

// Mã truy cập AI trong giai đoạn thử nghiệm, lưu trên trình duyệt này.
const ACCESS_KEY = 'palspeak:ai-access-code'
export const getAccessCode = () => storage.get(ACCESS_KEY, '')
export const setAccessCode = (code) => (code.trim() ? storage.set(ACCESS_KEY, code.trim()) : storage.remove(ACCESS_KEY))

export async function postApi(path, body, signal) {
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
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(code ? { 'X-Access-Code': encodeURIComponent(code) } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal
    })
    data = await res.json().catch((e) => { if (controller.signal.aborted) throw e; return null })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new Error(tooSlow ? 'AI phản hồi quá lâu.' : 'Không kết nối được với máy chủ. Hãy kiểm tra mạng.', { cause: e })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
  if (!res.ok) {
    const error = new Error(typeof data?.error === 'string' ? data.error : `Máy chủ AI trả lỗi ${res.status}.`)
    error.status = res.status
    error.code = data?.code
    throw error
  }
  if (!data || typeof data !== 'object') throw new Error('Máy chủ AI trả về dữ liệu không đọc được.')
  return data
}
