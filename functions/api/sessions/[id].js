// /api/sessions/<mã buổi>: xem chi tiết (GET) và gửi khảo sát sau buổi (PATCH). Chỉ tìm trong các buổi của chính mình.
import { ApiError } from '../../_lib/errors.js'
import { loadServerProgress } from '../../_lib/store.js'
import { account } from '../../_lib/users.js'

const missing = () => new ApiError(404, 'missing', 'Không tìm thấy buổi luyện này.')

export const onRequestGet = account(async ({ user, db, params }) => {
  const row = await db.prepare('SELECT p.summary, p.survey, a.data FROM practice_sessions p JOIN answers a ON a.user_id = p.user_id AND a.session_id = p.id WHERE p.user_id = ?1 AND p.id = ?2').bind(user.id, params.id).first()
  if (!row) throw missing()
  return { entry: { ...JSON.parse(row.summary), ...JSON.parse(row.data), ...(row.survey ? { survey: JSON.parse(row.survey) } : {}) } }
})

export const onRequestPatch = account(async ({ user, input, db, params }) => {
  const rating = (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null)
  const survey = { helpful: rating(input.survey?.helpful), realism: rating(input.survey?.realism), at: new Date().toISOString() }
  if (!survey.helpful && !survey.realism) throw new ApiError(400, 'invalid', 'Khảo sát chưa có câu trả lời.')
  const { meta } = await db.prepare("UPDATE practice_sessions SET survey = ?3 WHERE user_id = ?1 AND id = ?2 AND kind <> 'speaking'").bind(user.id, params.id, JSON.stringify(survey)).run()
  if (!meta.changes) throw missing()
  return { progress: await loadServerProgress(db, user) }
})
