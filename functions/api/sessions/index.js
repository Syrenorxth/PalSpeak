// /api/sessions: lưu một buổi luyện (POST) và xóa toàn bộ tiến độ (DELETE). Máy chủ tự tính điểm, xem _lib/store.js.
import { ApiError } from '../../_lib/errors.js'
import { loadServerProgress, saveSession } from '../../_lib/store.js'
import { TERMS_VERSION, account } from '../../_lib/users.js'

export const onRequestPost = account(async ({ user, input, db }) => {
  if (user.terms_version !== TERMS_VERSION) throw new ApiError(403, 'terms', 'Bạn cần đồng ý với điều khoản trước khi lưu buổi luyện.')
  await saveSession(db, user, input)
  return { progress: await loadServerProgress(db, user) }
})

export const onRequestDelete = account(async ({ user, db }) => {
  await db.batch([
    db.prepare('DELETE FROM practice_sessions WHERE user_id = ?1').bind(user.id),
    db.prepare("UPDATE users SET lessons = '{}', badges = '{}', started = 0 WHERE id = ?1").bind(user.id)
  ])
  return { progress: await loadServerProgress(db, user) }
})
