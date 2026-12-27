// Chạy các hàm trong functions/api trên máy (npm run dev, npm run preview, kiểm thử) đúng như Cloudflare Pages:
// tên file là địa chỉ, [id] là tham số, onRequestGet/Post/Patch/Delete là phương thức.
import * as reply from '../functions/api/interview/reply.js'
import * as evaluate from '../functions/api/interview/evaluate.js'
import * as analyze from '../functions/api/cv/analyze.js'
import * as speakingReply from '../functions/api/speaking/reply.js'
import * as speakingEvaluate from '../functions/api/speaking/evaluate.js'
import * as transcribe from '../functions/api/speech/transcribe.js'
import * as synthesize from '../functions/api/speech/synthesize.js'
import * as assess from '../functions/api/speech/assess.js'
import * as errors from '../functions/api/errors.js'
import * as health from '../functions/api/health.js'
import * as google from '../functions/api/auth/google.js'
import * as callback from '../functions/api/auth/callback.js'
import * as register from '../functions/api/auth/register.js'
import * as login from '../functions/api/auth/login.js'
import * as password from '../functions/api/auth/password.js'
import * as logout from '../functions/api/auth/logout.js'
import * as me from '../functions/api/me/index.js'
import * as progress from '../functions/api/me/progress.js'
import * as consents from '../functions/api/me/consents.js'
import * as exportMe from '../functions/api/me/export.js'
import * as sessions from '../functions/api/sessions/index.js'
import * as session from '../functions/api/sessions/[id].js'
import * as school from '../functions/api/school/index.js'
import * as membership from '../functions/api/school/membership.js'
import * as classes from '../functions/api/school/classes/index.js'
import * as classOne from '../functions/api/school/classes/[id].js'

// Các API tốn tiền dịch vụ ngoài, đều phải qua lớp bảo vệ _lib/guard.js.
export const AI_ROUTES = {
  '/api/interview/reply': reply,
  '/api/interview/evaluate': evaluate,
  '/api/cv/analyze': analyze,
  '/api/speaking/reply': speakingReply,
  '/api/speaking/evaluate': speakingEvaluate,
  '/api/speech/transcribe': transcribe,
  '/api/speech/synthesize': synthesize,
  '/api/speech/assess': assess
}
// Các API tài khoản, đều phải qua account() trong _lib/users.js.
export const ACCOUNT_ROUTES = {
  '/api/auth/google': google,
  '/api/auth/callback': callback,
  '/api/auth/register': register,
  '/api/auth/login': login,
  '/api/auth/password': password,
  '/api/auth/logout': logout,
  '/api/me': me,
  '/api/me/progress': progress,
  '/api/me/consents': consents,
  '/api/me/export': exportMe,
  '/api/sessions': sessions,
  '/api/sessions/[id]': session,
  '/api/school': school,
  '/api/school/membership': membership,
  '/api/school/classes': classes,
  '/api/school/classes/[id]': classOne
}
// Không cần đăng nhập, không trả về dữ liệu của ai.
export const OPEN_ROUTES = { '/api/errors': errors, '/api/health': health }
const ROUTES = { ...OPEN_ROUTES, ...AI_ROUTES, ...ACCOUNT_ROUTES }

function find(path) {
  if (ROUTES[path]) return { route: ROUTES[path], params: {} }
  const parts = path.split('/')
  for (const [pattern, route] of Object.entries(ROUTES)) {
    const names = pattern.split('/')
    if (!pattern.includes('[') || names.length !== parts.length) continue
    const params = {}
    if (names.every((n, i) => (n.startsWith('[') ? Boolean(params[n.slice(1, -1)] = decodeURIComponent(parts[i])) : n === parts[i]))) return { route, params }
  }
  return null
}

export async function handleApi(request, env) {
  const found = find(new URL(request.url).pathname)
  if (!found) return new Response(null, { status: 404 })
  const { method } = request
  const work = found.route[`onRequest${method[0]}${method.slice(1).toLowerCase()}`]
  return work ? work({ request, env, params: found.params }) : new Response(null, { status: 405 })
}
