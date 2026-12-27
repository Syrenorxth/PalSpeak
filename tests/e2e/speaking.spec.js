import { test, expect, loginDemo, title } from './helpers.js'

const send = async (page, text, button = 'Gửi') => {
  await page.locator('#answer:enabled').fill(text)
  await page.getByRole('button', { name: button, exact: true }).click()
}
const open = async (page) => {
  await loginDemo(page)
  await page.goto('#/speaking')
  await expect(title(page)).toHaveText('Luyện nói tiếng Anh')
}

test('nói theo chủ đề bằng cách gõ: có lỗi ngữ pháp, lưu lại, không đụng tới điểm phỏng vấn', async ({ page }) => {
  await open(page)
  const points = await page.locator('.points-chip strong').innerText()
  await page.getByRole('button', { name: 'Nói về chủ đề hôm nay' }).click()
  await send(page, 'I am agree with my friends. He go to school with me every day.', 'Xong, xem nhận xét')
  await expect(page).toHaveURL(/#\/speaking\/\w+$/)
  await expect(page.locator('.issues li')).toHaveCount(2)
  await expect(page.locator('.speaking-result')).toContainText('Kết quả ước tính')
  await expect(page.locator('.speaking-result')).toContainText('không đánh giá được phát âm')
  await page.reload()
  await expect(page.locator('.issues li')).toHaveCount(2)
  await expect(page.locator('.points-chip strong')).toHaveText(points)
  await page.goto('#/history')
  await expect(page.locator('tbody tr')).toHaveCount(4)
  await page.getByRole('button', { name: 'Luyện nói', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
})

test('đóng vai đến hết kịch bản khi không có mạng', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /First day at the office/ }).click()
  for (let i = 1; i <= 4; i++) {
    await send(page, 'Nice to meet you, I just started today.')
    if (i < 4) await expect(page.locator('.msg.interviewer')).toHaveCount(i + 1)
  }
  await expect(page.locator('.speaking-result')).toContainText('nice to meet you')
})

test('nghe và nói lại: chỉ ra từ thiếu, nói lại được, có kết quả từng câu', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /Giới thiệu bản thân/ }).click()
  await send(page, 'Hello my name Minh', 'So với câu gốc')
  await expect(page.locator('.missed')).toHaveText(['is'])
  await page.getByRole('button', { name: 'Nói lại câu này' }).click()
  for (let i = 1; i <= 5; i++) {
    await expect(page.locator('.caption-label')).toHaveText(`Câu ${i}/5`)
    await send(page, await page.locator('.caption-text').innerText(), 'So với câu gốc')
    await expect(page.locator('.shadow-check h3')).toContainText('100%')
    await page.getByRole('button', { name: i < 5 ? 'Câu tiếp theo' : 'Xem kết quả' }).click()
  }
  await expect(page.locator('.shadow-list li')).toHaveCount(5)
})

test('trò chuyện tự do báo rõ là cần AI, thoát giữa chừng có hỏi lại', async ({ page }) => {
  await open(page)
  await expect(page.locator('.speak-card').last()).toContainText('cần chế độ AI')
  await page.getByRole('button', { name: 'Nói về chủ đề hôm nay' }).click()
  await page.locator('#answer').fill('hello')
  await page.getByRole('button', { name: 'Thoát' }).click()
  await page.getByRole('button', { name: 'Bỏ buổi này' }).click()
  await expect(title(page)).toHaveText('Luyện nói tiếng Anh')
  await expect(page.locator('.speak-card')).toHaveCount(4)
})

test('nói bằng micro: tự nghe tiếp sau khi im lặng và đo được tốc độ', async ({ page }) => {
  await page.addInitScript(() => {
    window.starts = 0
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { window.rec = this; window.starts++ }
      stop() { this.onend?.() }
      abort() { this.onend?.() }
      say(text) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }) }
    }
  })
  await page.clock.install()
  await open(page)
  await page.getByRole('button', { name: 'Nói về chủ đề hôm nay' }).click()
  await page.getByRole('button', { name: 'Bắt đầu nói' }).click()
  for (let i = 0; i < 4; i++) {
    await page.clock.runFor(2000)
    await page.evaluate(() => window.rec.say('one two three four five'))
  }
  await page.evaluate(() => { window.rec.onerror({ error: 'no-speech' }); window.rec.onend() })
  expect(await page.evaluate(() => window.starts)).toBe(2)
  await expect(page.locator('.mic-error')).toHaveCount(0)
  await page.evaluate(() => window.rec.say('and six'))
  await expect(page.locator('#answer')).toHaveValue(/five and six$/)
  await page.locator('#answer').fill(`${await page.locator('#answer').inputValue()} ${'typed '.repeat(200)}`) // gõ thêm không làm tốc độ nói tăng
  await page.getByRole('button', { name: 'Xong, xem nhận xét' }).click()
  await expect(page.locator('.stats')).toContainText(/từ\/phút/)
  const wpm = Number(await page.locator('.stat', { hasText: 'Tốc độ' }).locator('strong').innerText())
  expect(wpm).toBeLessThan(250)
})
