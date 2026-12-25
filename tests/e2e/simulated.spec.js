// Cả hệ thống chạy cùng nhau: trang web → máy chủ (functions/api) → AI mô phỏng. Không có gì bị chặn hay giả lập ở trình duyệt.
import { test as base, expect, loginDemo, answerAll } from './helpers.js'

const test = base.extend({
  page: async ({ page }, use) => {
    await page.route('**/api/**', (route) => route.continue())
    await use(page)
  }
})

for (const [lang, button] of [['en', 'English'], ['vi', 'Tiếng Việt']]) {
  test(`đi hết một buổi (${lang}) và luôn ghi rõ là điểm ước tính`, async ({ page }) => {
    await loginDemo(page)
    await expect(page.locator('.mode-chip')).toContainText('AI mô phỏng')
    await page.goto('#/practice?company=pixelstart&topic=1')
    await page.getByRole('button', { name: button, exact: true }).click()
    await expect(page.locator('.summary-card')).toContainText('điểm ước tính')
    await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
    await expect(page.locator('.room-top')).toContainText('AI mô phỏng')
    await expect(page.locator('.agenda li.current')).toHaveText(/Giới thiệu bản thân/)
    await answerAll(page)
    await expect(page.locator('.result-score')).toContainText('Điểm ước tính')
    await expect(page.locator('.estimate-note')).toContainText('không phải đánh giá của AI thật')
    await expect(page.locator('.answer')).toHaveCount(3)
    await expect(page.getByText('AI thật chấm')).toHaveCount(0)

    const saved = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('palspeak:progress:'))
      return JSON.parse(localStorage.getItem(key)).history[0]
    })
    expect(saved.mode).toBe('simulated')
    expect(saved.result.scoring).toEqual({ version: 2, engine: 'simulated' })
    await page.goto('#/history')
    await expect(page.locator('tbody tr').first()).toContainText('AI mô phỏng')
    await expect(page.locator('#main')).toContainText('chấm bằng cách khác nhau')
  })
}

test('phỏng vấn theo CV và JD qua máy chủ', async ({ page }) => {
  await loginDemo(page)
  await page.goto('#/cv-interview')
  await page.locator('#cv').fill('Nguyen Van A. Project: shop website built with React, 3 members, I did the frontend. Skills: React, SQL, English, Git.')
  await page.locator('#jd').fill('Công ty ABC tuyển Fresher Frontend Developer. Mô tả: làm việc với React, TypeScript, CSS, Git hằng ngày.')
  await page.getByRole('button', { name: 'Quét bằng AI' }).click()
  await expect(page.locator('.kicker').first()).toContainText('AI mô phỏng')
  await page.getByRole('button', { name: 'Bắt đầu phỏng vấn' }).click()
  await answerAll(page)
  await expect(page.locator('.answer')).toHaveCount(6)
  await expect(page.locator('.estimate-note')).toBeVisible()
})

test('không còn API nhận lời nhắc tùy ý', async ({ page, baseURL }) => {
  await page.goto('/')
  const status = (path, method = 'POST') => page.evaluate(([p, m]) => fetch(p, { method: m, body: m === 'POST' ? '{"messages":[{"role":"user","content":"hi"}]}' : undefined }).then((r) => r.status), [path, method])
  expect(await status('/api/chat')).toBe(404)
  expect(await status('/api/interview/reply')).toBe(400)
  expect(await status('/api/interview/reply', 'GET')).toBe(405)
  expect((await page.request.post(`${baseURL}api/interview/reply`, { data: {}, headers: { Origin: 'https://evil.example' } })).status()).toBe(403)
})
