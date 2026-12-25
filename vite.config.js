import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import * as reply from './functions/api/interview/reply.js'
import * as evaluate from './functions/api/interview/evaluate.js'
import * as analyze from './functions/api/cv/analyze.js'

const ROUTES = {
  '/api/interview/reply': reply,
  '/api/interview/evaluate': evaluate,
  '/api/cv/analyze': analyze
}

// Khi chạy trên máy (npm run dev, npm run preview), /api/* dùng đúng các hàm trong functions/api
// của bản triển khai, nên mọi giới hạn và cách báo lỗi giống nhau. API key đọc từ .env,
// chỉ nằm trong tiến trình Node này, trình duyệt không bao giờ thấy.
function localApi(env) {
  const middleware = async (req, res) => {
    try {
      const url = new URL(req.originalUrl, `http://${req.headers.host}`)
      const route = ROUTES[url.pathname]
      let response = new Response(null, { status: route ? 405 : 404 })
      if (route && req.method === 'POST') {
        const request = new Request(url, {
          method: 'POST',
          headers: Object.entries(req.headers).filter(([k, v]) => typeof v === 'string' && !k.startsWith(':')),
          body: req,
          duplex: 'half'
        })
        response = await route.onRequestPost({ request, env: { ...env, AI_LOCAL: 'true' } })
      }
      res.statusCode = response.status
      response.headers.forEach((v, k) => res.setHeader(k, v))
      res.end(await response.text())
    } catch {
      res.statusCode = 500
      res.end()
    }
  }
  const use = (server) => { server.middlewares.use('/api', middleware) }
  return { name: 'palspeak-local-api', configureServer: use, configurePreviewServer: use }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const simulated = env.AI_PROVIDER === 'simulated'
  const enabled = Boolean(env.AI_API_KEY) || env.AI_ENABLED === 'true' || simulated

  return {
    plugins: [react(), localApi(env)],
    define: { __AI_ENABLED__: JSON.stringify(enabled), __AI_SIMULATED__: JSON.stringify(simulated) },
    server: { port: 5173, open: true }
  }
})
