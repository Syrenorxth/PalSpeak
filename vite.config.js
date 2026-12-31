import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handleApi } from './scripts/localApi.js'
import { speechFeatures } from './functions/_lib/speech.js'

// Khi chạy trên máy (npm run dev, npm run preview), /api/* dùng đúng các hàm trong functions/api
// của bản triển khai, nên mọi giới hạn và cách báo lỗi giống nhau. API key đọc từ .env,
// chỉ nằm trong tiến trình Node này, trình duyệt không bao giờ thấy.
// Tài khoản cần cơ sở dữ liệu: đặt LOCAL_DB là đường dẫn file SQLite (hoặc :memory:) để chạy thử trên máy.
// Đường dẫn để trong biến (không phải chuỗi cố định) để Vite không gộp file này và node:sqlite vào cấu hình:
// nhờ vậy chỉ khi đặt LOCAL_DB mới cần tới SQLite của Node.
const LOCAL_DB_MODULE = new URL('./scripts/localDb.js', import.meta.url).href

function localApi(fileEnv) {
  let ready = null
  const envOf = () => (ready ??= (async () => ({
    ...fileEnv,
    AI_LOCAL: 'true',
    DB: fileEnv.LOCAL_DB ? (await import(LOCAL_DB_MODULE)).openLocalDb(fileEnv.LOCAL_DB).DB : undefined
  }))())
  const middleware = async (req, res) => {
    try {
      const url = new URL(req.originalUrl, `http://${req.headers.host}`)
      const reading = req.method === 'GET' || req.method === 'HEAD'
      const request = new Request(url, {
        method: req.method,
        headers: Object.entries(req.headers).filter(([k, v]) => typeof v === 'string' && !k.startsWith(':')),
        ...(reading ? {} : { body: req, duplex: 'half' })
      })
      const response = await handleApi(request, await envOf())
      res.statusCode = response.status
      response.headers.forEach((v, k) => { if (k !== 'set-cookie') res.setHeader(k, v) })
      if (response.headers.getSetCookie().length) res.setHeader('Set-Cookie', response.headers.getSetCookie())
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch {
      res.statusCode = 500
      res.end()
    }
  }
  const use = (server) => { server.middlewares.use('/api', middleware) }
  return { name: 'palspeak-local-api', configureServer: use, configurePreviewServer: use }
}

// npm run preview dùng đúng tiêu đề bảo mật của bản triển khai, và áp dụng thật chính sách nội dung thay vì chỉ báo cáo.
function securityHeaders() {
  const block = readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n(?=\/)/).find((b) => b.startsWith('/*')) || ''
  return Object.fromEntries([...block.matchAll(/^ {2}([\w-]+): (.+)$/gm)].filter(([, k]) => k !== 'Strict-Transport-Security').map(([, k, v]) => [k.replace('-Report-Only', ''), v.trim()]))
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const simulated = env.AI_PROVIDER === 'simulated'
  const enabled = Boolean(env.AI_API_KEY) || env.AI_ENABLED === 'true' || simulated ||
    (env.AI_PROVIDER === 'cloudflare' && Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN))

  // Trên Cloudflare, bước build không thấy Secret nên cần đặt ACCOUNTS_ENABLED=true.
  const accounts = env.ACCOUNTS_ENABLED === 'true' || Boolean(env.GOOGLE_CLIENT_ID) || env.AUTH_PROVIDER === 'simulated'

  return {
    plugins: [react(), localApi(env)],
    define: {
      __AI_ENABLED__: JSON.stringify(enabled),
      __AI_SIMULATED__: JSON.stringify(simulated),
      __ACCOUNTS__: JSON.stringify(accounts),
      __ERROR_REPORTS__: JSON.stringify(accounts || enabled),
      __SPEECH__: JSON.stringify(speechFeatures(env))
    },
    server: { port: 5173, open: true },
    preview: { headers: securityHeaders() }
  }
})
