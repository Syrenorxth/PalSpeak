// GET /api/auth/google?next=/dashboard: chuyển sang trang đăng nhập của Google.
import { googleUrl } from '../../_lib/google.js'
import { account, randomToken, setCookie, simulatedLogin } from '../../_lib/users.js'

export const onRequestGet = account(({ env, request }) => {
  const query = new URL(request.url).searchParams
  const next = query.get('next') || ''
  const state = randomToken()
  const nonce = randomToken()
  // Chỉ quay về trang trong app, không nhận địa chỉ ngoài.
  const page = /^\/[a-z0-9/?=&%-]*$/i.test(next) && !next.startsWith('//') ? next : '/'
  const target = simulatedLogin(env) ? `/api/auth/callback?state=${state}&code=${encodeURIComponent(query.get('as') || 'sinhvien')}` : googleUrl(env, request, state, nonce)
  return new Response(null, {
    status: 302,
    headers: { Location: target, 'Cache-Control': 'no-store', 'Set-Cookie': setCookie(env, 'ps_oauth', `${state}.${nonce}.${encodeURIComponent(page)}`, 600) }
  })
}, { guest: true })
