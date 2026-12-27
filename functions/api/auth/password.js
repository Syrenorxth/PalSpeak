// POST /api/auth/password: { key }. Đặt hoặc đổi mật khẩu của tài khoản đang đăng nhập, rồi đóng phiên trên các thiết bị khác.
// Phải vừa đăng nhập (bằng Google hoặc mật khẩu cũ): người mượn máy đang mở sẵn không đổi được mật khẩu.
import { ApiError } from '../../_lib/errors.js'
import { json } from '../../_lib/http.js'
import { newHash, readKey } from '../../_lib/password.js'
import { account, openSession, publicUser, userById } from '../../_lib/users.js'

const RECENT = 15 * 60_000

export const onRequestPost = account(async ({ user, input, env, db }) => {
  const key = readKey(input.key)
  if (Date.now() - user.session_at > RECENT) throw new ApiError(403, 'recent', 'Để an toàn, hãy đăng xuất, đăng nhập lại rồi đặt mật khẩu trong vòng 15 phút.')
  const { salt, hash } = await newHash(key)
  await db.batch([
    db.prepare('INSERT INTO password_logins (user_id, salt, hash, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(user_id) DO UPDATE SET salt = ?2, hash = ?3, updated_at = ?4').bind(user.id, salt, hash, Date.now()),
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?1').bind(user.id)
  ])
  return json({ user: publicUser(await userById(db, user.id)) }, 200, { 'Set-Cookie': await openSession(env, user.id) })
})
