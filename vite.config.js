import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { onRequestPost } from './functions/api/chat.js'

// Khi chạy trên máy (npm run dev, npm run preview), /api/chat dùng đúng hàm functions/api/chat.js
// của bản triển khai, nên mọi giới hạn và cách báo lỗi giống nhau. API key đọc từ .env,
// chỉ nằm trong tiến trình Node này, trình duyệt không bao giờ thấy.
function localApi(env) {
  const middleware = async (req, res) => {
    try {
      const request = new Request(`http://${req.headers.host}/api/chat`, {
        method: req.method,
        headers: Object.entries(req.headers).filter(([k, v]) => typeof v === 'string' && !k.startsWith(':')),
        ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { body: req, duplex: 'half' })
      })
      const response = req.method === 'POST'
        ? await onRequestPost({ request, env: { ...env, AI_LOCAL: 'true' } })
        : new Response(null, { status: 405 })
      res.statusCode = response.status
      response.headers.forEach((v, k) => res.setHeader(k, v))
      res.end(await response.text())
    } catch {
      res.statusCode = 500
      res.end()
    }
  }
  const use = (server) => { server.middlewares.use('/api/chat', middleware) }
  return { name: 'palspeak-local-api', configureServer: use, configurePreviewServer: use }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const enabled = Boolean(env.AI_API_KEY) || env.AI_ENABLED === 'true'

  return {
    plugins: [react(), localApi(env)],
    define: { __AI_ENABLED__: JSON.stringify(enabled) },
    server: { port: 5173, open: true }
  }
})
