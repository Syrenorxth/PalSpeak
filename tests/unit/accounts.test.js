// Tài khoản, phiên đăng nhập và buổi luyện trên máy chủ, chạy trên SQLite thật với đúng file migrations.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openLocalDb } from '../../scripts/localDb.js'
import { createMockSession, mockEvaluate, mockReply, mockStart } from '../../src/lib/mockEngine.js'
import { recordOf } from '../../src/lib/aiEngine.js'
import { pointsForResult } from '../../src/lib/progress.js'
import { ACCOUNT_ROUTES } from '../../scripts/localApi.js'
import { ANSWERS, ORIGIN, device, signUp } from './accounts.js'

let server
beforeEach(async () => { server = await device.server() })

const SETUP = { companyId: 'pixelstart', careerId: 'it', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern' }

// Làm hết một buổi demo như trên trình duyệt, trả về phần gửi lên máy chủ và kết quả trình duyệt tự tính.
function practise(ctx = SETUP, say = ANSWERS) {
  const s = createMockSession(ctx)
  mockStart(s)
  while (!mockReply(s, say, false).done) { /* trả lời đến hết */ }
  const record = recordOf({ ...s, turns: [...s.answers, [s.reverse]].flatMap((said, q) => said.map((a) => ({ who: 'candidate', q, ...a }))) })
  return { record, result: mockEvaluate(s) }
}
const save = (who, id, extra = {}, ctx) => {
  const { record, result } = practise(ctx)
  return who.api('POST', '/api/sessions', { id, at: new Date().toISOString(), timeChallenge: true, ...record, ...extra }).then((r) => ({ ...r, result }))
}

describe('đăng nhập bằng Google', () => {
  const google = (claims, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => {
    const body = btoa(JSON.stringify(claims)).replace(/=/g, '')
    return Response.json({ id_token: `x.${body}.y` }, { status })
  }))
  const begin = async (env) => {
    const who = device(server, env)
    const start = await who.raw('GET', '/api/auth/google?next=/history')
    const url = new URL(start.headers.get('Location'))
    return { who, url, state: url.searchParams.get('state'), nonce: url.searchParams.get('nonce') }
  }
  const env = { AUTH_PROVIDER: '', AI_LOCAL: '', GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'bí-mật' }
  const claims = (nonce, more = {}) => ({ iss: 'https://accounts.google.com', aud: 'client', exp: Date.now() / 1000 + 60, nonce, sub: '123', email: 'An@Example.com', email_verified: true, name: 'An', ...more })

  it('đúng luồng: chuyển sang Google, đổi mã, mở phiên bằng cookie an toàn', async () => {
    const { who, url, state, nonce } = await begin(env)
    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback`)
    expect(url.href).not.toContain('bí-mật')
    google(claims(nonce))
    const res = await who.raw('GET', `/api/auth/callback?state=${state}&code=abc`)
    expect(res.headers.get('Location')).toBe('/#/history')
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('__Host-ps_session='))
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(cookie).toContain(flag)
    expect((await who.api('GET', '/api/me')).body.user).toMatchObject({ email: 'an@example.com', name: 'An', role: 'student' })
    // Cơ sở dữ liệu chỉ có mã băm của phiên.
    const stored = server.sqlite.prepare('SELECT token_hash FROM auth_sessions').get().token_hash
    expect(cookie).not.toContain(stored)
  })

  it.each([
    ['sai state', {}, 'khác', 'state'],
    ['sai nơi nhận', { aud: 'app khác' }, null, 'google'],
    ['sai nơi cấp', { iss: 'https://evil.example' }, null, 'google'],
    ['hết hạn', { exp: 1 }, null, 'google'],
    ['sai nonce', { nonce: 'khác' }, null, 'google'],
    ['email chưa xác minh', { email_verified: false }, null, 'email']
  ])('từ chối khi %s', async (_, more, badState, code) => {
    const { who, state, nonce } = await begin(env)
    google(claims(nonce, more))
    const res = await who.raw('GET', `/api/auth/callback?state=${badState || state}&code=abc`)
    expect(res.headers.get('Location')).toBe(`/#/login?error=${code}`)
    expect((await who.api('GET', '/api/me')).status).toBe(401)
  })

  it('không chuyển người dùng sang trang ngoài', async () => {
    const who = device(server)
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
      const start = await who.raw('GET', `/api/auth/google?next=${encodeURIComponent(bad)}`)
      expect((await who.raw('GET', start.headers.get('Location'))).headers.get('Location')).toBe('/#/')
    }
  })

  it('đăng nhập mô phỏng không bao giờ chạy trên máy chủ thật', async () => {
    const who = device(server, { AI_LOCAL: '' })
    expect((await who.api('GET', '/api/me')).body.code).toBe('config')
    expect((await who.raw('GET', '/api/auth/google')).status).toBe(503)
  })
})

