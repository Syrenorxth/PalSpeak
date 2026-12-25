// POST /api/auth/logout: đóng phiên hiện tại; gửi { all: true } để đóng phiên trên mọi thiết bị.
import { json } from '../../_lib/http.js'
import { account, closeSession } from '../../_lib/users.js'

export const onRequestPost = account(async ({ user, input, env, db, request }) => {
  if (user && input.all === true) await db.prepare('DELETE FROM auth_sessions WHERE user_id = ?1').bind(user.id).run()
  return json({ ok: true }, 200, { 'Set-Cookie': await closeSession(request, env) })
}, { guest: true })
