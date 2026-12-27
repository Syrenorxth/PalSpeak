// Đăng nhập bằng email và mật khẩu. Trình duyệt gửi khóa đã băm chậm (src/lib/passwordKey.js), không gửi mật khẩu.
import { cleanText } from '../../src/lib/text.js'
import { ApiError } from './errors.js'
import { hit } from './guard.js'
import { ipOf, sha256 } from './http.js'
import { randomToken } from './users.js'

const WINDOW = 15 * 60_000
export const PASSWORD_SUB = 'password:' // tiền tố của users.google_sub khi tài khoản chưa nối với Google

export function readEmail(value) {
  const email = cleanText(value).toLowerCase()
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'email', 'Email chưa đúng định dạng.')
  return email
}
export function readKey(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) throw new ApiError(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')
  return value
}
export const hashKey = (key, salt) => sha256(`${salt}:${key}`)
export async function newHash(key) {
  const salt = randomToken()
  return { salt, hash: await hashKey(key, salt) }
}

// Chống dò mật khẩu. Trần theo địa chỉ mạng để rộng vì cả lớp thường dùng chung một Wi-Fi.
export async function slowDown(env, request, name, { subject, perSubject = 10, perIp = 100 }) {
  const now = Date.now()
  const counts = [await hit(env, `${name}-ip:${await ipOf(request)}`, WINDOW, now), subject ? await hit(env, `${name}:${await sha256(subject)}`, WINDOW, now) : 0]
  if (counts[0] > perIp || counts[1] > perSubject) throw new ApiError(429, 'rate', 'Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.', { 'Retry-After': '900' })
}
