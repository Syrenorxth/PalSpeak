// /api/school/classes/<mã>: sửa lớp hoặc đổi mã mời { newCode: true } (PATCH), xóa lớp (DELETE). Chỉ với lớp của trường mình.
import { ApiError } from '../../../_lib/errors.js'
import { CODE_DAYS, SCHOOL_CONSENT_VERSION, newCode, readClass, schoolReport } from '../../../_lib/school.js'
import { account } from '../../../_lib/users.js'

async function mine(db, user, id) {
  const found = await db.prepare('SELECT * FROM classes WHERE id = ?1 AND school_id = ?2').bind(id, user.staff_school_id).first()
  if (!found) throw new ApiError(404, 'missing', 'Không tìm thấy lớp này.')
  return found
}

export const onRequestPatch = account(async ({ user, input, db, params }) => {
  const old = await mine(db, user, params.id)
  const { name, size } = readClass(input, old)
  const fresh = input.newCode === true
  await db.prepare('UPDATE classes SET name = ?3, size = ?4, code = ?5, code_expires_at = ?6 WHERE id = ?1 AND school_id = ?2')
    .bind(old.id, user.staff_school_id, name, size, fresh ? newCode() : old.code, fresh ? Date.now() + CODE_DAYS * 86_400_000 : old.code_expires_at).run()
  return schoolReport(db, user.staff_school_id)
}, { role: 'school' })

export const onRequestDelete = account(async ({ user, db, params }) => {
  const old = await mine(db, user, params.id)
  await db.batch([
    db.prepare("INSERT INTO consents (user_id, kind, version, granted, detail, created_at) SELECT user_id, 'school', ?2, 0, ?3, ?4 FROM class_members WHERE class_id = ?1")
      .bind(old.id, SCHOOL_CONSENT_VERSION, `${old.name} (nhà trường xóa lớp)`, Date.now()),
    db.prepare('DELETE FROM classes WHERE id = ?1 AND school_id = ?2').bind(old.id, user.staff_school_id)
  ])
  return schoolReport(db, user.staff_school_id)
}, { role: 'school' })
