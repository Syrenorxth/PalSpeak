import { test, expect, loginDemo, title } from './helpers.js'

test('không bị tràn ngang trên điện thoại', async ({ page }) => {
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  await page.goto('')
  await expect(title(page)).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(0)
  await loginDemo(page)
  for (const path of ['dashboard', 'practice', 'speaking', 'speaking?activity=shadowing&item=sc2', 'history', 'history?tab=speaking', 'library', 'profile', 'cv-interview']) {
    await page.goto(`#/${path}`)
    await expect(page.locator('.shell')).toBeVisible()
    expect(await overflow(), path).toBeLessThanOrEqual(0)
  }
})
