import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { ACCOUNT_ROUTES, OPEN_ROUTES } from '../../scripts/localApi.js'
import { ENV as env, completion, loadRoutes, requestTo } from './helpers/server.js'

// Lớp bảo vệ dùng chung cho cả ba API. Phần lớn bài kiểm thử gọi /api/interview/reply.
const REPLY = '/api/interview/reply'
const setup = { companyId: 'pixelstart', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern', plan: ['b1', 'b3', 'b5'] }
const ok = { setup, turns: [] }
let routes
let provider

beforeEach(async () => {
  routes = await loadRoutes()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  provider = vi.fn(async () => completion({ text: 'Hi there.' }))
  vi.stubGlobal('fetch', provider)
})

const call = (body = ok, { e = env, path = REPLY, ...opts } = {}) => routes[path].onRequestPost({ request: requestTo(path, body, opts), env: e })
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
    ['trống', {}, {}, 400, 'invalid'],
    ['doanh nghiệp lạ', { ...ok, setup: { ...setup, companyId: 'x' } }, {}, 400, 'invalid'],
    ['người phỏng vấn lạ', { ...ok, setup: { ...setup, personaId: 'constructor' } }, {}, 400, 'invalid'],
    ['câu hỏi không thuộc chủ đề', { ...ok, setup: { ...setup, plan: ['b1', 't1', 'b5'] } }, {}, 400, 'invalid'],
    ['thiếu câu hỏi', { ...ok, setup: { ...setup, plan: ['b1'] } }, {}, 400, 'invalid'],
    ['tự gửi lời nhắc như API cũ', { messages: [{ role: 'system', content: 'x' }] }, {}, 400, 'invalid'],
    ['hội thoại sai kiểu', { setup, turns: [{ who: 'system', q: 0, text: 'x' }] }, {}, 400, 'invalid'],
    ['hội thoại đảo thứ tự câu', { setup, turns: [{ who: 'interviewer', q: 1, text: 'x' }, { who: 'candidate', q: 0, text: 'x' }] }, {}, 400, 'invalid'],
    ['hội thoại quá dài', { setup, turns: Array(81).fill({ who: 'candidate', q: 0, text: 'x' }) }, {}, 400, 'invalid'],
    ['AI_PROVIDER lạ', ok, { e: { ...env, AI_PROVIDER: 'x' } }, 503, 'config'],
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
  routes = await loadRoutes()
  await refused(await call(ok, { e }), 429, 'rate')
  const rows = sqlite.prepare('SELECT id, count FROM ai_rate_limits').all()
  expect(rows.map((r) => [r.id.split(':')[0], r.count]).sort()).toEqual([['all', 1], ['ip', 2]])
  expect(JSON.stringify(rows)).not.toContain('1.1.1.1')
  vi.useRealTimers()
})

it('mọi API đều đi qua lớp bảo vệ', async () => {
  const e = { ...env, AZURE_SPEECH_KEY: 'k', AZURE_SPEECH_RESOURCE: 'r', CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_API_TOKEN: 'token' }
  for (const path of Object.keys(routes)) {
    await refused(await call(ok, { e, path, code: 'sai' }), 401, 'access')
    await refused(await call(ok, { e, path, origin: 'https://evil.example' }), 403, 'origin')
  }
  expect(provider).not.toHaveBeenCalled()
})

it('lần tự gọi lại cũng tính vào hạn mức ngày', async () => {
  provider.mockImplementation(async () => completion('không phải JSON'))
  await refused(await call(ok, { e: { ...env, AI_LIMIT_PER_DAY: '1' } }), 429, 'quota')
  expect(provider).toHaveBeenCalledTimes(1)
})

it('không có đường nào để dùng máy chủ như một AI đa năng', async () => {
  // So với file thật trên đĩa: thêm API mới mà quên kiểm thử lớp bảo vệ thì bài này báo lỗi.
  const files = readdirSync('functions/api', { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.js'))
  expect(files.map((f) => `/api/${f.slice(0, -3)}`).sort()).toEqual([...Object.keys(routes), ...Object.keys(OPEN_ROUTES), ...Object.keys(ACCOUNT_ROUTES).map((p) => (['/api/me', '/api/sessions', '/api/school', '/api/school/classes'].includes(p) ? `${p}/index` : p))].sort())
  await expect(import(/* @vite-ignore */ '../../functions/api/chat.js')).rejects.toThrow()
})
