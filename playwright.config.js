import { defineConfig, devices } from '@playwright/test'

// Kiểm thử giao diện trên bản build thật, luôn ở chế độ demo.
// PW_CHANNEL=chrome dùng Chrome có sẵn trên máy thay vì tải Chromium của Playwright.
const PORT = 4179
const channel = process.env.PW_CHANNEL || undefined

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    channel,
    locale: 'vi-VN',
    trace: 'retain-on-failure'
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel }, testIgnore: /mobile\.spec\.js/ },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel }, testMatch: /mobile\.spec\.js/ }
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 60_000,
    // Ghi đè .env của máy đang chạy để kiểm thử không bao giờ gọi AI thật.
    env: { AI_API_KEY: '', AI_ENABLED: 'false' }
  }
})
