// GET /api/me/export: toàn bộ dữ liệu máy chủ đang giữ về tài khoản này.
import { account, publicUser } from '../../_lib/users.js'

export const onRequestGet = account(async ({ user, db }) => {
  const rows = async (sql) => (await db.prepare(sql).bind(user.id).all()).results
  const [sessions, consents, usage, membership, logins, receipts, passwords] = await Promise.all([
    rows('SELECT p.kind, p.imported, p.summary, p.survey, a.data FROM practice_sessions p LEFT JOIN answers a ON a.user_id = p.user_id AND a.session_id = p.id WHERE p.user_id = ?1 ORDER BY p.created_at DESC'),
    rows('SELECT kind, version, granted, detail, created_at FROM consents WHERE user_id = ?1 ORDER BY id'),
    rows('SELECT day, kind, amount FROM ai_usage WHERE user_id = ?1 ORDER BY day'),
    rows('SELECT c.name, c.code, m.joined_at FROM class_members m JOIN classes c ON c.id = m.class_id WHERE m.user_id = ?1'),
    rows('SELECT created_at, expires_at FROM auth_sessions WHERE user_id = ?1'),
    rows('SELECT expires_at FROM ai_receipts WHERE user_id = ?1'),
    rows('SELECT updated_at FROM password_logins WHERE user_id = ?1') // không đưa ra mã băm
  ])
  return {
    exportedAt: new Date().toISOString(),
    user: { ...publicUser(user), googleId: user.google_sub.startsWith('password:') ? null : user.google_sub },
    lessons: JSON.parse(user.lessons), badges: JSON.parse(user.badges), started: user.started,
    sessions: sessions.map((s) => ({ kind: s.kind, imported: Boolean(s.imported), ...JSON.parse(s.summary), survey: s.survey && JSON.parse(s.survey), detail: s.data && JSON.parse(s.data) })),
    consents, usage, membership, logins, receipts, passwords
  }
})
