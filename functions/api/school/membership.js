// /api/school/membership: { code } xem mã thuộc lớp nào; { code, agree: true } đồng ý chia sẻ số liệu và vào lớp (POST); rời lớp (DELETE).
import { cleanText } from '../../../src/lib/text.js'
import { ApiError } from '../../_lib/errors.js'
import { hitMemory, tooFast } from '../../_lib/http.js'
import { SCHOOL_CONSENT_VERSION } from '../../_lib/school.js'
import { TERMS_VERSION, account, publicUser, userOf } from '../../_lib/users.js'

const log = (db, user, granted, detail) =>
  db.prepare("INSERT INTO consents (user_id, kind, version, granted, detail, created_at) VALUES (?1, 'school', ?2, ?3, ?4, ?5)").bind(user.id, SCHOOL_CONSENT_VERSION, granted, detail, Date.now())

export const onRequestPost = account(async ({ user, input, env, db, request }) => {
  if (user.staff_school_id) throw new ApiError(403, 'role', 'Tài khoản nhà trường không vào lớp với vai trò sinh viên.')
  if (user.terms_version !== TERMS_VERSION) throw new ApiError(403, 'terms', 'Bạn cần đồng ý với điều khoản trước.')
  if (hitMemory(`code:${user.id}`, 60_000, Date.now()) > 10) throw tooFast()
  const code = cleanText(input.code).toUpperCase().slice(0, 20)
  const found = await db.prepare('SELECT c.id, c.name, s.name AS school FROM classes c JOIN schools s ON s.id = c.school_id WHERE c.code = ?1 AND c.code_expires_at > ?2').bind(code, Date.now()).first()
  if (!found) throw new ApiError(404, 'code', 'Mã lớp không đúng hoặc đã hết hạn. Hãy hỏi lại nhà trường.')
  if (input.agree !== true) return { class: { name: found.name, school: found.school } }
  if (user.class_id !== found.id) {
    await db.batch([
      ...(user.class_id ? [log(db, user, 0, `${user.class_name} · ${user.class_school}`)] : []),
      log(db, user, 1, `${found.name} · ${found.school}`),
      db.prepare('INSERT OR REPLACE INTO class_members (user_id, class_id, joined_at, started_before) SELECT id, ?2, ?3, started FROM users WHERE id = ?1').bind(user.id, found.id, Date.now())
    ])
  }
  return { user: publicUser(await userOf(request, env)) }
})

export const onRequestDelete = account(async ({ user, env, db, request }) => {
  if (user.class_id) {
    await db.batch([
      log(db, user, 0, `${user.class_name} · ${user.class_school}`),
      db.prepare('DELETE FROM class_members WHERE user_id = ?1').bind(user.id)
    ])
  }
  return { user: publicUser(await userOf(request, env)) }
})
