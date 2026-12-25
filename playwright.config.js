import { defineConfig, devices } from '@playwright/test'

// Kiểm thử giao diện trên bản build thật, luôn ở chế độ demo.
// PW_CHANNEL=chrome dùng Chrome có sẵn trên máy thay vì tải Chromium của Playwright.
const PORT = 4179
const AI_PORT = 4180 // bản build bật chế độ AI, mọi câu trả lời của AI được giả lập trong ai.spec.js
const SIM_PORT = 4181 // chế độ AI với nhà cung cấp mô phỏng, chạy qua đúng các hàm trong functions/api
const channel = process.env.PW_CHANNEL || undefined

const server = (port, outDir, env) => ({
  command: `npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --port ${port} --strictPort`,
  port,
  reuseExistingServer: false,
  timeout: 60_000,
  // Ghi đè .env của máy đang chạy để kiểm thử không bao giờ gọi AI thật.
  env: { AI_API_KEY: '', AI_PROVIDER: '', AI_ENABLED: 'false', AI_ACCESS_CODE: '', CLOUDFLARE_ACCOUNT_ID: '', CLOUDFLARE_API_TOKEN: '', SPEECH_PROVIDER: '', SPEECH_ENABLED: '', ...env }
})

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
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel }, testIgnore: /(mobile|ai|simulated)\.spec\.js/ },
    { name: 'ai', use: { ...devices['Desktop Chrome'], channel, baseURL: `http://localhost:${AI_PORT}/` }, testMatch: /ai\.spec\.js/ },
    { name: 'simulated', use: { ...devices['Desktop Chrome'], channel, baseURL: `http://localhost:${SIM_PORT}/`, launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } }, testMatch: /simulated\.spec\.js/ },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel }, testMatch: /mobile\.spec\.js/ }
  ],
  webServer: [
    server(PORT, 'dist'),
    server(AI_PORT, 'dist-ai', { AI_ENABLED: 'true' }),
    server(SIM_PORT, 'dist-sim', { AI_PROVIDER: 'simulated', SPEECH_PROVIDER: 'simulated' })
  ]
})
