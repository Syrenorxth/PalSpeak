// Tầng nhà cung cấp: cùng một giao diện cho AI thật và AI mô phỏng, mọi kiểu hỏng đều có lỗi rõ ràng.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createProvider, askJson, OUTPUT_TOKENS } from '../../functions/_lib/provider.js'
import { ENV, completion } from './helpers/server.js'

const schema = { type: 'object', properties: {}, required: [], additionalProperties: false }
const request = { task: 'reply', system: 'S', user: 'U', schema, temperature: 0.7, timeoutMs: 1000 }
let http

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  http = vi.fn(async () => completion('{"a":1}'))
  vi.stubGlobal('fetch', http)
})
const bodyOf = (i = 0) => JSON.parse(http.mock.calls[i][1].body)

describe('AI thật', () => {
  it('dùng key, địa chỉ và model của máy chủ; yêu cầu JSON có cấu trúc', async () => {
    const provider = createProvider(ENV)
    expect(provider.simulated).toBe(false)
    expect(await provider.complete(request)).toBe('{"a":1}')
    const [url, init] = http.mock.lastCall
    expect(url).toBe('https://ai.example/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer test-key')
    expect(bodyOf()).toEqual({
      model: 'server-model', temperature: 0.7, max_tokens: OUTPUT_TOKENS,
      messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
      response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } }
    })
  })

  it('OpenAI: max_completion_tokens, không gửi temperature cho model suy luận', async () => {
    await createProvider({ AI_API_KEY: 'k', AI_REASONING_EFFORT: 'low', AI_OUTPUT_FORMAT: 'text' }).complete(request)
    expect(bodyOf()).toEqual({ model: 'gpt-6-luna', messages: expect.any(Array), max_completion_tokens: OUTPUT_TOKENS, reasoning_effort: 'low' })
  })

  it('Cloudflare: dùng token Cloudflare, bỏ qua cấu hình OpenAI còn trong .env', async () => {
    const env = { AI_PROVIDER: 'cloudflare', CLOUDFLARE_ACCOUNT_ID: 'acc1', CLOUDFLARE_API_TOKEN: 'cf-token', AI_BASE_URL: 'https://api.openai.com/v1', AI_API_KEY: 'openai-key', AI_MODEL: 'gpt-6-luna' }
    const provider = createProvider(env)
    expect(provider.simulated).toBe(false)
    await provider.complete(request)
    expect(http.mock.lastCall[0]).toBe('https://api.cloudflare.com/client/v4/accounts/acc1/ai/v1/chat/completions')
    expect(http.mock.lastCall[1].headers.Authorization).toBe('Bearer cf-token')
    expect(bodyOf()).toMatchObject({ model: '@cf/openai/gpt-oss-120b', max_tokens: OUTPUT_TOKENS, reasoning_effort: 'low' })
    for (const bad of [{ CLOUDFLARE_API_TOKEN: '' }, { CLOUDFLARE_ACCOUNT_ID: '' }, { CLOUDFLARE_ACCOUNT_ID: '../x' }]) expect(() => createProvider({ ...env, ...bad })).toThrow('CLOUDFLARE')
  })

  it.each([
    ['mất kết nối', async () => { throw new TypeError('ECONNREFUSED test-key') }, 502, 'provider'],
    ['quá lâu', async () => { throw new DOMException('x', 'TimeoutError') }, 504, 'timeout'],
    ['quá tải', async () => new Response('org-secret', { status: 429 }), 429, 'provider'],
    ['sai key', async () => new Response('test-key invalid', { status: 401 }), 502, 'config'],
    ['lỗi 500', async () => new Response('boom', { status: 500 }), 502, 'provider'],
    ['trả về HTML', async () => new Response('<html>'), 502, 'provider']
  ])('%s: báo lỗi rõ, không tự gọi lại, không lộ chi tiết', async (_name, impl, status, code) => {
    http.mockImplementation(impl)
    const error = await askJson(createProvider(ENV), () => ({ ...request }), (d) => d, 'x').catch((e) => e)
    expect(error).toMatchObject({ status, code })
    expect(error.message + JSON.stringify(console.error.mock.calls)).not.toMatch(/test-key|org-secret|boom|ECONN/)
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('AI treo thật sự bị ngắt sau thời gian chờ', async () => {
    http.mockImplementation((_u, { signal }) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason))))
    await expect(createProvider(ENV).complete({ ...request, timeoutMs: 30 })).rejects.toMatchObject({ status: 504, code: 'timeout' })
  })
})

describe('kiểm tra và gọi lại một lần', () => {
  const ask = (accept = (d) => d?.a ?? null) => askJson(createProvider(ENV), () => ({ ...request }), accept, 'AI sai định dạng.')

  it.each([['chữ thường', 'xin lỗi'], ['JSON cụt', '{"a":'], ['JSON thiếu trường', '{"b":1}'], ['rỗng', ''], ['null', 'null']])('%s: gọi lại rồi thành công', async (_n, bad) => {
    http.mockResolvedValueOnce(completion(bad))
    expect(await ask()).toBe(1)
    expect(http).toHaveBeenCalledTimes(2)
    expect(bodyOf(1).messages[1].content).toContain('sai định dạng')
  })

  it('sai hai lần thì dừng và báo lỗi', async () => {
    http.mockImplementation(async () => completion('không'))
    await expect(ask()).rejects.toMatchObject({ status: 502, code: 'invalid_ai', message: 'AI sai định dạng.' })
    expect(http).toHaveBeenCalledTimes(2)
  })

  it('nhà cung cấp không hỗ trợ json_schema thì gọi lại không kèm định dạng', async () => {
    http.mockResolvedValueOnce(new Response('bad schema', { status: 400 }))
    expect(await ask()).toBe(1)
    expect(bodyOf(0)).toHaveProperty('response_format')
    expect(bodyOf(1)).not.toHaveProperty('response_format')
  })

  it('đọc được JSON nằm trong khối mã', async () => {
    http.mockImplementation(async () => completion('```json\n{"a":5}\n```'))
    expect(await ask()).toBe(5)
  })

  it('không gọi lại khi đã hết thời gian chung', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    http.mockImplementation(async () => { vi.setSystemTime(Date.now() + 80_000); return completion('không') })
    await expect(ask()).rejects.toMatchObject({ code: 'invalid_ai' })
    expect(http).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})

describe('chọn nhà cung cấp', () => {
  it('AI mô phỏng không cần key và không gọi mạng', () => {
    expect(createProvider({ AI_PROVIDER: 'simulated' })).toMatchObject({ name: 'simulated', simulated: true })
    expect(http).not.toHaveBeenCalled()
  })

  it('thiếu key thì báo lỗi, không âm thầm chuyển sang mô phỏng', () => {
    expect(() => createProvider({})).toThrow('AI_API_KEY')
    expect(() => createProvider({ AI_PROVIDER: 'openai' })).toThrow('AI_API_KEY')
  })
})
