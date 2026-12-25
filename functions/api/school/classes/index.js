// POST /api/school/classes: { name, size } tạo lớp và mã mời.
import { ApiError } from '../../../_lib/errors.js'
import { CODE_DAYS, newCode, readClass, schoolReport } from '../../../_lib/school.js'
import { account } from '../../../_lib/users.js'

export const onRequestPost = account(async ({ user, input, db }) => {
  const { name, size } = readClass(input)
  const count = await db.prepare('SELECT COUNT(*) AS n FROM classes WHERE school_id = ?1').bind(user.staff_school_id).first('n')
  if (count >= 200) throw new ApiError(400, 'invalid', 'Trường đã có 200 lớp. Hãy xóa bớt lớp cũ.')
  const now = Date.now()
  await db.prepare('INSERT INTO classes (id, school_id, name, size, code, code_expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(crypto.randomUUID(), user.staff_school_id, name, size, newCode(), now + CODE_DAYS * 86_400_000, now).run()
  return schoolReport(db, user.staff_school_id)
}, { role: 'school' })
