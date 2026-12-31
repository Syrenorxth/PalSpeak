import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeWav } from '../../src/lib/recorder.js'
import { MAX_TTS_CHARS, SIMULATED_TRANSCRIPT, speechFeatures } from '../../functions/_lib/speech.js'
import { ORIGIN, loadRoutes, requestTo } from './helpers/server.js'

const TOKEN = 'cf-secret-token'
const env = { CLOUDFLARE_ACCOUNT_ID: 'acc123', CLOUDFLARE_API_TOKEN: TOKEN, AI_ACCESS_CODE: 'mã-lớp' }
const wav = (seconds, rate) => encodeWav(new Float32Array(Math.round(seconds * 16_000)), rate).arrayBuffer()
let routes
let cloudflare

beforeEach(async () => {
  routes = await loadRoutes()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  cloudflare = vi.fn(async () => Response.json({ result: { text: ' Hello there. ' }, success: true }))
  vi.stubGlobal('fetch', cloudflare)
})

const transcribe = (body, { e = env, language = 'en', code = 'mã-lớp', origin = ORIGIN } = {}) => routes['/api/speech/transcribe'].onRequestPost({
  env: e,
  request: new Request(`${ORIGIN}/api/speech/transcribe`, { method: 'POST', body, headers: { Origin: origin, 'X-Access-Code': encodeURIComponent(code), 'X-Params': encodeURIComponent(JSON.stringify({ language })) } })
})
const synthesize = (body, e = env) => routes['/api/speech/synthesize'].onRequestPost({ env: e, request: requestTo('/api/speech/synthesize', body) })

describe('nói thành chữ', () => {
  it('gửi đúng model và âm thanh, token chỉ nằm ở tiêu đề gửi cho Cloudflare', async () => {
    const audio = await wav(1)
    const res = await transcribe(audio)
    expect(await res.json()).toEqual({ text: 'Hello there.', simulated: false })
    const [url, init] = cloudflare.mock.calls[0]
    expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/openai/whisper-large-v3-turbo')
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`)
    const body = JSON.parse(init.body)
    expect(body.language).toBe('en')
    expect(Buffer.from(body.audio, 'base64').equals(Buffer.from(audio))).toBe(true)
  })

  it.each([
    ['chưa cấu hình', () => wav(1), { e: { AI_ACCESS_CODE: 'x' } }, 503],
    ['sai mã', () => wav(1), { code: 'x' }, 401],
    ['nguồn lạ', () => wav(1), { origin: 'https://evil.example' }, 403],
    ['không phải WAV', () => 'hello', {}, 400],
    ['sai tần số', () => wav(1, 44_100), {}, 400],
    ['quá ngắn', () => wav(0.1), {}, 400],
    ['quá dài', () => wav(93), {}, 413],
    ['quá lớn', () => new Uint8Array(3.2 * 1024 * 1024), {}, 413],
    ['model lạ', () => wav(1), { e: { ...env, CLOUDFLARE_STT_MODEL: '../../x' } }, 503],
    ['mã tài khoản lạ', () => wav(1), { e: { ...env, CLOUDFLARE_ACCOUNT_ID: 'a/b' } }, 503]
  ])('từ chối trước khi gọi dịch vụ: %s', async (_n, body, opts, status) => {
    expect((await transcribe(await body(), opts)).status).toBe(status)
    expect(cloudflare).not.toHaveBeenCalled()
  })

  it.each([[401, 502, 'config'], [429, 429, 'provider'], [500, 502, 'provider']])('Cloudflare lỗi %i, không lộ token', async (from, status, code) => {
    cloudflare.mockResolvedValue(new Response(`bad ${TOKEN}`, { status: from }))
    const res = await transcribe(await wav(1))
    const text = await res.text()
    expect(res.status).toBe(status)
    expect(JSON.parse(text).code).toBe(code)
    expect(text + JSON.stringify(console.error.mock.calls)).not.toContain(TOKEN)
  })

  it('dừng khi hết số giây trong ngày', async () => {
    const e = { ...env, SPEECH_STT_SECONDS_PER_DAY: '5' }
    expect((await transcribe(await wav(4), { e })).status).toBe(200)
    expect((await transcribe(await wav(4), { e })).status).toBe(429)
    expect(cloudflare).toHaveBeenCalledTimes(1)
  })

  it('chế độ mô phỏng không gọi mạng và được đánh dấu', async () => {
    const res = await transcribe(await wav(1), { e: { SPEECH_PROVIDER: 'simulated', AI_ACCESS_CODE: 'mã-lớp' } })
    expect(await res.json()).toEqual({ text: SIMULATED_TRANSCRIPT, simulated: true })
    expect(cloudflare).not.toHaveBeenCalled()
  })
})

describe('đọc thành tiếng', () => {
  it('trả về đúng âm thanh', async () => {
    cloudflare.mockResolvedValue(new Response(new Uint8Array([1, 200, 255]), { headers: { 'Content-Type': 'audio/mpeg' } }))
    const res = await synthesize({ text: 'Hello' })
    expect(res.headers.get('Content-Type')).toBe('audio/mpeg')
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 200, 255])
  })
  it('từ chối đoạn trống, quá dài, và dữ liệu không phải âm thanh', async () => {
    expect((await synthesize({ text: ' ' })).status).toBe(400)
    expect((await synthesize({ text: 'a'.repeat(MAX_TTS_CHARS + 1) })).status).toBe(400)
    expect(cloudflare).not.toHaveBeenCalled()
    expect((await synthesize({ text: 'Hi' })).status).toBe(502)
  })
  it('dừng khi hết số ký tự trong ngày', async () => {
    cloudflare.mockImplementation(async () => new Response('x', { headers: { 'Content-Type': 'audio/mpeg' } }))
    const e = { ...env, SPEECH_TTS_CHARS_PER_DAY: '10' }
    expect((await synthesize({ text: '12345678' }, e)).status).toBe(200)
    expect((await synthesize({ text: '12345678' }, e)).status).toBe(429)
  })
})

it('trình duyệt chỉ biết tính năng nào bật, không thấy giá trị cấu hình', () => {
  expect(speechFeatures({})).toEqual({ stt: false, tts: false, assess: false })
  expect(JSON.stringify(speechFeatures(env))).not.toMatch(/acc123|cf-secret/)
  expect(speechFeatures(env)).toMatchObject({ stt: true, tts: true })
})
