import { test as base, expect } from '@playwright/test'

export { expect }

// Mỗi bài kiểm thử tự bắt lỗi JavaScript trên trang và chặn mọi địa chỉ bên ngoài,
// nhờ vậy cũng chứng minh chế độ demo chạy được khi không có mạng.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    // Bản preview áp dụng thật chính sách nội dung (public/_headers): vi phạm ở bất kỳ bài nào cũng là lỗi.
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()) })
    await page.route((url) => url.origin !== new URL(baseURL).origin, (route) => route.abort())
    await page.route('**/api/**', (route) => {
      if (route.request().url().endsWith('/api/errors')) return route.fulfill({ status: 204 })
      errors.push(`Gọi API ngoài dự kiến: ${route.request().url()}`)
      return route.abort()
    })
    await use(page)
    expect(errors).toEqual([])
  }
})

export async function loginDemo(page, role = 'sinh viên') {
  await page.goto('#/login')
  await page.getByRole('button', { name: `Tài khoản ${role} demo` }).click()
  await expect(page).toHaveURL(role === 'sinh viên' ? /#\/dashboard$/ : /#\/school$/)
}

export const title = (page) => page.locator('h1').first()

export const ANSWER = 'In my final year I was responsible for the backend of a shop project. My goal was a stable API. First I designed the database, then I built 12 endpoints. Finally, the result was a page load reduced by 40%.'

// Trả lời đến khi trang kết quả hiện ra.
export async function answerAll(page) {
  const result = page.locator('.result-hero')
  const box = page.locator('#answer:enabled')
  for (let i = 0; i < 20; i++) {
    await expect(box.or(result)).toBeVisible({ timeout: 10_000 })
    if (await result.isVisible()) return
    const said = page.locator('.msg.candidate')
    const before = await said.count()
    await box.fill(ANSWER)
    await page.getByRole('button', { name: 'Gửi câu trả lời' }).click()
    await expect(said.nth(before).or(result)).toBeVisible() // câu trả lời đã được ghi nhận
  }
  throw new Error('Buổi phỏng vấn không kết thúc sau 20 lượt.')
}
