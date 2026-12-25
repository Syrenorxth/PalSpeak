import { test, expect, loginDemo, title } from './helpers.js'

test('trang công khai mở được', async ({ page }) => {
  await page.goto('')
  await expect(title(page)).toContainText('Tập phỏng vấn với AI')
  await page.goto('#/terms')
  await expect(title(page)).toContainText('Điều khoản')
})

test('trang riêng tư yêu cầu đăng nhập', async ({ page }) => {
  await page.goto('#/dashboard')
  await expect(page).toHaveURL(/#\/login/)
})

test('mọi trang sinh viên mở được', async ({ page }) => {
  await loginDemo(page)
  const pages = {
    dashboard: 'Minh',
    practice: 'Luyện phỏng vấn',
    'cv-interview': 'Phỏng vấn theo CV & JD',
    speaking: 'Luyện nói tiếng Anh',
    'speaking/khong-co': 'Không tìm thấy buổi luyện nói',
    history: 'Lịch sử & tiến bộ',
    'history?tab=speaking': 'Lịch sử & tiến bộ',
    library: 'Thư viện',
    'library?tab=questions': 'Thư viện',
    'library?tab=personas': 'Thư viện',
    'library?tab=tips': 'Thư viện',
    achievements: 'Huy hiệu & cấp độ',
    profile: 'Hồ sơ & cài đặt',
    'khong-co': 'Không tìm thấy trang'
  }
  for (const [path, text] of Object.entries(pages)) {
    await page.goto(`#/${path}`)
    await expect(title(page)).toContainText(text)
  }
  await page.goto('#/school')
  await expect(page).toHaveURL(/#\/dashboard$/)
})

test('mọi trang nhà trường mở được và có nhãn dữ liệu mẫu', async ({ page }) => {
  await loginDemo(page, 'nhà trường')
  await expect(title(page)).toHaveText('Tổng quan nhà trường')
  await expect(page.getByText('Dữ liệu mẫu').first()).toBeVisible()
  for (const [path, text] of [['students', 'Sinh viên'], ['classes', 'Lớp & mã mời'], ['pilot', 'Chỉ số thử nghiệm MVP']]) {
    await page.goto(`#/school/${path}`)
    await expect(title(page)).toHaveText(text)
  }
})
