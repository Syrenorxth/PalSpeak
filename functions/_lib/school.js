// Số liệu cho nhà trường. File này chỉ đọc cột số của practice_sessions, không bao giờ đụng tới bảng answers.
// Chỉ tính buổi luyện SAU khi sinh viên đồng ý vào lớp, và bỏ buổi nhập từ trình duyệt.
import { metricsOf } from '../../src/lib/pilot.js'
import { cleanText } from '../../src/lib/text.js'
import { ApiError } from './errors.js'

const DAY = 86_400_000
const WEEKS = 8
export const CODE_DAYS = 60
export const MIN_GROUP = 5 // chỉ hiện kết quả khảo sát và chỉ số chung khi có ít nhất từng này sinh viên
export const SCHOOL_CONSENT_VERSION = 1

// Bỏ các ký tự dễ đọc nhầm (0/O, 1/I/L). 31^8 khả năng nên không dò được mã.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function newCode() {
  const out = []
  while (out.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && out.length < 8) out.push(LETTERS[b % 31])
  return `PS-${out.join('')}`
}

export function readClass(input, old = {}) {
  const name = input.name === undefined ? old.name : cleanText(input.name).slice(0, 80)
  const size = input.size === undefined ? old.size ?? 0 : Number(input.size)
  if (!name) throw new ApiError(400, 'invalid', 'Hãy nhập tên lớp.')
  if (!Number.isInteger(size) || size < 0 || size > 2000) throw new ApiError(400, 'invalid', 'Sĩ số cần là số nguyên từ 0 đến 2000.')
  return { name, size }
}

// Điều kiện chung: thành viên của lớp thuộc đúng trường này, buổi luyện sau khi vào lớp.
const MEMBERS = 'class_members m JOIN classes c ON c.id = m.class_id AND c.school_id = ?1 JOIN users u ON u.id = m.user_id'
const COUNTED = 'p.user_id = m.user_id AND p.imported = 0 AND p.answered = 1 AND p.created_at >= m.joined_at'
// Điểm chỉ lấy từ buổi do AI thật chấm. Buổi chấm bằng quy tắc (demo, AI mô phỏng) chỉ là ước tính và lách được bằng từ khóa,
// nên chỉ được đếm số buổi, không đưa vào điểm trung bình mà nhà trường dùng để tìm sinh viên cần hỗ trợ.
const AI = "p.kind <> 'speaking' AND p.mode = 'ai'"

export async function schoolReport(db, schoolId, now = Date.now()) {
  const since = now - WEEKS * 7 * DAY
  const [classes, students, weeks, modes, rows] = await db.batch([
    db.prepare('SELECT c.id, c.name, c.size, c.code, c.code_expires_at AS expiresAt FROM classes c WHERE c.school_id = ?1 ORDER BY c.created_at').bind(schoolId),
    db.prepare(
      `SELECT u.name, c.id AS classId, c.name AS className,
         SUM(CASE WHEN p.kind <> 'speaking' THEN 1 ELSE 0 END) AS sessions, SUM(CASE WHEN p.kind = 'speaking' THEN 1 ELSE 0 END) AS speaking,
         SUM(CASE WHEN ${AI} THEN 1 ELSE 0 END) AS scored,
         AVG(CASE WHEN ${AI} THEN p.avg END) AS avg, AVG(CASE WHEN ${AI} THEN p.relevance END) AS relevance,
         AVG(CASE WHEN ${AI} THEN p.clarity END) AS clarity, AVG(CASE WHEN ${AI} THEN p.structure END) AS structure,
         COUNT(DISTINCT p.topic_id) AS topics, MAX(p.created_at) AS last
       FROM ${MEMBERS} LEFT JOIN practice_sessions p ON ${COUNTED}
       GROUP BY u.id ORDER BY u.name`
    ).bind(schoolId),
    db.prepare(
      `SELECT CAST((p.created_at - ?2) / ${7 * DAY} AS INTEGER) AS week, COUNT(*) AS n FROM ${MEMBERS} JOIN practice_sessions p ON ${COUNTED}
       WHERE p.created_at >= ?2 GROUP BY week`
    ).bind(schoolId, since),
    db.prepare(`SELECT DISTINCT p.mode FROM ${MEMBERS} JOIN practice_sessions p ON ${COUNTED} WHERE p.kind <> 'speaking'`).bind(schoolId),
    db.prepare(
      `SELECT m.user_id AS id, u.started - m.started_before AS started, p.summary, p.survey FROM ${MEMBERS}
       LEFT JOIN practice_sessions p ON ${COUNTED} AND p.kind <> 'speaking' ORDER BY p.created_at DESC`
    ).bind(schoolId)
  ])

  const people = new Map()
  for (const r of rows.results) {
    if (!people.has(r.id)) people.set(r.id, { started: Math.max(0, r.started), history: [] })
    if (r.summary) people.get(r.id).history.push({ ...JSON.parse(r.summary), survey: r.survey ? JSON.parse(r.survey) : undefined })
  }
  return {
    classes: classes.results,
    // Không trả về email hay mã tài khoản: nhà trường không cần tới.
    students: students.results.map((s, i) => ({
      id: String(i), name: s.name, classId: s.classId, className: s.className, activated: true,
      sessions: s.sessions || 0, scored: s.scored || 0, speaking: s.speaking || 0, avg: s.avg,
      criteria: s.avg === null ? null : { relevance: s.relevance, clarity: s.clarity, structure: s.structure },
      topics: s.topics, lastActive: s.last === null ? null : Math.max(0, Math.floor((now - s.last) / DAY))
    })),
    weeks: Array.from({ length: WEEKS }, (_, i) => {
      const from = new Date(since + i * 7 * DAY + 7 * 3_600_000)
      return { label: `${from.getUTCDate()}/${from.getUTCMonth() + 1}`, value: weeks.results.find((w) => Math.min(w.week, WEEKS - 1) === i)?.n || 0 }
    }),
    modes: modes.results.map((m) => m.mode),
    pilot: people.size >= MIN_GROUP ? metricsOf([...people.values()]) : null,
    minGroup: MIN_GROUP
  }
}
