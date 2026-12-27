// Phiên đăng nhập và tài khoản trên máy chủ (Cloudflare D1). Mọi câu SQL đều dùng tham số.
import { CAREERS, POSITIONS } from '../../src/data/content.js'
import { cleanText } from '../../src/lib/text.js'
import { ApiError } from './errors.js'
import { hitMemory, ipOf, json, errorJson, parseObject, readBody, requireSameOrigin, sha256, tooFast } from './http.js'

const DAY = 86_400_000
const SESSION_DAYS = 30
export const TERMS_VERSION = 1 // tăng khi điều khoản đổi cách dùng dữ liệu, để hỏi đồng ý lại

// Đăng nhập thật cần Google và D1. Chế độ mô phỏng chỉ chạy trên máy lập trình viên (AI_LOCAL do vite.config.js đặt).
export const simulatedLogin = (env) => env.AUTH_PROVIDER === 'simulated' && env.AI_LOCAL === 'true'
export const accountsOn = (env) => Boolean(env.DB && (simulatedLogin(env) || (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)))

export const randomToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

// ---------- Cookie ----------
const secure = (env) => env.AI_LOCAL !== 'true'
export const cookieName = (env, name) => (secure(env) ? `__Host-${name}` : name)
export const setCookie = (env, name, value, maxAge) => `${cookieName(env, name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(env) ? '; Secure' : ''}`
export function readCookie(request, env, name) {
  const full = `${cookieName(env, name)}=`
  return (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(full))?.slice(full.length) || ''
}

export async function openSession(env, userId) {
  const token = randomToken()
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_sessions WHERE expires_at < ?1').bind(now),
    env.DB.prepare('DELETE FROM ai_usage WHERE day < ?1').bind(new Date(now - 90 * DAY).toISOString().slice(0, 10)), // chỉ giữ 90 ngày
    env.DB.prepare('INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)').bind(await sha256(token), userId, now, now + SESSION_DAYS * DAY)
  ])
  return setCookie(env, 'ps_session', token, SESSION_DAYS * 86_400)
}

export async function closeSession(request, env) {
  const token = readCookie(request, env, 'ps_session')
  if (token) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?1').bind(await sha256(token)).run()
  return setCookie(env, 'ps_session', '', 0)
}

// Quyền nhà trường đi theo email nên chỉ dành cho email đã được Google xác minh: ai cũng đăng ký được bằng email của người khác.
const USER = `u.*, s.id AS staff_school_id, s.name AS staff_school, c.id AS class_id, c.name AS class_name, c.code AS class_code, cs.name AS class_school,
     EXISTS (SELECT 1 FROM password_logins p WHERE p.user_id = u.id) AS has_password
     FROM users u
     LEFT JOIN school_staff st ON st.email = u.email AND u.google_sub NOT LIKE 'password:%' LEFT JOIN schools s ON s.id = st.school_id
     LEFT JOIN class_members m ON m.user_id = u.id LEFT JOIN classes c ON c.id = m.class_id LEFT JOIN schools cs ON cs.id = c.school_id`

// Tài khoản của yêu cầu này, hoặc null. Quyền nhà trường được tra lại mỗi lần, không lưu trong phiên.
export async function userOf(request, env) {
  if (!accountsOn(env)) return null
  const token = readCookie(request, env, 'ps_session')
  if (!token) return null
  return env.DB.prepare(`SELECT a.created_at AS session_at, ${USER} JOIN auth_sessions a ON a.user_id = u.id WHERE a.token_hash = ?1 AND a.expires_at > ?2`)
    .bind(await sha256(token), Date.now()).first()
}
export const userById = (db, id) => db.prepare(`SELECT ${USER} WHERE u.id = ?1`).bind(id).first()

