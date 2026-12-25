// Chế độ AI với nhà cung cấp giả lập: mọi kiểu hỏng của AI không được làm mất câu trả lời.
import { test, expect, loginDemo, title } from './helpers.js'

// Trả lời của máy chủ PalSpeak (functions/api). Phần máy chủ được kiểm tra riêng ở tests/unit và simulated.spec.js.
const ok = (json) => ({ json: { simulated: false, ...json } })
const say = (index, kind, text) => ok({ index, done: kind === 'closing', messages: [{ role: 'interviewer', kind, text, ask: kind !== 'closing' }] })
const Q1 = say(0, 'question', 'Q1?')
const Q2 = say(1, 'question', 'Q2?')
const REVERSE = say(3, 'reverse', 'Any questions?')
const BYE = say(3, 'closing', 'Bye')
const fail = (status, code, error = 'Dịch vụ AI đang gặp sự cố.') => ({ status, json: { error, code } })
const row = { n: 1, relevance: 7, clarity: 7, structure: 7, strengths: ['Tốt'], improvements: [], sentences: [], better: '', model_answer: '' }
const SCORE = ok({ results: [row], summary: 'Nhận xét từ AI' })

// replies: lần lượt cho từng lượt gọi; phần tử là hàm thì được chờ (để giả lập AI chậm).
async function mockAi(page, replies) {
  const calls = []
  await page.route('**/api/**', async (route) => {
    calls.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON(), headers: route.request().headers() })
    const next = replies.shift() ?? fail(500, 'provider')
    await route.fulfill(typeof next === 'function' ? await next() : next).catch(() => {}) // trang có thể đã hủy yêu cầu
  })
  return calls
}

async function start(page) {
  await loginDemo(page)
  await page.goto('#/practice?company=pixelstart&topic=1')
  await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
}

async function answer(page, text) {
  await page.locator('#answer:enabled').fill(text)
  await page.getByRole('button', { name: 'Gửi câu trả lời' }).click()
}
const box = (page) => page.locator('.error-box')
const historyRows = async (page) => {
  await page.goto('#/history')
  return page.locator('tbody tr')
}

test('chấm điểm sai định dạng: báo lỗi, thử lại được, không trắng trang', async ({ page }) => {
  await mockAi(page, [Q1, REVERSE, BYE,
    { body: 'xin lỗi' }, ok({ results: 'oops' }), ok({ results: [{ ...row, relevance: null }] }),
    ok({ results: [{ ...row, strengths: 'một ý', improvements: { a: 1 }, sentences: [{ text: 9 }] }], summary: {} })])
  await start(page)
  await answer(page, 'My first answer.')
  await answer(page, 'What is the team size?')
  for (let i = 0; i < 3; i++) {
    await expect(box(page)).toContainText('Chưa chấm được điểm')
    await box(page).getByRole('button', { name: 'Thử lại' }).click()
  }
  await expect(page.locator('.result-hero')).toBeVisible()
  await expect(page.locator('.pros')).toContainText('một ý')
  await expect(page.locator('.result-score')).toContainText('do AI chấm')
  await expect(page.locator('.estimate-note')).toHaveCount(0)
  await expect(await historyRows(page)).toHaveCount(5)
})

test('gửi câu trả lời lỗi rồi thử lại không nhân đôi', async ({ page }) => {
  const calls = await mockAi(page, [Q1, fail(502, 'provider'), Q2])
  await start(page)
  await answer(page, 'My first answer.')
  await expect(box(page)).toContainText('vẫn được giữ nguyên')
  await box(page).getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.locator('.caption-text')).toHaveText('Q2?')
  await expect(page.locator('.msg.candidate')).toHaveCount(1)
  expect(calls[2].body.turns.filter((t) => t.text === 'My first answer.')).toHaveLength(1)
})

test('chuyển sang demo giữa buổi giữ câu đã trả lời đến trang kết quả', async ({ page }) => {
  await mockAi(page, [Q1, Q2])
  await start(page)
  await answer(page, 'My first answer.')
  await answer(page, 'My second answer.')
  await box(page).getByRole('button', { name: 'Tiếp tục ở chế độ demo' }).click()
  const result = page.locator('.result-hero')
  const input = page.locator('#answer:enabled')
  for (let i = 0; i < 12; i++) {
    await expect(input.or(result)).toBeVisible()
    if (await result.isVisible()) break
    await answer(page, 'I built a shop app, for example, and the result was 20% faster.')
    await expect(input).toHaveCount(0)
  }
  await expect(page.locator('.answer')).toHaveCount(3)
  await expect(page.locator('.answer').first()).toContainText('My first answer.')
})