describe('phiên đăng nhập', () => {
  it('đăng xuất đóng phiên trên máy chủ; đăng xuất mọi thiết bị đóng cả phiên khác', async () => {
    const phone = await signUp(server, 'an')
    const laptop = await signUp(server, 'an')
    const stolen = laptop.copy()
    await laptop.api('POST', '/api/auth/logout', {})
    expect((await stolen.api('GET', '/api/me')).status).toBe(401)
    expect((await phone.api('GET', '/api/me')).status).toBe(200)
    const tablet = await signUp(server, 'an')
    await tablet.api('POST', '/api/auth/logout', { all: true })
    expect((await phone.api('GET', '/api/me')).status).toBe(401)
  })

  it('phiên hết hạn thì phải đăng nhập lại', async () => {
    const who = await signUp(server, 'an')
    server.sqlite.exec('UPDATE auth_sessions SET expires_at = 1')
    expect((await who.api('GET', '/api/me')).status).toBe(401)
  })

  it('chặn yêu cầu thay đổi dữ liệu từ trang khác (CSRF)', async () => {
    const who = await signUp(server, 'an')
    for (const [path, route] of Object.entries(ACCOUNT_ROUTES)) {
      for (const method of ['Post', 'Patch', 'Delete'].filter((m) => route[`onRequest${m}`])) {
        for (const origin of ['https://evil.example', null]) {
          const res = await who.api(method.toUpperCase(), path.replace(/\[\w+\]/, 'abcdefgh'), {}, { origin })
          expect(res.body.code, `${method} ${path}`).toBe('origin')
        }
      }
    }
    expect((await who.api('GET', '/api/me')).status).toBe(200)
  })

  it('mọi API tài khoản đều từ chối người chưa đăng nhập', async () => {
    const guest = device(server)
    for (const [path, route] of Object.entries(ACCOUNT_ROUTES).filter(([p]) => !p.startsWith('/api/auth/'))) {
      for (const method of ['Get', 'Post', 'Patch', 'Delete'].filter((m) => route[`onRequest${m}`])) {
        expect((await guest.api(method.toUpperCase(), path.replace(/\[\w+\]/, 'abcdefgh'), {})).status, `${method} ${path}`).toBe(401)
      }
    }
  })
})

