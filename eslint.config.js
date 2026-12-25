import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
  { ignores: ['dist', 'dist-ai', 'dist-sim', 'dist-cloud', 'coverage', 'playwright-report', 'test-results', '.wrangler'] },
  js.configs.recommended,
  {
    rules: {
      // Tách một trường ra để bỏ đi: const { passwordHash, ...rest } = user
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
      // Lỗi hiện cho người dùng được viết lại bằng tiếng Việt, không cần kèm lỗi gốc.
      'preserve-caught-error': 'off',
      // scoring.js dùng khoảng \x00-\x7F để nhận biết từ khóa không dấu.
      'no-control-regex': 'off'
    }
  },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } }
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn'
    }
  },
  { files: ['functions/**/*.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['*.config.js', 'tests/**/*.js', 'scripts/**/*.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }
]
