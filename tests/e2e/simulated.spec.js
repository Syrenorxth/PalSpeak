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

test('trò chuyện tự do với AI mô phỏng', async ({ page }) => {
  await loginDemo(page)
  await page.goto('#/speaking')
  await page.getByRole('button', { name: 'Bắt đầu trò chuyện' }).click()
  for (let i = 1; i <= 2; i++) {
    await page.locator('#answer:enabled').fill('I am agree with you about this weekend.')
    await page.getByRole('button', { name: 'Gửi', exact: true }).click()
    await expect(page.locator('.msg.interviewer:not(.typing)')).toHaveCount(i + 1)
  }
  await page.getByRole('button', { name: 'Kết thúc và xem nhận xét' }).click()
  await expect(page.locator('.speaking-result')).toContainText('không phải của AI thật')
  await expect(page.locator('.issues li')).toHaveCount(2)
})

// Ghi âm thật trong trình duyệt từ micro giả của Chromium, gửi file WAV qua máy chủ. Chỉ phần nhận diện là mô phỏng.
test('trình duyệt không tự nhận diện được: hỏi đồng ý, ghi âm rồi gửi máy chủ', async ({ page }) => {
  await page.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition })
  await loginDemo(page)
  await page.goto('#/speaking')
  await page.getByRole('button', { name: 'Nói về chủ đề hôm nay' }).click()
  const mic = page.getByRole('button', { name: 'Bắt đầu nói' })
  await mic.click()
  await page.getByRole('button', { name: 'Không, tôi sẽ gõ' }).click()
  await expect(page.locator('#answer')).toBeEnabled() // từ chối không chặn việc luyện
  await mic.click()
  await page.getByRole('button', { name: 'Đồng ý ghi âm' }).click()
  await expect(page.locator('.live-transcript')).toBeVisible()
  await page.waitForTimeout(1500)
  const sent = page.waitForRequest('**/api/speech/transcribe')
  await page.getByRole('button', { name: 'Xong, xem nhận xét' }).click() // gửi thẳng khi đang ghi âm
  expect((await sent).postDataBuffer().subarray(0, 4).toString()).toBe('RIFF')
  await expect(page).toHaveURL(/#\/speaking\/\w+$/)
  await page.locator('summary').click()
  await expect(page.locator('.msg.candidate')).toContainText('simulated transcript')
  await page.goto('#/profile')
  await page.getByRole('button', { name: 'Rút lại đồng ý' }).click()
  expect(await page.evaluate(() => localStorage.getItem('palspeak:voice-consent'))).toBeNull()
})

test('chấm phát âm: hỏi đồng ý riêng, từ chối vẫn luyện tiếp, lỗi không chặn buổi luyện', async ({ page }) => {
  await loginDemo(page)
  await page.goto('#/speaking')
  await page.locator('.speak-card').nth(2).locator('.option').first().click()
  const box = page.getByRole('region', { name: 'Chấm phát âm' })
  await box.getByRole('button', { name: 'Ghi âm câu này' }).click()
  await page.getByRole('button', { name: 'Không chấm phát âm' }).click()
  await expect(page.locator('#answer')).toBeEnabled()
  await box.getByRole('button', { name: 'Ghi âm câu này' }).click()
  await page.getByRole('button', { name: 'Đồng ý ghi âm' }).click()
  await page.waitForTimeout(1200)
  await box.getByRole('button', { name: 'Đọc xong, chấm điểm' }).click()
  await expect(box).toContainText('Điểm mô phỏng')
  await expect(box.locator('.shadow-words span').first()).toBeVisible()

  await page.route('**/api/speech/assess', (route) => route.fulfill({ status: 429, json: { error: 'Hết lượt.', code: 'quota' } }))
  await box.getByRole('button', { name: 'Đọc lại câu này' }).click()
  await page.waitForTimeout(800)
  await box.getByRole('button', { name: 'Đọc xong, chấm điểm' }).click()
  await expect(box.getByRole('alert')).toContainText('Bạn vẫn luyện tiếp được')
  await page.locator('#answer').fill('Hello there')
  await page.getByRole('button', { name: 'So với câu gốc' }).click()
  await expect(page.locator('.shadow-check')).toBeVisible()
  // Không có bản ghi hay điểm phát âm nào được giữ lại trên trình duyệt.
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/accuracy|RIFF|audio\/wav/)
})
