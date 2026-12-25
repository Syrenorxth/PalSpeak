// Nối trình duyệt với máy chủ thật của PalSpeak trong kiểm thử: fetch('/api/...') chạy đúng hàm trong functions/api,
// chỉ nhà cung cấp AI bên ngoài (https://ai.example) là giả lập.
import { vi } from 'vitest'

export const ORIGIN = 'https://app.example'
export const ENV = { AI_API_KEY: 'test-key', AI_ACCESS_CODE: 'mã-lớp', AI_BASE_URL: 'https://ai.example/v1/', AI_MODEL: 'server-model' }
export const SIMULATED = { AI_PROVIDER: 'simulated', AI_ACCESS_CODE: 'mã-lớp' }

export const completion = (content) => Response.json({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] })

// Nạp lại các hàm máy chủ để bộ đếm trong bộ nhớ bắt đầu từ 0.
export async function loadRoutes() {
  vi.resetModules()
  const [reply, evaluate, analyze, speakingReply, speakingEvaluate, transcribe, synthesize] = await Promise.all([
    import('../../functions/api/interview/reply.js'),
    import('../../functions/api/interview/evaluate.js'),
    import('../../functions/api/cv/analyze.js'),
    import('../../functions/api/speaking/reply.js'),
    import('../../functions/api/speaking/evaluate.js'),
    import('../../functions/api/speech/transcribe.js'),
    import('../../functions/api/speech/synthesize.js')
  ])
  return {
    '/api/interview/reply': reply, '/api/interview/evaluate': evaluate, '/api/cv/analyze': analyze,
    '/api/speaking/reply': speakingReply, '/api/speaking/evaluate': speakingEvaluate,
    '/api/speech/transcribe': transcribe, '/api/speech/synthesize': synthesize
  }
}

export const requestTo = (path, body, { origin = ORIGIN, code = 'mã-lớp', ip = '1.1.1.1' } = {}) => new Request(`${ORIGIN}${path}`, {
  method: 'POST',
  headers: { ...(origin ? { Origin: origin } : {}), 'X-Access-Code': encodeURIComponent(code), 'CF-Connecting-IP': ip },
  body: typeof body === 'string' ? body : JSON.stringify(body)
})

// provider: hàm (body, init) → Response cho từng lần gọi nhà cung cấp, hoặc danh sách câu trả lời lần lượt.
// Trả về { provider, api }: hai mock để xem đã gọi gì.
export async function connect({ env = ENV, provider = [] } = {}) {
  const routes = await loadRoutes()
  const queue = Array.isArray(provider) ? [...provider] : null
  const answer = vi.fn(async (body, init) => {
    const next = queue ? queue.shift() : await provider(body, init)
    if (next instanceof Error) throw next
    if (next === undefined) throw new Error('Kiểm thử không chuẩn bị đủ câu trả lời của AI.')
    return next instanceof Response ? next.clone() : completion(next)
  })
  const api = vi.fn(async (path, init) => {
    init.signal?.throwIfAborted()
    return routes[path].onRequestPost({ request: requestTo(path, init.body), env })
  })
  vi.stubGlobal('fetch', (url, init) => (url.startsWith('/api/') ? api(url, init) : answer(JSON.parse(init.body), init)))
  return { provider: answer, api }
}

export const sentTo = (mock, i = -1) => mock.mock.calls.at(i)[0]
