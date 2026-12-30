import { defineConfig } from 'vitest/config'

// Kiểm thử đơn vị cho phần logic (không cần trình duyệt). Kiểm thử giao diện nằm ở playwright.config.js.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
    setupFiles: ['tests/unit/helpers/setup.js'],
    restoreMocks: true,
    unstubGlobals: true
  }
})
