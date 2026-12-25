// Trợ năng: quét tự động bằng axe ở cả hai giao diện, dùng được chỉ bằng bàn phím, và không tràn ở bề ngang 320 px.
import AxeBuilder from '@axe-core/playwright'
import { ANSWER, expect, loginDemo, test, title } from './helpers.js'

const STUDENT = ['dashboard', 'practice', 'practice?company=pixelstart&topic=1', 'speaking', 'speaking?activity=shadowing&item=sc2', 'speaking?activity=roleplay&item=ra1', 'history', 'history?tab=speaking', 'library', 'library?tab=lessons', 'achievements', 'profile', 'cv-interview']
const SCHOOL = ['school', 'school/students', 'school/classes', 'school/pilot']

async function scan(page, path) {
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.locator('.crash'), `${path} bị lỗi`).toHaveCount(0) // không quét nhầm trang báo lỗi
  await page.waitForTimeout(350) // hiệu ứng xuất hiện làm chữ mờ tạm thời
  const { violations } = await new AxeBuilder({ page }).options({ preload: false }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${path}: ${v.id} ${v.nodes.slice(0, 12).map((n) => `${n.target.join(' ')} ${n.any[0]?.message || ''}`).join(' | ')}`)
}

for (const theme of ['light', 'dark']) {
  test(`không có lỗi trợ năng nghiêm trọng (${theme})`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript((t) => localStorage.setItem('palspeak:theme', JSON.stringify(t)), theme)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const problems = []
    for (const path of ['', 'login', 'register', 'terms']) {
      await page.goto(`#/${path}`)
      problems.push(...await scan(page, path || 'trang chủ'))
    }
    await loginDemo(page)
    for (const path of STUDENT) {
      await page.goto(`#/${path}`)
      problems.push(...await scan(page, path))
    }
    await page.goto('#/history')
    await page.getByRole('link', { name: /Xem lại/ }).first().click()
    await expect(page.locator('.result-hero')).toBeVisible()
    problems.push(...await scan(page, 'kết quả'))
    await page.goto('#/practice?company=pixelstart&topic=1')
    await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
    await expect(page.locator('#answer:enabled')).toBeVisible()
    problems.push(...await scan(page, 'phòng phỏng vấn'))
    expect(problems).toEqual([])
  })
}

test('trang nhà trường không có lỗi trợ năng nghiêm trọng', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await loginDemo(page, 'nhà trường')
  const problems = []
  for (const path of SCHOOL) {
    await page.goto(`#/${path}`)
    problems.push(...await scan(page, path))
  }
  await page.goto('#/school/classes')
  await page.getByRole('button', { name: 'Tạo lớp mới' }).click()
  problems.push(...await scan(page, 'hộp thoại'))
  expect(problems).toEqual([])
})

test('làm hết một buổi phỏng vấn chỉ bằng bàn phím', async ({ page }) => {
  await loginDemo(page)
  await page.goto('#/practice?company=pixelstart&topic=1')
  // Đi tới từng nút bằng phím Tab, không dùng chuột.
  const tabTo = async (target) => {
    for (let i = 0; i < 80; i++) {
      if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
      await page.keyboard.press('Tab')
    }
    throw new Error('Không đi tới được bằng phím Tab.')
  }
  await expect(page.getByRole('button', { name: 'Vào phỏng vấn ngay' })).toBeVisible()
  await tabTo(page.getByRole('button', { name: 'Vào phỏng vấn ngay' }))
  await page.keyboard.press('Enter')
  const result = page.locator('.result-hero')
  const box = page.locator('#answer:enabled')
  for (let i = 0; i < 20; i++) {
    await expect(box.or(result)).toBeVisible({ timeout: 10_000 })
    if (await result.isVisible()) break
    const said = page.locator('.msg.candidate')
    const before = await said.count()
    await tabTo(box)
    await page.keyboard.insertText(ANSWER)
    await page.keyboard.press('Control+Enter')
    await expect(said.nth(before).or(result)).toBeVisible()
  }
  await expect(result).toBeVisible()
})

test('hộp thoại giữ phím Tab, đóng bằng Escape và trả focus về nút cũ', async ({ page }) => {
  await loginDemo(page)
  await page.goto('#/profile')
  const opener = page.getByRole('button', { name: 'Xóa toàn bộ tiến độ' })
  await opener.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key)
    expect(await dialog.evaluate((el) => el.contains(document.activeElement)), key).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('chuyển trang: tên tab đổi, focus về tiêu đề; có lối tắt bỏ qua menu', async ({ page }) => {
  await loginDemo(page)
  await page.getByRole('link', { name: 'Thư viện' }).click()
  await expect(page).toHaveTitle(/^Thư viện.* – PalSpeak$/)
  await expect(title(page)).toBeFocused()
  await page.getByRole('button', { name: 'Bỏ qua menu, tới nội dung' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main')).toBeFocused()
})

test('mất mạng giữa chừng: báo rõ, vẫn chuyển trang và luyện được', async ({ page, context }) => {
  await loginDemo(page)
  await page.waitForTimeout(2500) // đợi app tải sẵn các trang
  await context.setOffline(true)
  await expect(page.getByText('Đang mất mạng.')).toBeVisible()
  for (const [name, heading] of [['Lịch sử & tiến bộ', 'Lịch sử'], ['Luyện nói tiếng Anh', 'Luyện nói'], ['Luyện phỏng vấn', '']]) {
    await page.locator('.side-nav').getByRole('link', { name }).click()
    await expect(title(page)).toContainText(heading)
    await expect(page.locator('.crash')).toHaveCount(0)
  }
  await context.setOffline(false)
  await expect(page.getByText('Đang mất mạng.')).toHaveCount(0)
})

// Lần hai giãn chữ ra để giống máy có phông rộng hơn (Linux, Android); phông trên mỗi máy mỗi khác.
for (const spacing of ['0', '0.12em']) test(`không tràn ngang ở bề ngang 320 px (giãn chữ ${spacing})`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const wide = []
  const check = async (path) => {
    await expect(page.locator('h1').first()).toBeAttached()
    await expect(page.locator('.crash'), `${path} bị lỗi`).toHaveCount(0)
    const over = await page.evaluate((s) => {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(`* { letter-spacing: ${s} !important }`) // nút bấm không thừa hưởng từ body
      document.adoptedStyleSheets = [sheet]
      return document.documentElement.scrollWidth - window.innerWidth
    }, spacing)
    if (over > 0) wide.push(`${path}: ${over}px`)
  }
  for (const path of ['', 'login', 'register', 'terms']) { await page.goto(`#/${path}`); await check(path) }
  await loginDemo(page)
  for (const path of STUDENT) { await page.goto(`#/${path}`); await expect(page.locator('.shell')).toBeVisible(); await check(path) }
  await page.goto('#/history')
  await page.getByRole('link', { name: /Xem lại/ }).first().click()
  await expect(page.locator('.result-hero')).toBeVisible()
  await check('kết quả')
  await page.goto('#/practice?company=pixelstart&topic=1')
  await page.getByRole('button', { name: 'Vào phỏng vấn ngay' }).click()
  await expect(page.locator('#answer:enabled')).toBeVisible()
  await check('phòng phỏng vấn')
  // Menu trên điện thoại dùng được bằng bàn phím.
  await page.goto('#/dashboard')
  await page.getByRole('button', { name: 'Mở menu' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Đóng menu' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Mở menu' })).toBeFocused()
  expect(wide).toEqual([])
})
