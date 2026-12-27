// Đăng nhập bằng Google (OpenID Connect, luồng máy chủ). Tài liệu: https://developers.google.com/identity/openid-connect/openid-connect
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (Secret). Địa chỉ quay về phải khai báo đúng: https://<tên miền>/api/auth/callback
// ID token lấy thẳng từ Google qua HTTPS bằng client secret nên không cần kiểm tra chữ ký; các trường còn lại vẫn kiểm tra đủ.
import { ApiError } from './errors.js'

const fail = () => new ApiError(502, 'google', 'Không đăng nhập được bằng Google. Hãy thử lại.')
export const callbackUrl = (request) => new URL('/api/auth/callback', request.url).href

export function googleUrl(env, request, state, nonce) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID.trim(), redirect_uri: callbackUrl(request), response_type: 'code', scope: 'openid email profile', state, nonce, prompt: 'select_account'
  })
  return url.href
}

function claimsOf(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))))
  } catch {
    throw fail()
  }
}

export async function googleIdentity(env, request, code, nonce) {
  let res
  try {
    res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID.trim(), client_secret: env.GOOGLE_CLIENT_SECRET.trim(), redirect_uri: callbackUrl(request), grant_type: 'authorization_code' }).toString(),
      signal: AbortSignal.timeout(15_000)
    })
  } catch {
    throw fail()
  }
  if (!res.ok) {
    console.error(`Google trả lỗi ${res.status} khi đổi mã đăng nhập.`)
    // 401: Google không nhận GOOGLE_CLIENT_ID hoặc GOOGLE_CLIENT_SECRET, người dùng thử lại cũng vô ích.
    if (res.status === 401) throw new ApiError(502, 'google_config', 'Đăng nhập Google đang được cấu hình sai.')
    throw fail()
  }
  const c = claimsOf((await res.json().catch(() => null))?.id_token || '')
  const ok = ['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) && c.aud === env.GOOGLE_CLIENT_ID.trim() && c.exp * 1000 > Date.now() && c.nonce === nonce && typeof c.sub === 'string' && c.sub
  if (!ok) throw fail()
  if (String(c.email_verified) !== 'true' || typeof c.email !== 'string') throw new ApiError(403, 'email', 'Tài khoản Google này chưa xác minh email.')
  return { sub: c.sub, email: c.email.toLowerCase(), name: String(c.name || c.email.split('@')[0]).slice(0, 80) }
}