// Phần thông tin tài khoản mà trình duyệt được xem.
export function publicUser(u) {
  const profile = JSON.parse(u.profile)
  return {
    ...profile,
    id: u.id,
    remote: true,
    email: u.email,
    google: !u.google_sub.startsWith('password:'),
    hasPassword: Boolean(u.has_password),
    name: u.name,
    role: u.staff_school_id ? 'school' : 'student',
    school: u.staff_school || profile.school || '',
    classCode: u.class_code || '',
    class: u.class_id ? { name: u.class_name, code: u.class_code, school: u.class_school } : null,
    onboarded: Boolean(u.onboarded),
    termsAccepted: u.terms_version === TERMS_VERSION,
    importDone: Boolean(u.import_done),
    createdAt: new Date(u.created_at).toISOString(),
    prefs: { language: 'en', voice: true, timeChallenge: true, ...profile.prefs }
  }
}

// Chỉ nhận những trường hồ sơ đã biết, có giới hạn độ dài. Email và vai trò không sửa được từ trình duyệt.
export function readProfile(old, input) {
  const next = { ...old }
  for (const [key, max] of [['school', 120], ['major', 120], ['year', 40], ['companyKind', 120], ['target', 200], ['title', 120]]) {
    if (typeof input[key] === 'string') next[key] = cleanText(input[key]).slice(0, max)
  }
  if (Object.hasOwn(POSITIONS, input.position)) next.position = input.position
  if (CAREERS.some((c) => c.id === input.career)) next.career = input.career
  if (input.interviewDate === '' || /^\d{4}-\d{2}-\d{2}$/.test(input.interviewDate)) next.interviewDate = input.interviewDate
  if (input.prefs && typeof input.prefs === 'object') {
    next.prefs = { language: input.prefs.language === 'vi' ? 'vi' : 'en', voice: input.prefs.voice !== false, timeChallenge: input.prefs.timeChallenge !== false }
  }
  return next
}

// ---------- Bọc API cần đăng nhập ----------
const MINUTE = 60_000
const BODY = 256 * 1024

// Lỗi của D1 (quá tải, ngừng hoạt động): báo 503 để trình duyệt giữ dữ liệu trong hàng đợi và gửi lại sau.
export async function withDb(work) {
  try {
    return await work()
  } catch (e) {
    if (e instanceof ApiError || !/D1|SQLITE|database/i.test(`${e?.message} ${e?.code}`)) throw e
    console.error('Cơ sở dữ liệu không xử lý được yêu cầu.')
    throw new ApiError(503, 'db', 'Máy chủ dữ liệu đang gặp sự cố. Hãy thử lại sau.')
  }
}

// work({ user, input, env, db, params, request }) trả về dữ liệu JSON hoặc một Response.
//   role: 'school' khi chỉ nhà trường được dùng. guest: true khi không cần đăng nhập.
export function account(work, { role, guest = false } = {}) {
  return async ({ request, env, params = {} }) => {
    try {
      if (!accountsOn(env)) throw new ApiError(503, 'config', 'Máy chủ chưa bật tài khoản.')
      const now = Date.now()
      if (hitMemory(`acc:${await ipOf(request)}`, MINUTE, now) > 600) throw tooFast()
      const reading = request.method === 'GET'
      if (!reading) requireSameOrigin(request)
      const data = await withDb(async () => {
        const user = await userOf(request, env)
        if (!user && !guest) throw new ApiError(401, 'login', 'Bạn cần đăng nhập lại.')
        if (user && hitMemory(`user:${user.id}`, MINUTE, now) > 120) throw tooFast()
        if (role === 'school' && !user.staff_school_id) throw new ApiError(403, 'role', 'Chỉ tài khoản nhà trường đã được duyệt mới xem được.')
        let input = {}
        if (!reading) {
          const bytes = await readBody(request, BODY)
          if (bytes === null) throw new ApiError(413, 'size', 'Nội dung gửi lên quá lớn.')
          if (bytes.length) input = parseObject(new TextDecoder().decode(bytes))
          if (!input) throw new ApiError(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')
        }
        return work({ user, input, env, db: env.DB, params, request })
      })
      return data instanceof Response ? data : json(data)
    } catch (e) {
      return errorJson(e)
    }
  }
}
