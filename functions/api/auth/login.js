// POST /api/auth/login: { email, key }. Báo cùng một lỗi khi sai email hoặc sai mật khẩu.
import { ApiError } from '../../_lib/errors.js'
import { json } from '../../_lib/http.js'
import { hashKey, readEmail, readKey, slowDown } from '../../_lib/password.js'
import { loadServerProgress } from '../../_lib/store.js'
import { account, openSession, publicUser, userById } from '../../_lib/users.js'

export const onRequestPost = account(async ({ input, env, db, request }) => {
  const email = readEmail(input.email)
  const key = readKey(input.key)
  await slowDown(env, request, 'login', { subject: email })
  const { results } = await db.prepare('SELECT p.user_id, p.salt, p.hash FROM password_logins p JOIN users u ON u.id = p.user_id WHERE u.email = ?1').bind(email).all()
  let id = null
  for (const row of results) if (await hashKey(key, row.salt) === row.hash) id = row.user_id
  if (!id) throw new ApiError(401, 'credentials', 'Email hoặc mật khẩu không đúng. Nếu bạn từng dùng Google với email này, hãy bấm Đăng nhập bằng Google.')
  const cookie = await openSession(env, id)
  const user = await userById(db, id)
  return json({ user: publicUser(user), progress: await loadServerProgress(db, user) }, 200, { 'Set-Cookie': cookie })
}, { guest: true })