test('kết thúc khi đang chấm: kết quả đến muộn bị bỏ qua', async ({ page }) => {
  let release
  const slow = new Promise((r) => { release = r })
  await mockAi(page, [Q1, REVERSE, BYE, async () => { await slow; return SCORE }])
  await start(page)
  await answer(page, 'My first answer.')
  await answer(page, 'No.')
  await expect(page.locator('.stage-status')).toContainText('Đang chấm điểm')
  await page.getByRole('button', { name: 'Kết thúc' }).click()
  await page.getByRole('button', { name: 'Bỏ buổi này' }).click()
  await expect(title(page)).toHaveText('Thiết lập buổi phỏng vấn')
  release()
  await page.waitForTimeout(500)
  await expect(title(page)).toHaveText('Thiết lập buổi phỏng vấn')
  await expect(page.locator('.resume-banner')).toHaveCount(0)
  await expect(await historyRows(page)).toHaveCount(4)
})

test('tải lại trang lúc đang chấm rồi tiếp tục vẫn có kết quả', async ({ page }) => {
  await mockAi(page, [Q1, REVERSE, BYE, fail(504, 'timeout'), SCORE])
  await start(page)
  await answer(page, 'My first answer.')
  await answer(page, 'No.')
  await expect(box(page)).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await expect(page.locator('.summary')).toContainText('Nhận xét từ AI')
})

test('hỏi mã truy cập khi máy chủ yêu cầu', async ({ page }) => {
  const calls = await mockAi(page, [fail(401, 'access', 'Cần mã truy cập AI.'), Q1])
  await start(page)
  await box(page).getByLabel('Mã truy cập AI').fill('mã lớp')
  await box(page).getByRole('button', { name: 'Lưu mã và thử lại' }).click()
  await expect(page.locator('.caption-text')).toHaveText('Q1?')
  expect(decodeURIComponent(calls[1].headers['x-access-code'])).toBe('mã lớp')
})

test('trang CV & JD nói rõ dữ liệu được gửi đi đâu', async ({ page }) => {
  await loginDemo(page)
  await page.goto('#/cv-interview')
  await expect(page.locator('.cv-privacy')).toContainText('được gửi tới nhà cung cấp AI')
})

test('buổi mới lỗi ngay từ đầu không xóa buổi cũ đang lưu dở', async ({ page }) => {
  await mockAi(page, [Q1, Q2, fail(502, 'provider')])
  await start(page)
  await answer(page, 'My first answer.')
  await expect(page.locator('.caption-text')).toHaveText('Q2?')
  await page.getByRole('button', { name: 'Kết thúc' }).click()
  await page.getByRole('button', { name: 'Lưu và thoát' }).click()
  await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
  await expect(box(page)).toContainText('Chưa bắt đầu được')
  await page.getByRole('button', { name: 'Kết thúc' }).click()
  await expect(title(page)).toHaveText('Thiết lập buổi phỏng vấn')
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await expect(page.locator('.msg.candidate')).toHaveText(/My first answer/)
})

test('trình tự và gợi ý chạy theo câu máy chủ báo; trình duyệt không gửi lời nhắc', async ({ page }) => {
  const calls = await mockAi(page, [Q1, say(0, 'followup', 'More?'), Q2, say(2, 'question', 'Q3?'), REVERSE])
  await start(page)
  const current = page.locator('.agenda li.current')
  await expect(current).toHaveText(/Giới thiệu bản thân/)
  await expect(page.locator('.tips')).toContainText('Bối cảnh')
  await answer(page, 'My first answer.')
  await expect(page.locator('.caption-text')).toHaveText('More?')
  await expect(current).toHaveText(/Giới thiệu bản thân/)
  await answer(page, 'More detail.')
  await expect(page.locator('.caption-text')).toHaveText('Q2?')
  await expect(current).toHaveText(/Kinh nghiệm/)
  await expect(page.locator('.agenda li.done')).toHaveCount(1)
  await answer(page, 'x')
  await answer(page, 'y')
  await expect(current).toHaveText(/Bạn hỏi lại nhà tuyển dụng/)
  await expect(page.locator('.tips')).toContainText('Hỏi về công việc')
  for (const c of calls) {
    expect(c.path).toBe('/api/interview/reply')
    expect(Object.keys(c.body)).toEqual(['setup', 'turns'])
  }
})
