import { describe, expect, it } from 'vitest'
import { currentUser, deleteUser, listUsers, login, loginDemo, logout, register, updateUser } from '../../src/services/auth.js'
import { addClass, loadClasses, pilotMetrics, sampleCohort } from '../../src/services/schoolData.js'
import { loadProgress } from '../../src/lib/progress.js'
import { daysUntil, givenName, toCsv } from '../../src/lib/format.js'

const account = { name: 'An', email: 'An@Example.com', password: 'secret1', role: 'student' }

describe('tài khoản mô phỏng trên trình duyệt', () => {
  it('đăng ký, đăng xuất, đăng nhập lại', async () => {
    const user = await register(account)
    expect(user).toMatchObject({ email: 'an@example.com', onboarded: false })
    expect(user).not.toHaveProperty('passwordHash')
    expect(localStorage.getItem('palspeak:users')).not.toContain('secret1')
    await logout()
    expect(currentUser()).toBeNull()
    await expect(login({ email: 'an@example.com', password: 'wrong' })).rejects.toThrow('không đúng')
    expect((await login({ email: 'an@example.com', password: 'secret1' })).id).toBe(user.id)
  })

  it('từ chối email trùng, email sai và mật khẩu ngắn', async () => {
    await register(account)
    await expect(register(account)).rejects.toThrow('đã được đăng ký')
    await expect(register({ ...account, email: 'abc' })).rejects.toThrow('định dạng')
    await expect(register({ ...account, email: 'b@example.com', password: '123' })).rejects.toThrow('6 ký tự')
  })

  it('cập nhật và xóa tài khoản kèm tiến độ', async () => {
    const user = await loginDemo('student')
    expect((await updateUser(user.id, { target: 'QA' })).target).toBe('QA')
    await deleteUser(user.id)
    expect(listUsers()).toEqual([])
    expect(loadProgress(user.id).history).toEqual([])
  })

  it('tài khoản demo có sẵn 4 buổi mẫu và mở NovaTech', async () => {
    const user = await loginDemo('student')
    const p = loadProgress(user.id)
    expect(p.history).toHaveLength(4)
    expect(p.history.every((h) => h.sample && h.result)).toBe(true)
    expect(p.points).toBeGreaterThanOrEqual(60)
    expect(p.points).toBeLessThan(150)
  })
})

describe('trang nhà trường', () => {
  it('dữ liệu mẫu cố định và lớp mới được lưu', () => {
    expect(sampleCohort().students).toHaveLength(184)
    addClass('Lớp thử', 30)
    expect(loadClasses()).toHaveLength(5)
    expect(loadClasses().at(-1)).toMatchObject({ name: 'Lớp thử', size: 30, code: expect.stringMatching(/^PS-/) })
  })

  it('chỉ số thử nghiệm không tính buổi mẫu', async () => {
    await loginDemo('student')
    expect(pilotMetrics()).toMatchObject({ students: 1, finished: 0, completion: null })
  })
})

it('định dạng CSV, tên gọi và đếm ngược', () => {
  expect(toCsv([['a "b"', null]])).toBe('\uFEFF"a ""b""",""')
  expect(givenName('Trần Hà Minh')).toBe('Minh')
  expect(daysUntil('')).toBeNull()
})
