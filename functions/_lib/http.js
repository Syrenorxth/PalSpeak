// Phần dùng chung của mọi API: đọc yêu cầu có giới hạn, trả JSON, đếm trong bộ nhớ, băm.
import { ApiError } from './errors.js'

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
  })

export const errorJson = (e) => {
  if (e instanceof ApiError) return json({ error: e.message, code: e.code }, e.status, e.headers)
  // Không ghi nội dung lỗi: có thể chứa câu trả lời của người học.
  console.error(`Lỗi không mong đợi trong API (${e?.name}).`)
  return json({ error: 'Máy chủ gặp lỗi. Hãy thử lại.', code: 'server' }, 500)
}

export async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Đọc nội dung nhưng dừng ngay khi vượt giới hạn, không tin vào Content-Length.
export async function readBody(request, max) {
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

export function parseObject(text) {
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

const memory = new Map()

export function hitMemory(key, windowMs, now, amount = 1) {
  const slot = Math.floor(now / windowMs)
  if (memory.size > 5000) memory.clear()
  const entry = memory.get(key)
  const count = entry?.slot === slot ? entry.count + amount : amount
  memory.set(key, { slot, count })
  return count
}

// Chỉ nhận yêu cầu thay đổi dữ liệu từ chính trang PalSpeak (chống giả mạo yêu cầu từ trang khác).
export function requireSameOrigin(request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) throw new ApiError(403, 'origin', 'Yêu cầu không đến từ trang PalSpeak.')
}

export const tooFast = () => new ApiError(429, 'rate', 'Bạn gửi quá nhanh. Hãy đợi một phút rồi thử lại.', { 'Retry-After': '60' })
export const ipOf = (request, salt = '') => sha256(`${salt}:${request.headers.get('CF-Connecting-IP') || 'local'}`)