describe('buổi luyện', () => {
  it('hai thiết bị thấy cùng một lịch sử, điểm giống hệt trình duyệt tự tính', async () => {
    const phone = await signUp(server, 'an')
    const { status, result } = await save(phone, 'session-0001')
    expect(status).toBe(200)
    const laptop = await signUp(server, 'an')
    const { progress } = (await laptop.api('GET', '/api/me')).body
    expect(progress.history).toHaveLength(1)
    expect(progress.history[0]).toMatchObject({ id: 'session-0001', companyId: 'pixelstart', topicId: 1, mode: 'demo', avg: result.overall.avg, earned: pointsForResult(result, true) })
    expect(progress.points).toBe(progress.history[0].earned)
    expect(progress.done).toEqual({ 'pixelstart:1': result.overall.avg })
    expect(Object.keys(progress.badges)).toContain('first')
    const { entry } = (await laptop.api('GET', '/api/sessions/session-0001')).body
    expect(entry.result).toEqual(JSON.parse(JSON.stringify(result)))
  })

  it('bỏ qua điểm do trình duyệt tự khai và không cộng hai lần khi gửi lại', async () => {
    const who = await signUp(server, 'an')
    await save(who, 'session-0001', { avg: 10, earned: 9999, result: { overall: { avg: 10 } }, user_id: 'x' })
    const { body } = await save(who, 'session-0001')
    expect(body.progress.history).toHaveLength(1)
    expect(body.progress.points).toBeLessThan(40)
  })

  it('không lưu buổi của bài chưa mở khóa, mở tuần tự thì được', async () => {
    const who = await signUp(server, 'an')
    expect((await save(who, 'session-0002', {}, { ...SETUP, topicId: 2 })).body.code).toBe('locked')
    await save(who, 'session-0001')
    expect((await save(who, 'session-0002', {}, { ...SETUP, topicId: 2 })).status).toBe(200)
  })

  it('kết quả AI chỉ được lưu khi đúng là do máy chủ chấm cho chính người đó', async () => {
    const who = await signUp(server, 'an')
    const other = await signUp(server, 'binh')
    const { record } = practise()
    const turns = record.turns.flatMap((t, i, all) => (all[i - 1]?.q === t.q ? [t] : [{ who: 'interviewer', q: t.q, kind: 'question', text: 'Question?' }, t]))
    const evaluation = (await who.api('POST', '/api/interview/evaluate', { setup: record.setup, turns })).body
    expect(evaluation.simulated).toBe(true)
    const body = { timeChallenge: false, setup: record.setup, turns, evaluation }
    expect((await other.api('POST', '/api/sessions', { id: 'session-0009', ...body })).body.code).toBe('receipt')
    const forged = { ...evaluation, results: evaluation.results.map((a) => ({ ...a, relevance: 10, clarity: 10, structure: 10 })) }
    expect((await who.api('POST', '/api/sessions', { id: 'session-0009', ...body, evaluation: forged })).body.code).toBe('receipt')
    const saved = await who.api('POST', '/api/sessions', { id: 'session-0009', ...body })
    expect(saved.status).toBe(200)
    expect(saved.body.progress.history[0].mode).toBe('simulated')
  })

  it('luyện nói: máy chủ tự đo lại, không cộng điểm phỏng vấn', async () => {
    const who = await signUp(server, 'an')
    const turns = [{ who: 'me', text: 'I go to school yesterday and I like it very much.', spoken: true, seconds: 6 }]
    const { topicOfDay } = await import('../../src/data/speaking.js')
    const itemId = topicOfDay('a2').id
    const first = await who.api('POST', '/api/sessions', { id: 'speaking-001', kind: 'speaking', activity: 'topic', itemId, level: 'a2', turns })
    expect(first.status).toBe(200)
    expect(first.body.progress).toMatchObject({ points: 0, history: [], speaking: [{ activity: 'topic', itemId }] })
    const request = { activity: 'topic', itemId, level: 'a2', turns: turns.map(({ who: w, text }) => ({ who: w, text })) }
    const evaluation = (await who.api('POST', '/api/speaking/evaluate', request)).body
    const ai = await who.api('POST', '/api/sessions', { id: 'speaking-002', kind: 'speaking', activity: 'topic', itemId, level: 'a2', turns, evaluation })
    expect(ai.body.progress.speaking[0].result.scoring.engine).toBe('simulated')
    const fake = await who.api('POST', '/api/sessions', { id: 'speaking-003', kind: 'speaking', activity: 'topic', itemId, level: 'a2', turns, evaluation: { ...evaluation, sample: 'x' } })
    expect(fake.body.code).toBe('receipt')
  })

  it('từ chối dữ liệu sai và người chưa đồng ý điều khoản', async () => {
    const who = await signUp(server, 'an')
    for (const bad of [{ id: "x' OR 1=1--" }, { id: 'session-0001', setup: null }, { id: 'session-0001', turns: [] }]) {
      expect((await save(who, bad.id, bad)).status).toBe(400)
    }
    const fresh = await signUp(server, 'moi', { terms: false })
    expect((await save(fresh, 'session-0001')).body.code).toBe('terms')
    expect((await fresh.api('PATCH', '/api/me', { onboarded: true })).body.code).toBe('terms')
  })
})

