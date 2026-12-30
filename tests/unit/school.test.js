// Lớp học và số liệu nhà trường: đúng lớp, đúng trường, không lộ nội dung.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { schoolSql } from '../../scripts/school.js'
import { toCsv } from '../../src/lib/format.js'
import { register } from '../../src/services/auth.js'
import { localReport } from '../../src/services/schoolData.js'
import { ANSWERS, device, signUp } from './helpers/accounts.js'

let server
beforeEach(async () => { server = await device.server() })

const PLAN = async () => {
  const { buildPlan } = await import('../../src/lib/mockEngine.js')
  return buildPlan(1, 'it')
}
async function practise(who, id, extra = {}) {
  const plan = await PLAN()
  const setup = { companyId: 'pixelstart', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern', plan: plan.map((q) => q.id) }
  const turns = plan.map((_, q) => ({ who: 'candidate', q, text: ANSWERS, timedOut: false, spoken: false }))
  const res = await who.api('POST', '/api/sessions', { id, at: new Date().toISOString(), setup, turns, ...extra })
  expect(res.status).toBe(200)
}
const school = (name) => signUp(server, `truong-${name}`)
const report = async (who) => (await who.api('GET', '/api/school')).body
const newClass = async (who, name = 'K18') => (await who.api('POST', '/api/school/classes', { name, size: 30 })).body.classes.at(-1)
const join = (who, code) => who.api('POST', '/api/school/membership', { code, agree: true })

describe('quyền nhà trường', () => {
  it('sinh viên và khách không vào được; bị thu hồi thì mất quyền ngay', async () => {
    const student = await signUp(server, 'an')
    const staff = await school('a')
    const c = await newClass(staff)
    for (const [method, path] of [['GET', '/api/school'], ['POST', '/api/school/classes'], ['PATCH', `/api/school/classes/${c.id}`], ['DELETE', `/api/school/classes/${c.id}`]]) {
      expect((await student.api(method, path, { name: 'x' })).body.code, path).toBe('role')
    }
    expect((await staff.api('GET', '/api/me')).body.user.role).toBe('school')
    server.sqlite.exec(schoolSql('remove', 'truong-a@simulated.local'))
    expect((await staff.api('GET', '/api/school')).status).toBe(403)
  })

  it('duyệt trường bằng câu SQL do scripts/school.js in ra, an toàn với dấu nháy', async () => {
    const who = await signUp(server, 'co-ha')
    expect((await who.api('GET', '/api/me')).body.user.role).toBe('student')
    server.sqlite.exec(schoolSql('add', "Trường O'Neil'); DROP TABLE users;--", 'Co-Ha@simulated.local'))
    server.sqlite.exec(schoolSql('add', "Trường O'Neil'); DROP TABLE users;--", 'nguoi2@simulated.local'))
    expect((await who.api('GET', '/api/me')).body.user).toMatchObject({ role: 'school', school: "Trường O'Neil'); DROP TABLE users;--" })
    expect(server.sqlite.prepare('SELECT COUNT(*) AS n FROM schools').get().n).toBe(1)
    expect(() => schoolSql('add', 'x', 'không phải email')).toThrow()
  })

  it('không ai tự đăng ký được thành nhà trường', async () => {
    vi.stubGlobal('setTimeout', (fn) => { fn() })
    expect((await register({ name: 'A', email: 'a@b.co', password: 'secret1', role: 'school' })).role).toBe('student')
    vi.unstubAllGlobals()
  })
})

describe('vào lớp', () => {
  it('xem lớp trước, chỉ vào khi đồng ý, và chỉ hiện ở đúng lớp', async () => {
    const staff = await school('a')
    const [c1, c2] = [await newClass(staff, 'K18'), await newClass(staff, 'K19')]
    const an = await signUp(server, 'an')
    const look = await an.api('POST', '/api/school/membership', { code: c1.code.toLowerCase() })
    expect(look.body).toEqual({ class: { name: 'K18', school: 'truong-a (thử nghiệm)' } })
    expect((await report(staff)).students).toHaveLength(0)
    expect((await join(an, c1.code)).body.user.class.name).toBe('K18')
    expect((await report(staff)).students).toMatchObject([{ classId: c1.id, sessions: 0, avg: null }])
    await join(an, c2.code) // đổi lớp
    expect((await report(staff)).students).toMatchObject([{ classId: c2.id }])
    const consents = (await an.api('GET', '/api/me/export')).body.consents.filter((c) => c.kind === 'school')
    expect(consents.map((c) => c.granted)).toEqual([1, 0, 1])
  })

  it('mã sai, hết hạn hoặc đã đổi thì không vào được', async () => {
    const staff = await school('a')
    const c = await newClass(staff)
    const an = await signUp(server, 'an')
    expect((await join(an, 'PS-SAIRỒI')).body.code).toBe('code')
    const renewed = (await staff.api('PATCH', `/api/school/classes/${c.id}`, { newCode: true })).body.classes[0]
    expect(renewed.code).not.toBe(c.code)
    expect((await join(an, c.code)).body.code).toBe('code')
    server.sqlite.exec('UPDATE classes SET code_expires_at = 1')
    expect((await join(an, renewed.code)).body.code).toBe('code')
  })

  it('không dò mã được: quá 10 lần mỗi phút thì bị chặn', async () => {
    const an = await signUp(server, 'an')
    const tries = []
    for (let i = 0; i < 12; i++) tries.push((await join(an, `PS-${i}`)).body.code)
    expect(tries.slice(-2)).toEqual(['rate', 'rate'])
  })

  it('rời lớp hoặc xóa tài khoản thì nhà trường không còn thấy gì', async () => {
    const staff = await school('a')
    const c = await newClass(staff)
    const [an, binh] = [await signUp(server, 'an'), await signUp(server, 'binh')]
    await join(an, c.code)
    await join(binh, c.code)
    await practise(an, 'session-0001')
    await an.api('DELETE', '/api/school/membership', {})
    await binh.api('DELETE', '/api/me', {})
    const r = await report(staff)
    expect(r.students).toEqual([])
    expect(r.weeks.every((w) => w.value === 0)).toBe(true)
    expect((await an.api('GET', '/api/me')).body.progress.history).toHaveLength(1)
  })
})

describe('số liệu', () => {
  it('trường mới thấy trạng thái trống, không có số bịa', async () => {
    const r = await report(await school('moi'))
    expect(r).toMatchObject({ classes: [], students: [], pilot: null, modes: [] })
    expect(r.weeks.map((w) => w.value)).toEqual(Array(8).fill(0))
  })

  it('chỉ tính buổi sau khi vào lớp, bỏ buổi nhập từ trình duyệt; không có nội dung hay email', async () => {
    const staff = await school('a')
    const c = await newClass(staff)
    const an = await signUp(server, 'an')
    await practise(an, 'before-0001', { at: new Date(Date.now() - 3 * 86_400_000).toISOString() })
    await join(an, c.code)
    server.sqlite.exec('UPDATE class_members SET joined_at = joined_at - 86400000') // vào lớp từ hôm qua
    await practise(an, 'after-00001')
    await practise(an, 'after-00002')
    server.sqlite.exec("UPDATE practice_sessions SET imported = 1 WHERE id = 'after-00002'")
    const r = await report(staff)
    // Buổi chấm bằng quy tắc demo chỉ được đếm, không có điểm.
    expect(r.students[0]).toMatchObject({ sessions: 1, scored: 0, avg: null, criteria: null, topics: 1, lastActive: 0 })
    expect(r.weeks.at(-1).value).toBe(1)
    expect(r.modes).toEqual(['demo'])
    const text = JSON.stringify(r)
    for (const secret of ['backend', 'an@simulated.local', 'after-0']) expect(text).not.toContain(secret)
  })

  it('điểm trung bình chỉ lấy từ buổi do AI thật chấm, không trộn với điểm ước tính', async () => {
    const staff = await school('a')
    const c = await newClass(staff)
    const an = await signUp(server, 'an')
    await join(an, c.code)
    await practise(an, 'demo-00001')
    await practise(an, 'real-00001')
    server.sqlite.exec("UPDATE practice_sessions SET mode = 'ai', avg = 8, relevance = 9, clarity = 8, structure = 7 WHERE id = 'real-00001'")
    const r = await report(staff)
    expect(r.students[0]).toMatchObject({ sessions: 2, scored: 1, avg: 8, criteria: { relevance: 9, clarity: 8, structure: 7 } })
    expect(r.modes.sort()).toEqual(['ai', 'demo'])
  })

  it('trường này không xem hay sửa được lớp của trường khác', async () => {
    const [a, b] = [await school('a'), await school('b')]
    const c = await newClass(a)
    const an = await signUp(server, 'an')
    await join(an, c.code)
    await practise(an, 'session-0001')
    const other = await report(b)
    expect(other).toMatchObject({ classes: [], students: [], modes: [] })
    expect(other.weeks.every((w) => w.value === 0)).toBe(true)
    expect((await b.api('PATCH', `/api/school/classes/${c.id}`, { name: 'hack' })).status).toBe(404)
    expect((await b.api('DELETE', `/api/school/classes/${c.id}`, {})).status).toBe(404)
    expect((await report(a)).classes[0].name).toBe('K18')
  })

  it('chỉ số chung và khảo sát bị ẩn khi có dưới 5 sinh viên', async () => {
    const staff = await school('a')
    const c = await newClass(staff)
    for (let i = 0; i < 5; i++) {
      expect((await report(staff)).pilot).toBeNull()
      const who = await signUp(server, `sv${i}`)
      await join(who, c.code)
      await practise(who, 'session-0001')
      await who.api('PATCH', '/api/sessions/session-0001', { survey: { helpful: i ? 5 : 1, realism: 4 } })
    }
    expect((await report(staff)).pilot).toMatchObject({ students: 5, finished: 5, surveys: 5, helpful: 80, realism: 100, completion: 100 })
  })

  it('xóa lớp: sinh viên rời lớp và có ghi lại trong nhật ký đồng ý', async () => {
    const staff = await school('a')
    const c = await newClass(staff)
    const an = await signUp(server, 'an')
    await join(an, c.code)
    expect((await staff.api('DELETE', `/api/school/classes/${c.id}`, {})).body).toMatchObject({ classes: [], students: [] })
    const { body } = await an.api('GET', '/api/me/export')
    expect(body.user.class).toBeNull()
    expect(body.consents.at(-1)).toMatchObject({ kind: 'school', granted: 0 })
  })

  it('dữ liệu mẫu chỉ có ở tài khoản nhà trường demo', () => {
    expect(localReport({ demo: true })).toMatchObject({ sample: true })
    expect(localReport({ demo: false })).toEqual({ students: [], weeks: [], classes: [] })
  })
})

it('chấm phát âm: đo số giây của từng sinh viên và dừng ở trần riêng', async () => {
  const { encodeWav } = await import('../../src/lib/recorder.js')
  const { SHADOWING } = await import('../../src/data/speaking.js')
  const an = await signUp(server, 'an', { env: { PRONUNCIATION_PROVIDER: 'simulated', PRONUNCIATION_USER_SECONDS_PER_DAY: '5' } })
  const send = () => an.audio('/api/speech/assess', { itemId: SHADOWING[0].id, line: 0 }, encodeWav(new Float32Array(16_000 * 3)))
  expect((await send()).status).toBe(200)
  expect((await send()).status).toBe(429)
  expect((await an.api('GET', '/api/me/export')).body.usage).toMatchObject([{ kind: 'assess', amount: 6 }])
})

it('CSV: tên giống công thức không chạy được trong Excel, số giữ nguyên', () => {
  const csv = toCsv([['=HYPERLINK("http://x")', '+1', '-2', '@SUM(A1)', '\t=1', ' =1', -5, 'Nguyễn An', '–']])
  expect(csv).toBe('\uFEFF"\'=HYPERLINK(""http://x"")","\'+1","\'-2","\'@SUM(A1)","\'\t=1","\' =1","-5","Nguyễn An","–"')
})
