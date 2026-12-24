import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'

const ORIGIN = 'https://app.example'
const env = { AI_API_KEY: 'test-key', AI_ACCESS_CODE: 'mã-lớp', AI_BASE_URL: 'https://ai.example/v1/', AI_MODEL: 'server-model' }
const ok = { messages: [{ role: 'user', content: 'x' }] }
let onRequestPost
let LIMITS
let provider

// Nạp lại module cho mỗi bài để bộ đếm trong bộ nhớ bắt đầu từ 0.
beforeEach(async () => {
  vi.resetModules()
  ;({ onRequestPost, LIMITS } = await import('../../functions/api/chat.js'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  provider = vi.fn(async () => Response.json({ choices: [{ message: { content: 'hi' } }], usage: { secret: 1 } }))
  vi.stubGlobal('fetch', provider)
})

const call = (body = ok, { e = env, origin = ORIGIN, code = 'mã-lớp', ip = '1.1.1.1' } = {}) => onRequestPost({
  request: new Request(`${ORIGIN}/api/chat`, {
    method: 'POST',
    headers: { ...(origin ? { Origin: origin } : {}), 'X-Access-Code': encodeURIComponent(code), 'CF-Connecting-IP': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  }),
  env: e
})
const refused = async (res, status, code) => {
  expect(res.status).toBe(status)
  expect((await res.json()).code).toBe(code)
}

describe('từ chối trước khi gọi nhà cung cấp AI', () => {
  it.each([
    ['thiếu API key', ok, { e: {} }, 503, 'config'],
    ['chưa đặt mã truy cập ở máy chủ', ok, { e: { ...env, AI_ACCESS_CODE: '' } }, 503, 'config'],
    ['thiếu Origin', ok, { origin: '' }, 403, 'origin'],
    ['Origin lạ', ok, { origin: 'https://evil.example' }, 403, 'origin'],
    ['thiếu mã', ok, { code: '' }, 401, 'access'],
    ['sai mã', ok, { code: 'sai' }, 401, 'access'],
    ['không phải JSON', 'not json', {}, 400, 'invalid'],
    ['JSON null', 'null', {}, 400, 'invalid'],
    ['không có messages', {}, {}, 400, 'invalid'],
    ['vai trò lạ', { messages: [{ role: 'tool', content: 'x' }] }, {}, 400, 'invalid'],
    ['nội dung không phải chữ', { messages: [{ role: 'user', content: [{ type: 'image_url' }] }] }, {}, 400, 'invalid'],
    ['quá nhiều tin nhắn', { messages: Array(61).fill(ok.messages[0]) }, {}, 400, 'invalid'],
    ['quá nhiều chữ', { messages: [{ role: 'user', content: 'a'.repeat(80_001) }] }, {}, 400, 'invalid'],
    ['nội dung quá lớn', 'a'.repeat(300_000), {}, 413, 'size']
  ])('%s', async (_name, body, opts, status, code) => {
    await refused(await call(body, opts), status, code)
    expect(provider).not.toHaveBeenCalled()
  })

  it('quá số lượt mỗi phút, tính riêng từng địa chỉ', async () => {
    const e = { ...env, AI_LIMIT_PER_MINUTE: '2' }
    await call(ok, { e })
    await call(ok, { e })
    const res = await call(ok, { e })
    expect(res.headers.get('Retry-After')).toBe('60')
    await refused(res, 429, 'rate')
    expect((await call(ok, { e, ip: '2.2.2.2' })).status).toBe(200)
    expect(provider).toHaveBeenCalledTimes(3)
  })

  it('dò mã truy cập cũng bị giới hạn', async () => {
    const e = { ...env, AI_LIMIT_PER_MINUTE: '2' }
    await call(ok, { e, code: 'a' })
    await call(ok, { e, code: 'b' })
    await refused(await call(ok, { e }), 429, 'rate')
  })

  it('hết lượt trong ngày của toàn hệ thống', async () => {
    const e = { ...env, AI_LIMIT_PER_DAY: '1' }
    await call(ok, { e })
    await refused(await call(ok, { e, ip: '3.3.3.3' }), 429, 'quota')
    expect(provider).toHaveBeenCalledTimes(1)
  })
})

it('đếm bằng D1: tự tạo bảng, giữ số đếm khi máy chủ khởi động lại, không lưu địa chỉ thật', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T08:00:10Z') }) // không rơi vào ranh giới phút
  const sqlite = new DatabaseSync(':memory:')
  // Giao diện D1 tối giản chạy trên SQLite thật để kiểm tra đúng câu lệnh SQL.
  const DB = {
    prepare(sql) {
      let args = []
      const s = {
        bind: (...a) => { args = a; return s },
        first: async (col) => sqlite.prepare(sql).get(...args)?.[col] ?? null,
        run: async () => { sqlite.prepare(sql).run(...args) }
      }
      return s
    }
  }
  const e = { ...env, DB, AI_LIMIT_PER_MINUTE: '1', AI_LIMIT_PER_DAY: '9' }
  expect((await call(ok, { e })).status).toBe(200)
  vi.resetModules()
  ;({ onRequestPost } = await import('../../functions/api/chat.js'))
  await refused(await call(ok, { e }), 429, 'rate')
  const rows = sqlite.prepare('SELECT id, count FROM ai_rate_limits').all()
  expect(rows.map((r) => [r.id.split(':')[0], r.count]).sort()).toEqual([['all', 1], ['ip', 2]])
  expect(JSON.stringify(rows)).not.toContain('1.1.1.1')
  vi.useRealTimers()
})

describe('gọi nhà cung cấp', () => {
  it('dùng key và model của máy chủ, bỏ qua trường lạ, không trả key về trình duyệt', async () => {
    const res = await call({ ...ok, model: 'client-model', max_tokens: 1e9, temperature: 50, extra: 1 })
    const [url, init] = provider.mock.lastCall
    expect(url).toBe('https://ai.example/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer test-key')
    expect(JSON.parse(init.body)).toEqual({ model: 'server-model', messages: ok.messages, temperature: 1, max_tokens: LIMITS.outputTokens })
    expect(await res.json()).toEqual({ choices: [{ message: { content: 'hi' } }] })
  })

  it('không đặt AI_MODEL thì người gọi vẫn không chọn được model; OpenAI dùng max_completion_tokens', async () => {
    await call({ ...ok, model: 'client-model' }, { e: { AI_API_KEY: 'test-key', AI_ACCESS_CODE: 'mã-lớp', AI_REASONING_EFFORT: 'low' } })
    const body = JSON.parse(provider.mock.lastCall[1].body)
    expect(body).toEqual({ model: 'gpt-6-luna', messages: ok.messages, max_completion_tokens: LIMITS.outputTokens, reasoning_effort: 'low' })
  })

  it.each([
    ['mất kết nối', async () => { throw new TypeError('ECONNREFUSED test-key') }, 502, 'provider'],
    ['quá lâu', async () => { throw new DOMException('x', 'TimeoutError') }, 504, 'timeout'],
    ['quá tải', async () => new Response('org-secret', { status: 429 }), 429, 'provider'],
    ['sai key', async () => new Response('test-key invalid', { status: 401 }), 502, 'config'],
    ['lỗi 500', async () => new Response('boom', { status: 500 }), 502, 'provider'],
    ['trả về HTML', async () => new Response('<html>'), 502, 'provider'],
    ['trả về rỗng', async () => Response.json({ choices: [] }), 502, 'provider']
  ])('%s: báo lỗi rõ, không lộ chi tiết', async (_name, impl, status, code) => {
    provider.mockImplementation(impl)
    const res = await call()
    const text = await res.clone().text()
    expect(text).not.toMatch(/test-key|org-secret|boom|ECONN/)
    expect(JSON.stringify(console.error.mock.calls)).not.toMatch(/test-key|org-secret/)
    await refused(res, status, code)
  })
})
