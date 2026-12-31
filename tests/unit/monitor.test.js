import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { describe as describeError } from '../../src/lib/monitor.js'
import { device } from './helpers/accounts.js'

let server
let who
beforeEach(async () => {
  server = await device.server()
  who = device(server)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
const SECRET = 'Tôi từng làm ở công ty X, số 0901234567'
const rows = () => server.sqlite.prepare('SELECT key, count FROM error_events ORDER BY key').all().map((r) => ({ ...r }))

it('trình duyệt chỉ mô tả tên lỗi, vị trí và trang, không gửi thông điệp', () => {
  const e = new TypeError(SECRET)
  e.stack = `TypeError: ${SECRET}\n    at x (https://app.example/assets/index-Ab_1.js:12:345)`
  expect(describeError(e, '#/history/abc123?x=1')).toEqual({ name: 'TypeError', place: 'index-Ab_1.js:12:345', page: 'history' })
  expect(describeError(undefined)).toEqual({ name: 'Error', place: '', page: 'home' })
})

describe('/api/errors', () => {
  it('đếm theo ngày; nội dung lạ không bao giờ được ghi lại', async () => {
    const good = { name: 'TypeError', place: 'index-a.js:1:2', page: 'practice' }
    expect((await who.raw('POST', '/api/errors', good)).status).toBe(204)
    await who.raw('POST', '/api/errors', good)
    await who.raw('POST', '/api/errors', { name: SECRET, place: SECRET, page: SECRET, message: SECRET })
    await who.raw('POST', '/api/errors', { 'csp-report': { 'effective-directive': 'script-src-elem', 'blocked-uri': `https://evil.example/x?${SECRET}`, 'document-uri': SECRET } }, { origin: null })
    expect(rows()).toEqual([{ key: 'csp script-src-elem evil.example', count: 1 }, { key: 'ui ? ? /?', count: 1 }, { key: 'ui TypeError index-a.js:1:2 /practice', count: 2 }])
    expect(JSON.stringify(console.error.mock.calls)).not.toContain('0901234567')
  })
  it('có giới hạn kích thước, số lượt và số loại lỗi mỗi ngày', async () => {
    expect((await who.raw('POST', '/api/errors', { name: 'x'.repeat(9000) })).status).toBe(400)
    server.sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200) INSERT INTO error_events SELECT '${new Date().toISOString().slice(0, 10)}', 'k' || i, 1 FROM n`)
    await who.raw('POST', '/api/errors', { name: 'NewError' })
    expect(rows()).toHaveLength(200)
    let last
    for (let i = 0; i < 25; i++) last = await who.raw('POST', '/api/errors', {})
    expect(last.status).toBe(429)
  })
})

describe('/api/health', () => {
  it('báo ổn, báo gần hết hạn mức, và 503 khi cơ sở dữ liệu hỏng', async () => {
    expect((await who.api('GET', '/api/health')).body).toEqual({ ok: true, database: 'on', nearLimit: false })
    const limited = device(server, { AI_LIMIT_PER_DAY: '1' })
    server.sqlite.exec(`INSERT INTO ai_rate_limits VALUES ('all:${Math.floor(Date.now() / 86_400_000)}', 1, 9e15)`)
    expect((await limited.api('GET', '/api/health')).body.nearLimit).toBe(true)
    server.sqlite.close()
    expect((await who.api('GET', '/api/health'))).toMatchObject({ status: 503, body: { ok: false } })
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^Kiểm tra D1 lỗi: ./))
    expect((await device({ ...server, DB: undefined }).api('GET', '/api/health')).body.database).toBe('off')
  })
})

it('file _headers đúng giới hạn của Cloudflare và không mở rộng quyền chạy mã', () => {
  const text = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
  for (const line of text.split('\n')) expect(line.length).toBeLessThan(2000)
  const csp = text.match(/^ {2}Content-Security-Policy[^:]*: (.*)/m)[1]
  expect(csp).toContain("script-src 'self';")
  expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*/)
})
