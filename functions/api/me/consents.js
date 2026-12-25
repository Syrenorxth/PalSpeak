// POST /api/me/consents: { kind: 'terms' | 'voice' | 'pronunciation', granted }. Ghi lại mỗi lần đồng ý hoặc rút lại.
// Đồng ý chia sẻ với nhà trường được ghi khi vào hoặc rời lớp (api/school/membership.js).
import { CONSENTS } from '../../../src/lib/consent.js'
import { ApiError } from '../../_lib/errors.js'
import { TERMS_VERSION, account, publicUser, userOf } from '../../_lib/users.js'

export const onRequestPost = account(async ({ user, input, env, db, request }) => {
  const version = { terms: TERMS_VERSION, voice: CONSENTS.voice.version, pronunciation: CONSENTS.pronunciation.version }[input.kind]
  if (!version || typeof input.granted !== 'boolean' || (input.kind === 'terms' && !input.granted)) throw new ApiError(400, 'invalid', 'Dữ liệu gửi lên không hợp lệ.')
  const log = db.prepare('INSERT INTO consents (user_id, kind, version, granted, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(user.id, input.kind, version, input.granted ? 1 : 0, Date.now())
  await db.batch(input.kind === 'terms' ? [log, db.prepare('UPDATE users SET terms_version = ?2 WHERE id = ?1').bind(user.id, version)] : [log])
  return { user: publicUser(await userOf(request, env)) }
})
