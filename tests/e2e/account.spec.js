import { test, expect, loginDemo, title } from './helpers.js'

test('đăng ký, tạo hồ sơ, đăng xuất và đăng nhập lại', async ({ page }) => {
  await page.goto('#/register')
  await page.getByLabel('Họ và tên').fill('Nguyễn Văn An')
  await page.getByLabel('Email').fill('an@example.com')
  await page.locator('input[type=password]').fill('secret1')
  await page.locator('input[type=checkbox]').check()
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()

  await expect(page).toHaveURL(/#\/onboarding$/)
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await page.getByRole('button', { name: 'Hoàn tất' }).click()
  await expect(title(page)).toContainText('An')

  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await page.goto('#/login')
  await page.getByLabel('Email').fill('an@example.com')
  await page.locator('input[type=password]').fill('secret1')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL(/#\/dashboard$/)
})

test('doanh nghiệp khóa theo điểm và chế độ trình bày mở tất cả', async ({ page }) => {
  await loginDemo(page)
  const openCompanies = async () => {
    await page.goto('#/practice')
    await page.locator('.career').first().click()
    await expect(page.locator('.company')).toHaveCount(3)
  }
  await openCompanies()
  await expect(page.locator('.company.locked')).toHaveCount(1)
  await page.goto('#/profile')
  await page.locator('#presenter').check()
  await openCompanies()
  await expect(page.locator('.company.locked')).toHaveCount(0)
})

test('giữ giao diện tối sau khi tải lại', async ({ page }) => {
  await page.goto('#/login')
  await page.getByRole('button', { name: /bấm để chuyển sang giao diện tối/ }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
