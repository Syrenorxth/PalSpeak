// Người dùng thử nghiệm nói chuyện với đúng các API tài khoản, có cookie riêng như một trình duyệt thật.
import { vi } from 'vitest'
import { openLocalDb } from '../../../scripts/localDb.js'

export const ORIGIN = 'https://app.example'
export const ANSWERS = 'In my final year I was responsible for the backend of a shop project. My goal was a stable API. First I designed the database, then I built 12 endpoints. Finally, the result was a page load reduced by 40%.'
const BASE = { AUTH_PROVIDER: 'simulated', AI_LOCAL: 'true', AI_PROVIDER: 'simulated' }

export function device(server, more = {}, jar = new Map()) {
  const env = { ...BASE, DB: server.DB, ...more }
  const raw = async (method, path, body, { origin = ORIGIN } = {}) => {
    const res = await server.handleApi(new Request(`${ORIGIN}${path}`, {
      method,
      headers: { ...(origin ? { Origin: origin } : {}), Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) })
    }), env)
    for (const c of res.headers.getSetCookie()) {
      const [, name, value] = c.match(/^([^=]+)=([^;]*)/)
      if (value) jar.set(name, value)
      else jar.delete(name)
    }
    return res
  }
  const audio = (path, params, blob) => server.handleApi(new Request(`${ORIGIN}${path}`, {
    method: 'POST', body: blob, headers: { Origin: ORIGIN, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), 'X-Params': encodeURIComponent(JSON.stringify(params)) }
  }), env)
  return {
    raw,
    audio,
    api: async (...args) => { const res = await raw(...args); return { status: res.status, body: await res.json().catch(() => null) } },
    copy: () => device(server, more, new Map(jar))
  }
}
// Nạp lại mã máy chủ để bộ đếm trong bộ nhớ bắt đầu từ 0.
device.server = async () => {
  vi.resetModules()
  return { ...openLocalDb(), handleApi: (await import('../../../scripts/localApi.js')).handleApi }
}

export async function signUp(server, name, { terms = true, env } = {}) {
  const who = device(server, env)
  const start = await who.raw('GET', `/api/auth/google?as=${name}`)
  await who.raw('GET', start.headers.get('Location'))
  if (terms) await who.api('POST', '/api/me/consents', { kind: 'terms', granted: true })
  return who
}
