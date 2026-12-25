// GET /api/school: lớp, sinh viên và số liệu của đúng trường mà tài khoản này phụ trách.
import { schoolReport } from '../../_lib/school.js'
import { account } from '../../_lib/users.js'

export const onRequestGet = account(({ user, db }) => schoolReport(db, user.staff_school_id), { role: 'school' })
