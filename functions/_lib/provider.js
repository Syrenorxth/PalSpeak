// Nhà cung cấp AI. Mọi nhà cung cấp có cùng một giao diện:
//   { name, simulated, complete({ task, system, user, schema, plain, data, temperature, timeoutMs }) → chuỗi JSON của AI }
// AI_PROVIDER trống: AI thật qua API tương thích OpenAI (OpenAI, Google Gemini...), cần AI_API_KEY.
// AI_PROVIDER=cloudflare: AI thật qua Cloudflare Workers AI, dùng chung CLOUDFLARE_ACCOUNT_ID và CLOUDFLARE_API_TOKEN với giọng nói.
// AI_PROVIDER=simulated: AI mô phỏng (simulated.js), không cần key, không gọi mạng, luôn được ghi nhãn trong app.
import { ApiError } from './errors.js'
import { simulate } from './simulated.js'

export const OUTPUT_TOKENS = 12_000
const DEFAULT_MODEL = 'gpt-6-luna'
const CLOUDFLARE_MODEL = '@cf/openai/gpt-oss-120b'

export function createProvider(env) {
  if (env.AI_PROVIDER === 'simulated') return { name: 'simulated', simulated: true, complete: async (task) => simulate(task) }
  if (env.AI_PROVIDER === 'cloudflare') return openAiCompatible(cloudflare(env))
  if (env.AI_PROVIDER && env.AI_PROVIDER !== 'openai') throw new ApiError(503, 'config', 'AI_PROVIDER trên máy chủ không hợp lệ.')
  if (!env.AI_API_KEY) throw new ApiError(503, 'config', 'Máy chủ chưa cấu hình AI_API_KEY.')
  return openAiCompatible(env)
}

// Workers AI có địa chỉ tương thích OpenAI. AI_BASE_URL, AI_API_KEY và AI_MODEL (của OpenAI hay Gemini) không dùng ở đây.
function cloudflare(env) {
  if (!env.CLOUDFLARE_API_TOKEN || !/^[\w-]+$/.test(env.CLOUDFLARE_ACCOUNT_ID || '')) throw new ApiError(503, 'config', 'Máy chủ chưa cấu hình CLOUDFLARE_ACCOUNT_ID hoặc CLOUDFLARE_API_TOKEN.')
  return {
    AI_BASE_URL: `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`,
    AI_API_KEY: env.CLOUDFLARE_API_TOKEN,
    AI_MODEL: env.CLOUDFLARE_AI_MODEL || CLOUDFLARE_MODEL,
    AI_REASONING_EFFORT: env.AI_REASONING_EFFORT || 'low',
    AI_OUTPUT_FORMAT: env.AI_OUTPUT_FORMAT
  }
}

function openAiCompatible(env) {
  const base = (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const model = env.AI_MODEL || DEFAULT_MODEL

  const bodyOf = ({ task, system, user, schema, plain, temperature = 0.7 }) => {
    const body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }
    // OpenAI đã bỏ max_tokens; các dịch vụ tương thích khác vẫn dùng tên cũ.
    body[new URL(base).hostname === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens'] = OUTPUT_TOKENS
    if (env.AI_REASONING_EFFORT) body.reasoning_effort = env.AI_REASONING_EFFORT
    // Model suy luận của OpenAI (gpt-5 trở lên, dòng o) có thể từ chối temperature khác mặc định.
    if (!/^(gpt-([5-9]|\d{2,})|o\d)/.test(model)) body.temperature = temperature
    // Định dạng có cấu trúc chỉ giúp AI ít sai hơn. Máy chủ vẫn kiểm tra mọi kết quả.
    if (!plain && env.AI_OUTPUT_FORMAT !== 'text') {
      body.response_format = { type: 'json_schema', json_schema: { name: task, strict: true, schema } }
    }
    return body
  }

  return {
    name: 'openai',
    simulated: false,
    async complete(request) {
      const body = bodyOf(request)
      try {
        const res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.AI_API_KEY}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(request.timeoutMs)
        })
        if (!res.ok) {
          // Chỉ ghi mã lỗi: nội dung lỗi của nhà cung cấp có thể chứa thông tin tài khoản hoặc câu trả lời.
          console.error(`Nhà cung cấp AI trả lỗi ${res.status}.`)
          if (res.status === 400 && body.response_format) throw new ApiError(502, 'format', 'Dịch vụ AI không nhận định dạng yêu cầu.')
          if (res.status === 429) throw new ApiError(429, 'provider', 'Dịch vụ AI đang quá tải hoặc hết hạn mức. Hãy thử lại sau.')
          if (res.status === 401 || res.status === 403) throw new ApiError(502, 'config', 'Dịch vụ AI từ chối API key của máy chủ.')
          throw new ApiError(502, 'provider', 'Dịch vụ AI đang gặp sự cố. Hãy thử lại.')
        }
        const content = (await res.json())?.choices?.[0]?.message?.content
        return typeof content === 'string' ? content : ''
      } catch (e) {
        if (e instanceof ApiError) throw e
        if (e?.name === 'TimeoutError') throw new ApiError(504, 'timeout', 'Dịch vụ AI phản hồi quá lâu. Hãy thử lại.')
        console.error('Không gọi được nhà cung cấp AI.')
        throw new ApiError(502, 'provider', 'Không kết nối được với dịch vụ AI. Hãy thử lại.')
      }
    }
  }
}

const FIRST_TIMEOUT = 60_000
const TOTAL_TIME = 85_000 // trình duyệt chờ 95 giây (src/lib/aiClient.js)
const MIN_RETRY_TIME = 10_000

export function parseJson(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

// Gọi AI và kiểm tra kết quả; sai thì gọi lại đúng MỘT lần kèm lời nhắc, vẫn sai thì báo lỗi rõ ràng.
//   build(attempt): nội dung yêu cầu cho lần gọi thứ attempt (0 hoặc 1)
//   accept(data): trả về kết quả hợp lệ, hoặc null nếu chưa đạt
// Nhà cung cấp ngừng hoạt động hoặc quá tải thì không tự gọi lại, để người dùng bấm "Thử lại".
export async function askJson(provider, build, accept, failMessage) {
  const deadline = Date.now() + TOTAL_TIME
  let plain = false
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadline - Date.now()
    if (attempt && left < MIN_RETRY_TIME) break
    const request = build(attempt)
    if (attempt) request.user += '\n\nLần trả lời trước sai định dạng hoặc thiếu câu. Chỉ trả về đúng một đối tượng JSON theo mẫu, không thêm chữ nào khác.'
    try {
      const result = accept(parseJson(await provider.complete({ ...request, plain, timeoutMs: Math.min(FIRST_TIMEOUT, left) })))
      if (result !== null) return result
    } catch (e) {
      // Nhà cung cấp không hỗ trợ json_schema: lần sau chỉ yêu cầu JSON bằng lời nhắc.
      if (e?.code !== 'format' || attempt) throw e
      plain = true
    }
  }
  throw new ApiError(502, 'invalid_ai', failMessage)
}
