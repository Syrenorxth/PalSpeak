// POST /api/me/progress: { lesson: 1–3 } học xong một bài, { started: true } bắt đầu một buổi, { importDone: true } kết thúc nhập lịch sử cũ.
import { TOPICS } from '../../../src/data/content.js'
import { ApiError } from '../../_lib/errors.js'
import { loadServerProgress } from '../../_lib/store.js'
import { account } from '../../_lib/users.js'

export const onRequestPost = account(async ({ user, input, db }) => {
  if (TOPICS.some((t) => t.id === input.lesson)) {
    await db.prepare("UPDATE users SET lessons = json_set(lessons, '$.\"' || ?2 || '\"', json('true')) WHERE id = ?1").bind(user.id, String(input.lesson)).run()
  } else if (input.started === true) {
    await db.prepare('UPDATE users SET started = started + 1 WHERE id = ?1').bind(user.id).run()
  } else if (input.importDone === true) {
    await db.prepare('UPDATE users SET import_done = 1 WHERE id = ?1').bind(user.id).run()
  } else throw new ApiError(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')
  return { progress: await loadServerProgress(db, user) }
})