describe('nhập lịch sử cũ', () => {
  const old = () => {
    const { result } = practise()
    return { id: 'old-session-1', at: '2026-11-01T03:00:00.000Z', imported: true, entry: { companyId: 'pixelstart', topicId: 1, personaId: 'hr', position: 'Intern', language: 'en', timeChallenge: false, mode: 'demo', avg: 10, earned: 9999, result } }
  }
  it('giữ ngày cũ, tính lại điểm, đánh dấu đã nhập và chỉ nhập một lần', async () => {
    const who = await signUp(server, 'an')
    const { body } = await who.api('POST', '/api/sessions', old())
    expect(body.progress.history[0]).toMatchObject({ imported: true, at: '2026-11-01T03:00:00.000Z' })
    expect(body.progress.points).toBeLessThan(40)
    expect((await who.api('POST', '/api/me/progress', { importDone: true })).status).toBe(200)
    expect((await who.api('POST', '/api/sessions', { ...old(), id: 'old-session-2' })).body.code).toBe('imported')
  })
})

describe('mỗi người chỉ thấy dữ liệu của mình', () => {
  it('không đọc, sửa hay xóa được buổi của người khác', async () => {
    const an = await signUp(server, 'an')
    const binh = await signUp(server, 'binh')
    await save(an, 'session-0001')
    expect((await binh.api('GET', '/api/sessions/session-0001')).status).toBe(404)
    expect((await binh.api('PATCH', '/api/sessions/session-0001', { survey: { helpful: 1 } })).status).toBe(404)
    await save(binh, 'session-0001') // trùng mã buổi vẫn là buổi riêng
    await binh.api('DELETE', '/api/sessions', {})
    await binh.api('PATCH', '/api/me', { name: 'Bình', id: 'an', email: 'an@simulated.local', role: 'school' })
    await binh.api('DELETE', '/api/me', {})
    const mine = (await an.api('GET', '/api/me')).body
    expect(mine.progress.history).toHaveLength(1)
    expect(mine.progress.history[0].survey).toBeUndefined()
    expect(mine.user.name).toContain('an')
  })

  it('không tự đổi được email, vai trò', async () => {
    const who = await signUp(server, 'an')
    const { user } = (await who.api('PATCH', '/api/me', { name: ' Nguyễn An ', role: 'school', email: 'x@y.z', school: 'FPT', prefs: { language: 'vi' }, career: 'hack' })).body
    expect(user).toMatchObject({ name: 'Nguyễn An', role: 'student', email: 'an@simulated.local', school: 'FPT', prefs: { language: 'vi' } })
    expect(user.career).toBeUndefined()
  })
})

