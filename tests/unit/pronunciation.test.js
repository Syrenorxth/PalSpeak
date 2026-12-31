import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readAssessment } from '../../functions/_lib/pronunciation.js'
import { speechFeatures } from '../../functions/_lib/speech.js'
import { SHADOWING } from '../../src/data/speaking.js'
import { encodeWav } from '../../src/lib/recorder.js'
import { ORIGIN, loadRoutes } from './helpers/server.js'

const KEY = 'azure-secret-key'
const env = { AZURE_SPEECH_KEY: KEY, AZURE_SPEECH_RESOURCE: 'palspeak-tts', AI_ACCESS_CODE: 'mã' }
const wav = (seconds) => encodeWav(new Float32Array(Math.round(seconds * 16_000))).arrayBuffer()
const item = SHADOWING[0]
// Hai dạng trả lời mà tài liệu của Azure mô tả.
const flat = (accuracy, words) => ({ RecognitionStatus: 'Success', NBest: [{ AccuracyScore: accuracy, FluencyScore: 88, CompletenessScore: 100, PronScore: 90, Words: words.map(([Word, AccuracyScore, ErrorType = 'None']) => ({ Word, AccuracyScore, ErrorType })) }] })
const nested = ({ NBest: [{ Words, ...scores }], ...rest }) => ({ ...rest, NBest: [{ PronunciationAssessment: scores, Words: Words.map(({ Word, ...p }) => ({ Word, PronunciationAssessment: p })) }] })
const GOOD = flat(95, [['tell', 97], ['me', 93]])

let routes
let azure
beforeEach(async () => {
  routes = await loadRoutes()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  azure = vi.fn(async () => Response.json(GOOD))
  vi.stubGlobal('fetch', azure)
})
const assess = (body, { e = env, params = { itemId: item.id, line: 0 }, code = 'mã' } = {}) => routes['/api/speech/assess'].onRequestPost({
  env: e,
  request: new Request(`${ORIGIN}/api/speech/assess`, { method: 'POST', body, headers: { Origin: ORIGIN, 'X-Access-Code': encodeURIComponent(code), 'X-Params': encodeURIComponent(JSON.stringify(params)) } })
})

it('gửi đúng câu gốc của máy chủ, key chỉ nằm ở tiêu đề gửi cho Azure', async () => {
  const audio = await wav(2)
  const res = await assess(audio, { params: { itemId: item.id, line: 0, reference: 'câu trình duyệt tự đặt' } })
  expect(await res.json()).toEqual({ accuracy: 95, fluency: 88, completeness: 100, words: [{ word: 'tell', score: 97, error: null }, { word: 'me', score: 93, error: null }], simulated: false })
  const [url, init] = azure.mock.calls[0]
  expect(new URL(url).host).toBe('palspeak-tts.cognitiveservices.azure.com')
  expect(url).not.toContain(KEY)
  expect(init.headers['Ocp-Apim-Subscription-Key']).toBe(KEY)
  const options = JSON.parse(Buffer.from(init.headers['Pronunciation-Assessment'], 'base64').toString('utf8'))
  expect(options).toMatchObject({ ReferenceText: item.lines[0], GradingSystem: 'HundredMark', EnableMiscue: 'True' })
  expect(Buffer.from(init.body).equals(Buffer.from(audio))).toBe(true)
})

describe('đọc kết quả', () => {
  const bad = flat(41, [['tell', 97], ['project', 35, 'Mispronunciation'], ['me', undefined, 'Omission']])
  it('hai dạng dữ liệu cho cùng kết quả; từ bị bỏ sót tính 0', () => {
    expect(readAssessment(nested(bad))).toEqual(readAssessment(bad))
    expect(readAssessment(bad).words).toEqual([{ word: 'tell', score: 97, error: null }, { word: 'project', score: 35, error: 'Mispronunciation' }, { word: 'me', score: 0, error: 'Omission' }])
  })
  it('không nghe rõ thì mời nói lại; dữ liệu lạ không bao giờ thành điểm', () => {
    for (const s of ['NoMatch', 'InitialSilenceTimeout', 'BabbleTimeout']) expect(() => readAssessment({ RecognitionStatus: s })).toThrow('Không nghe rõ')
    for (const x of [null, {}, { RecognitionStatus: 'Success', NBest: [{}] }, flat(NaN, [['a', 1]])]) expect(() => readAssessment(x)).toThrow('không đọc được')
  })
})

it.each([
  ['chưa cấu hình', { e: { AI_ACCESS_CODE: 'mã' } }, 1, 503],
  ['tên tài nguyên lạ', { e: { ...env, AZURE_SPEECH_RESOURCE: 'evil.example/' } }, 1, 503],
  ['không có mã truy cập', { code: '' }, 1, 401],
  ['câu không tồn tại', { params: { itemId: item.id, line: 99 } }, 1, 400],
  ['bài không tồn tại', { params: { itemId: '__proto__', line: 0 } }, 1, 400],
  ['quá dài', {}, 29, 413]
])('từ chối trước khi gọi Azure: %s', async (_n, opts, seconds, status) => {
  expect((await assess(await wav(seconds), opts)).status).toBe(status)
  expect(azure).not.toHaveBeenCalled()
})

it.each([[401, 502], [429, 429], [500, 502]])('Azure lỗi %i: báo dễ hiểu, không lộ key', async (from, status) => {
  azure.mockResolvedValue(new Response(`bad ${KEY}`, { status: from }))
  const res = await assess(await wav(1))
  expect(res.status).toBe(status)
  expect(await res.text() + JSON.stringify(console.error.mock.calls)).not.toContain(KEY)
})

it('trần số giây mỗi ngày chặn chi phí; mô phỏng được đánh dấu và không gọi mạng', async () => {
  const e = { ...env, PRONUNCIATION_SECONDS_PER_DAY: '5' }
  expect((await assess(await wav(4), { e })).status).toBe(200)
  expect((await assess(await wav(4), { e })).status).toBe(429)
  expect(azure).toHaveBeenCalledTimes(1)
  const fake = await (await assess(await wav(1), { e: { PRONUNCIATION_PROVIDER: 'simulated', AI_ACCESS_CODE: 'mã' } })).json()
  expect(fake.simulated).toBe(true)
  expect(azure).toHaveBeenCalledTimes(1)
})

it('giao diện chỉ hiện khi đã cấu hình', () => {
  expect(speechFeatures({}).assess).toBe(false)
  expect(speechFeatures({ AZURE_SPEECH_KEY: 'x' }).assess).toBe(false)
  expect(speechFeatures(env).assess).toBe(true)
  expect(speechFeatures({ PRONUNCIATION_ENABLED: 'true' })).toEqual({ stt: false, tts: false, assess: true })
})
