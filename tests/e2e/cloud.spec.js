// Tài khoản trên máy chủ: đăng nhập mô phỏng, cơ sở dữ liệu SQLite, đúng các hàm trong functions/api.
import { test as base } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { ANSWER, answerAll, expect, title } from './helpers.js'

// Mỗi thiết bị là một ngữ cảnh trình duyệt riêng (cookie và localStorage riêng).
const test = base.extend({
  device: async ({ browser, baseURL }, use) => {
    const errors = []
    const open = []
    await use(async () => {
      const context = await browser.newContext({ baseURL, locale: 'vi-VN' })
      open.push(context)
      const page = await context.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      await context.route((url) => url.origin !== new URL(baseURL).origin, (route) => route.abort())
      return page
    })
    for (const c of open) await c.close()
    expect(errors).toEqual([])
  }
})

async function login(page, name) {
  await page.route('**/api/auth/google*', (route) => route.continue({ url: `${route.request().url()}&as=${name}` }))
  await page.goto('/#/login')
  await page.getByRole('link', { name: 'Đăng nhập bằng Google' }).click()
}
async function signUp(page, name) {
  await login(page, name)
  await expect(title(page)).toHaveText('Trước khi bắt đầu')
  const go = page.getByRole('button', { name: 'Đồng ý và tiếp tục' })
  await expect(go).toBeDisabled()
  await page.getByRole('checkbox').check()
  await go.click()
  await expect(page).toHaveURL(/#\/onboarding$/)
  await page.getByRole('button', { name: 'Bỏ qua' }).click()
  await expect(page).toHaveURL(/#\/dashboard$/)
}
async function practise(page) {
  await page.goto('/#/practice?company=pixelstart&topic=1')
  await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
  await answerAll(page)
}
const row = (page) => page.locator('tbody tr')

test('luyện trên máy này, xem lại đầy đủ trên máy khác, rồi xóa tài khoản', async ({ device }) => {
  const phone = await device()
  const name = `an${Date.now()}`
  await signUp(phone, name)
  await practise(phone)
  const score = await phone.locator('.result-hero').innerText()
  await phone.goto('/#/history')
  await expect(row(phone)).toHaveCount(1)

  const laptop = await device()
  await login(laptop, name)
  await expect(laptop).toHaveURL(/#\/dashboard$/)
  await laptop.goto('/#/history')
  await expect(row(laptop)).toHaveCount(1)
  await laptop.getByRole('link', { name: /Xem lại/ }).click()
  await expect(laptop.locator('.result-hero')).toBeVisible()
  expect(score).toContain(await laptop.locator('.result-hero strong').first().innerText())
  await expect(laptop.getByText(ANSWER.slice(0, 40)).first()).toBeAttached()
  await laptop.reload() // không còn bản trong bộ nhớ, phải tải lại từ máy chủ
  await expect(laptop.locator('.result-hero')).toBeVisible()

  await laptop.goto('/#/profile')
  const download = laptop.waitForEvent('download')
  await laptop.getByRole('button', { name: 'Tải dữ liệu của tôi (JSON)' }).click()
  const { readFileSync } = await import('node:fs')
  const data = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(data.sessions[0].detail.result.answers.length).toBeGreaterThan(0)
  await laptop.getByRole('button', { name: 'Xóa tài khoản' }).click()
  await laptop.getByRole('dialog').getByRole('button', { name: 'Xóa tài khoản' }).click()
  await expect(laptop.getByText('Đã xóa tài khoản.')).toBeVisible()
  await phone.reload()
  await expect(phone).toHaveURL(/#\/login/)
})

test('đăng ký bằng email, đăng xuất, đăng nhập lại, đổi mật khẩu; không gửi mật khẩu đi', async ({ device }) => {
  const page = await device()
  const sent = []
  page.on('request', (r) => { if (r.url().includes('/api/auth/')) sent.push(r.postData() || '') })
  const email = `an${Date.now()}@example.com`
  const signIn = async (password) => {
    await page.getByLabel('Email').fill(email)
    await page.locator('input[type=password]').fill(password)
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  }
  await page.goto('/#/login')
  await expect(page.getByRole('link', { name: 'Đăng nhập bằng Google' })).toBeVisible()
  await expect(page.locator('input[type=password]')).toBeVisible()
  await signIn('chua-co-tai-khoan')
  await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu không đúng')
  await page.getByRole('link', { name: 'Đăng ký miễn phí' }).click()
  await expect(title(page)).toHaveText('Tạo tài khoản')
  await page.getByLabel('Họ và tên').fill('Nguyễn Văn An')
  await page.getByLabel('Email').fill(email)
  await page.locator('input[type=password]').fill('ngan')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(page.getByRole('alert')).toContainText('ít nhất 8 ký tự')
  await page.locator('input[type=password]').fill('mật khẩu số 1')
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(page).toHaveURL(/#\/onboarding$/)
  await page.getByRole('button', { name: 'Bỏ qua' }).click()
  await expect(page).toHaveURL(/#\/dashboard$/)
  await page.reload()
  await expect(title(page)).toContainText('An')

  await page.goto('/#/profile')
  await page.getByLabel('Mật khẩu mới').fill('mật khẩu số 2')
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click()
  await expect(page.getByText('Đã lưu mật khẩu.')).toBeVisible()
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).last().click()
  await page.goto('/#/login')
  await signIn('mật khẩu số 1')
  await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu không đúng')
  await signIn('mật khẩu số 2')
  await expect(page).toHaveURL(/#\/dashboard$/)
  expect(sent.length).toBeGreaterThan(3)
  expect(sent.join()).not.toContain('mật khẩu số')
})

test('tài khoản cũ chỉ có trên trình duyệt vẫn đăng nhập được', async ({ device }) => {
  const page = await device()
  await page.goto('/#/login')
  await page.evaluate(() => {
    let h = 0x811c9dc5
    for (const c of 'secret1') h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
    localStorage.setItem('palspeak:users', JSON.stringify([{ id: 'cu', email: 'cu@example.com', name: 'Người Cũ', role: 'student', onboarded: true, passwordHash: h.toString(16), createdAt: new Date().toISOString() }]))
  })
  await page.getByLabel('Email').fill('cu@example.com')
  await page.locator('input[type=password]').fill('secret1')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(title(page)).toContainText('Cũ')
})

test('trang đăng nhập và đăng ký vừa màn hình 320 px, không có lỗi trợ năng', async ({ device }) => {
  const page = await device()
  await page.setViewportSize({ width: 320, height: 800 })
  for (const path of ['login?error=google_config', 'register']) {
    await page.goto(`/#/${path}`)
    await expect(page.getByRole('link', { name: 'Đăng nhập bằng Google' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([])
  }
})

test('mất mạng khi lưu: giữ lại và gửi khi có mạng', async ({ device }) => {
  const page = await device()
  await signUp(page, `mang${Date.now()}`)
  await page.route('**/api/sessions', (route) => route.abort())
  await practise(page)
  await expect(page.getByText(/Chưa gửi được lên máy chủ/)).toBeVisible()
  await page.unroute('**/api/sessions')
  await page.reload()
  await page.goto('/#/history')
  await expect(row(page)).toHaveCount(1)
})

test('nhập lịch sử cũ của trình duyệt, đánh dấu riêng', async ({ device }) => {
  const page = await device()
  await page.goto('/')
  // Tài khoản tạo bằng email từ trước khi có đăng nhập Google.
  await page.getByRole('link', { name: /Đăng nhập/ }).first().click()
  await page.getByRole('button', { name: 'Tài khoản sinh viên demo' }).click()
  await expect(page).toHaveURL(/#\/dashboard$/)
  await practise(page)
  await page.evaluate(() => {
    const users = JSON.parse(localStorage.getItem('palspeak:users'))
    delete users[0].demo
    localStorage.setItem('palspeak:users', JSON.stringify(users))
    localStorage.removeItem('palspeak:session')
  })
  await page.reload()
  await signUp(page, `cu${Date.now()}`)
  await page.getByRole('button', { name: /^Nhập 1 buổi/ }).click()
  await expect(page.getByText('Đã nhập 1 buổi cũ')).toBeVisible()
  await page.goto('/#/history')
  await expect(row(page)).toHaveCount(1)
  await expect(row(page)).toContainText('Đã nhập')
})

test('tài khoản demo không gửi gì lên máy chủ; máy chủ lỗi vẫn vào được demo', async ({ device }) => {
  const page = await device()
  const sent = []
  await page.route('**/api/**', (route) => { sent.push(route.request().url()); return route.abort() })
  await page.goto('/#/dashboard')
  await expect(page.getByRole('alert')).toContainText('Không kết nối được với máy chủ')
  await page.getByRole('button', { name: 'Dùng tài khoản demo' }).click()
  await page.getByRole('button', { name: 'Tài khoản sinh viên demo' }).click()
  await expect(page).toHaveURL(/#\/dashboard$/)
  const before = sent.length
  await practise(page)
  await page.reload()
  await expect(page.locator('.result-hero').or(title(page)).first()).toBeVisible()
  expect(sent.length).toBe(before)
})

test('nhà trường tạo lớp, sinh viên đồng ý vào lớp rồi rời lớp', async ({ device }) => {
  const staff = await device()
  const id = Date.now()
  await login(staff, `truong${id}`)
  await staff.getByRole('checkbox').check()
  await staff.getByRole('button', { name: 'Đồng ý và tiếp tục' }).click()
  await expect(staff).toHaveURL(/#\/school$/)
  await expect(staff.getByText('Chưa có sinh viên nào vào lớp')).toBeVisible()
  await expect(staff.getByText('Dữ liệu mẫu')).toHaveCount(0)
  await staff.getByRole('link', { name: 'Tạo lớp và lấy mã mời' }).click()
  await staff.getByRole('button', { name: 'Tạo lớp mới' }).click()
  await staff.getByLabel('Tên lớp').fill('=Lớp K20')
  await staff.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  const code = (await staff.locator('.code-chip').innerText()).trim()

  const student = await device()
  await signUp(student, `sv${id}`)
  await student.goto('/#/profile')
  await student.getByLabel(/Mã lớp do nhà trường cấp/).fill(code.toLowerCase())
  await student.getByRole('button', { name: 'Kiểm tra mã' }).click()
  await expect(student.getByRole('dialog')).toContainText('Nhà trường không xem được')
  await student.getByRole('button', { name: 'Đồng ý và vào lớp' }).click()
  await expect(student.getByText('=Lớp K20')).toBeVisible()
  await practise(student)

  await staff.goto('/#/school/students')
  await staff.reload()
  await expect(row(staff)).toHaveCount(1)
  await expect(row(staff)).toContainText(`sv${id}`)
  await staff.goto('/#/school')
  await expect(staff.getByText('Điểm theo tiêu chí')).toBeVisible()
  await staff.goto('/#/school/pilot')
  await expect(staff.getByText('Cần ít nhất 5 sinh viên')).toBeVisible()

  await student.goto('/#/profile')
  await student.getByRole('button', { name: 'Rời lớp' }).click()
  await student.getByRole('dialog').getByRole('button', { name: 'Rời lớp' }).click()
  await expect(student.getByText('Bạn đã rời lớp.')).toBeVisible()
  await staff.goto('/#/school')
  await staff.reload()
  await expect(staff.getByText('Chưa có sinh viên nào vào lớp')).toBeVisible()
})