describe('tải về và xóa dữ liệu', () => {
  // Mọi bảng có user_id đều phải nằm trong bản tải về và bị xóa theo tài khoản; thêm bảng mới mà quên thì bài này hỏng.
  const personal = () => server.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
    .filter((t) => server.sqlite.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === 'user_id'))

  it('bản tải về gồm mọi loại dữ liệu; xóa tài khoản không để lại dòng nào', async () => {
    const who = await signUp(server, 'an')
    const keep = await signUp(server, 'binh')
    await save(who, 'session-0001')
    await save(keep, 'session-0001')
    await who.api('PATCH', '/api/sessions/session-0001', { survey: { helpful: 5, realism: 4 } })
    const { record } = practise()
    const turns = record.turns.flatMap((t, i, all) => (all[i - 1]?.q === t.q ? [t] : [{ who: 'interviewer', q: t.q, text: '?' }, t]))
    await who.api('POST', '/api/interview/evaluate', { setup: record.setup, turns })
    server.sqlite.exec("INSERT INTO schools VALUES ('s', 'FPT', 1); INSERT INTO classes VALUES ('c', 's', 'K18', 30, 'CODE', 9e15, 1)")
    server.sqlite.prepare("INSERT INTO class_members (user_id, class_id, joined_at) SELECT id, 'c', 1 FROM users WHERE email = ?").run('an@simulated.local')

    const { body } = await who.api('GET', '/api/me/export')
    expect(body.sessions[0].detail.result.answers[0].answer).toContain('backend')
    expect(body.sessions[0].survey).toMatchObject({ helpful: 5, realism: 4 })
    expect(body.membership).toHaveLength(1)
    const covers = { practice_sessions: 'sessions', answers: 'sessions', consents: 'consents', ai_usage: 'usage', class_members: 'membership', auth_sessions: 'logins', ai_receipts: 'receipts' }
    expect(personal().sort()).toEqual(Object.keys(covers).sort())
    for (const [table, key] of Object.entries(covers)) expect(body[key].length, table).toBeGreaterThan(0)

    const { id } = body.user
    expect((await who.api('DELETE', '/api/me', {})).status).toBe(200)
    for (const table of personal()) expect(server.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(id).n, table).toBe(0)
    expect((await keep.api('GET', '/api/me')).body.progress.history).toHaveLength(1)
  })

  it('xóa tiến độ giữ lại tài khoản và nhật ký đồng ý', async () => {
    const who = await signUp(server, 'an')
    await save(who, 'session-0001')
    await who.api('POST', '/api/me/progress', { lesson: 1 })
    const { progress } = (await who.api('DELETE', '/api/sessions', {})).body
    expect(progress).toMatchObject({ points: 0, history: [], lessons: {}, badges: {} })
    expect(server.sqlite.prepare('SELECT COUNT(*) AS n FROM answers').get().n).toBe(0)
    expect(server.sqlite.prepare('SELECT COUNT(*) AS n FROM consents').get().n).toBe(1)
  })
})

describe('hạn mức AI của từng người', () => {
  const reply = { setup: practise().record.setup, turns: [] }
  it('hết lượt của mình thì dừng, người khác vẫn dùng được; không cần mã truy cập', async () => {
    const env = { AI_ACCESS_CODE: 'mã', AI_USER_LIMIT_PER_DAY: '1' }
    const an = await signUp(server, 'an', { env })
    const binh = await signUp(server, 'binh', { env })
    expect((await an.api('POST', '/api/interview/reply', reply)).status).toBe(200)
    expect((await an.api('POST', '/api/interview/reply', reply)).body.code).toBe('quota')
    expect((await binh.api('POST', '/api/interview/reply', reply)).status).toBe(200)
    expect((await device(server, env).api('POST', '/api/interview/reply', reply)).body.code).toBe('access')
  })

  it('trên máy chủ thật đã bật tài khoản, khách không có mã phải đăng nhập', async () => {
    const guest = device(server, { AI_LOCAL: '', AUTH_PROVIDER: '', GOOGLE_CLIENT_ID: 'c', GOOGLE_CLIENT_SECRET: 's' })
    expect((await guest.api('POST', '/api/interview/reply', reply)).body.code).toBe('login')
  })

  it('cơ sở dữ liệu hỏng thì báo 503 để trình duyệt giữ lại và gửi sau', async () => {
    const who = await signUp(server, 'an')
    server.sqlite.close()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await who.api('GET', '/api/me')
    expect(res).toMatchObject({ status: 503, body: { code: 'db' } })
  })
})

it('chạy migrations lần hai trên cùng cơ sở dữ liệu không làm mất dữ liệu', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'palspeak-'))
  const file = join(dir, 'db.sqlite')
  const first = openLocalDb(file)
  first.sqlite.exec("INSERT INTO users (id, google_sub, email, name, created_at) VALUES ('u', 's', 'e', 'n', 1)")
  first.sqlite.close()
  const second = openLocalDb(file)
  expect(second.sqlite.prepare('SELECT COUNT(*) AS n FROM users').get().n).toBe(1)
  second.sqlite.close()
  rmSync(dir, { recursive: true })
})
