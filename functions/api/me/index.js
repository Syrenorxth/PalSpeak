// /api/me: xem (GET), sửa hồ sơ (PATCH) và xóa tài khoản cùng toàn bộ dữ liệu (DELETE).
import { cleanText } from '../../../src/lib/text.js'
import { ApiError } from '../../_lib/errors.js'
import { json } from '../../_lib/http.js'
import { loadServerProgress } from '../../_lib/store.js'
import { TERMS_VERSION, account, closeSession, publicUser, readProfile, userOf } from '../../_lib/users.js'

export const onRequestGet = account(async ({ user, db }) => ({ user: publicUser(user), progress: await loadServerProgress(db, user) }))

export const onRequestPatch = account(async ({ user, input, env, db, request }) => {
  const name = cleanText(input.name).slice(0, 80) || user.name
  const onboarded = user.onboarded || input.onboarded === true ? 1 : 0
  if (input.onboarded === true && user.terms_version !== TERMS_VERSION) throw new ApiError(403, 'terms', 'Bạn cần đồng ý với điều khoản trước.')
  const profile = JSON.stringify(readProfile(JSON.parse(user.profile), input))
  await db.prepare('UPDATE users SET name = ?2, profile = ?3, onboarded = ?4 WHERE id = ?1').bind(user.id, name, profile, onboarded).run()
  return { user: publicUser(await userOf(request, env)) }
})

export const onRequestDelete = account(async ({ user, env, db, request }) => {
  const cookie = await closeSession(request, env)
  await db.prepare('DELETE FROM users WHERE id = ?1').bind(user.id).run() // các bảng khác tự xóa theo (ON DELETE CASCADE)
  return json({ ok: true }, 200, { 'Set-Cookie': cookie })
})
