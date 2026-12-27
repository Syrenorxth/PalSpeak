// POST /api/auth/register: { name, email, key, terms: true }. Tạo tài khoản sinh viên bằng email rồi mở phiên.
import { cleanText } from '../../../src/lib/text.js'
import { ApiError } from '../../_lib/errors.js'
import { json } from '../../_lib/http.js'
import { PASSWORD_SUB, newHash, readEmail, readKey, slowDown } from '../../_lib/password.js'
import { loadServerProgress } from '../../_lib/store.js'
import { TERMS_VERSION, account, openSession, publicUser, userById } from '../../_lib/users.js'

export const onRequestPost = account(async ({ input, env, db, request }) => {
  const name = cleanText(input.name).slice(0, 80)
  if (!name) throw new ApiError(400, 'name', 'Vui lòng nhập họ tên.')
  const email = readEmail(input.email)
  const key = readKey(input.key)
  if (input.terms !== true) throw new ApiError(400, 'terms', 'Bạn cần đồng ý với điều khoản sử dụng để tạo tài khoản.')
  await slowDown(env, request, 'register', {})

  const id = crypto.randomUUID()
  const now = Date.now()
  const { salt, hash } = await newHash(key)
  const made = 'WHERE EXISTS (SELECT 1 FROM users WHERE id = ?1)'
  const [created] = await db.batch([
    db.prepare(
      `INSERT INTO users (id, google_sub, email, name, terms_version, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = ?3) ON CONFLICT(google_sub) DO NOTHING RETURNING id`
    ).bind(id, PASSWORD_SUB + email, email, name, TERMS_VERSION, now),
    db.prepare(`INSERT INTO password_logins (user_id, salt, hash, updated_at) SELECT ?1, ?2, ?3, ?4 ${made}`).bind(id, salt, hash, now),
    db.prepare(`INSERT INTO consents (user_id, kind, version, granted, created_at) SELECT ?1, 'terms', ?2, 1, ?3 ${made}`).bind(id, TERMS_VERSION, now)
  ])
  if (!created.results.length) throw new ApiError(409, 'exists', 'Email này đã có tài khoản. Hãy đăng nhập, hoặc dùng nút Đăng nhập bằng Google.')
  const cookie = await openSession(env, id)
  const user = await userById(db, id)
  return json({ user: publicUser(user), progress: await loadServerProgress(db, user) }, 200, { 'Set-Cookie': cookie })
}, { guest: true })
