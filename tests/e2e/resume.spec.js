import { test, expect, loginDemo, title, answerAll, ANSWER } from './helpers.js'

async function halfway(page) {
  await loginDemo(page)
  await page.goto('#/practice?company=pixelstart&topic=1')
  await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
  await page.locator('#answer:enabled').fill(ANSWER)
  await page.getByRole('button', { name: 'Gửi câu trả lời' }).click()
  await page.locator('#answer:enabled').fill('đang gõ dở')
}

test('tải lại trang rồi làm tiếp đến kết quả', async ({ page }) => {
  await halfway(page)
  const question = await page.locator('.caption-text').innerText()
  await page.reload()
  await page.goto('#/dashboard')
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await expect(page.locator('.caption-text')).toHaveText(question)
  await expect(page.locator('#answer')).toHaveValue('đang gõ dở')
  await expect(page.locator('.msg.candidate')).toHaveCount(1)
  await answerAll(page)
  await expect(page.locator('.answer')).toHaveCount(3)
  await page.goto('#/dashboard')
  await expect(page.locator('.stats')).toBeVisible()
  await expect(page.locator('.resume-banner')).toHaveCount(0)
})

test('lưu và thoát, rồi bỏ bản nháp', async ({ page }) => {
  await halfway(page)
  const end = page.getByRole('button', { name: 'Kết thúc' })
  await end.click()
  await page.getByRole('button', { name: 'Ở lại' }).click()
  await expect(page.locator('#answer')).toHaveValue('đang gõ dở')
  await end.click()
  await page.getByRole('button', { name: 'Lưu và thoát' }).click()
  await expect(title(page)).toHaveText('Thiết lập buổi phỏng vấn')
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await expect(page.locator('#answer')).toHaveValue('đang gõ dở')
  await end.click()
  await page.getByRole('button', { name: 'Lưu và thoát' }).click()
  await page.getByRole('button', { name: 'Bỏ buổi này' }).click()
  await page.reload()
  await expect(title(page)).toBeVisible()
  await expect(page.locator('.resume-banner')).toHaveCount(0)
})

test('đăng nhập xong về đúng doanh nghiệp và chủ đề đã chọn', async ({ page }) => {
  await page.goto('#/practice?company=pixelstart&topic=2')
  await expect(page).toHaveURL(/#\/login\?next=/)
  await page.getByRole('button', { name: 'Tài khoản sinh viên demo' }).click()
  await expect(page).toHaveURL(/#\/practice\?company=pixelstart&topic=2$/)
  await expect(title(page)).toHaveText('Thiết lập buổi phỏng vấn')
})

test('cảnh báo khi trình duyệt hết chỗ lưu', async ({ page }) => {
  await loginDemo(page)
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await page.goto('#/practice?company=pixelstart&topic=1')
  await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
  await expect(page.locator('.toast-warn').first()).toContainText('không lưu được')
  await expect(page.locator('#answer:enabled')).toBeVisible()
})

test('trang bị lỗi hiện thông báo thay vì màn hình trắng', async ({ page }) => {
  await loginDemo(page)
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('palspeak:progress:'))
    const p = JSON.parse(localStorage.getItem(key))
    p.history[0].result.answers = 'hỏng'
    localStorage.setItem(key, JSON.stringify(p))
    window.location.hash = `/history/${p.history[0].id}`
  })
  await page.reload()
  await expect(page.locator('.crash')).toContainText('Trang này gặp lỗi')
  await page.getByRole('link', { name: 'Về trang chủ' }).click()
  await expect(page.locator('.hero')).toBeVisible()
})

test('lời nói nhận diện muộn không lọt vào câu trả lời sau', async ({ page }) => {
  await page.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { window.rec = this }
      stop() { this.onend?.() }
      abort() { setTimeout(() => this.onend?.(), 50) }
      say(text) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }) }
    }
  })
  await loginDemo(page)
  await page.goto('#/practice?company=pixelstart&topic=1')
  await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
  await expect(page.locator('#answer:enabled')).toBeVisible()
  await page.getByRole('button', { name: 'Nói câu trả lời' }).click()
  await page.evaluate((t) => window.rec.say(t), ANSWER)
  await expect(page.locator('#answer')).toHaveValue(ANSWER)
  await page.getByRole('button', { name: 'Gửi câu trả lời' }).click()
  await page.evaluate(() => window.rec.say('lời đến muộn'))
  await expect(page.locator('#answer:enabled')).toHaveValue('')
})
