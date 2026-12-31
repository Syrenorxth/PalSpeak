// Tiến độ học tập của từng tài khoản, lưu trên trình duyệt (localStorage).
// Các hàm bên dưới đều là hàm thuần (nhận tiến độ cũ, trả về tiến độ mới),
// nên khi chuyển sang máy chủ thật chỉ cần thay loadProgress/saveProgress.
import { storage } from '../services/storage.js'
import { COMPANIES, TOPICS } from '../data/content.js'
import { averageOf } from './scoring.js'

const keyOf = (userId) => `palspeak:progress:${userId}`

const empty = () => ({ points: 0, lessons: {}, done: {}, history: [], speaking: [], presenter: false, started: 0, badges: {} })

export function loadProgress(userId) {
  if (!userId) return empty()
  const saved = storage.get(keyOf(userId), null)
  return saved ? { ...empty(), ...saved } : empty()
}

// Trả về false khi trình duyệt không lưu được (hết dung lượng, chặn lưu trữ).
export function saveProgress(userId, p) {
  return userId ? storage.set(keyOf(userId), p) : true
}

export function removeProgress(userId) {
  storage.remove(keyOf(userId))
}

export function resetProgress() {
  return empty()
}

export const doneKey = (companyId, topicId) => `${companyId}:${topicId}`

// Buổi phỏng vấn theo CV & JD không gắn với doanh nghiệp và chủ đề trong lộ trình.
export const isCvSession = (h) => h.kind === 'cv'

// Gom các lần luyện cùng một bài: cùng doanh nghiệp + chủ đề, hoặc cùng vị trí trong JD.
export const groupKey = (h) => (isCvSession(h) ? `cv:${h.cv.company}:${h.cv.role}` : doneKey(h.companyId, h.topicId))

// Cách chấm của một buổi: phiên bản quy tắc + demo/AI. Các buổi trước Phase 2 chưa ghi phiên bản, tính là 1.
export const scoringKey = (h) => `${h.result?.scoring?.version ?? 1}:${h.result?.scoring?.engine ?? h.mode}`

// Chỉ so sánh điểm giữa các lần luyện cùng một bài VÀ được chấm cùng một cách.
export const trendKey = (h) => `${groupKey(h)}|${scoringKey(h)}`

// Tên hiển thị của một buổi trong lịch sử.
export function sessionLabel(h) {
  if (isCvSession(h)) {
    const company = h.cv.company || 'Nhà tuyển dụng'
    return { company, topic: `CV & JD · ${h.cv.role}`, title: `${company} · ${h.cv.role}`, topicName: 'Phỏng vấn theo CV & JD' }
  }
  const company = COMPANIES.find((c) => c.id === h.companyId)?.name || h.companyId
  const topicName = TOPICS.find((t) => t.id === h.topicId)?.name || ''
  return { company, topic: `${h.topicId}. ${topicName}`, title: `${company} · Chủ đề ${h.topicId}`, topicName }
}

export function isCompanyUnlocked(p, company) {
  return p.presenter || p.points >= company.unlockPoints
}

export function isTopicUnlocked(p, companyId, topicId) {
  if (p.presenter || topicId === 1) return true
  return p.done[doneKey(companyId, topicId - 1)] !== undefined
}

// Điểm rèn luyện nhận được sau một buổi phỏng vấn.
export function pointsFor(avg, timeChallenge) {
  return Math.round(avg * 3) + (timeChallenge ? 5 : 0)
}

const answered = (a) => Boolean(a.answer?.trim())

// Điểm cho cả buổi: câu bỏ trống không có điểm, và chỉ thưởng thời gian khi trả lời đủ mọi câu.
export function pointsForResult(result, timeChallenge) {
  const { answers } = result
  if (!answers.some(answered)) return 0
  const total = answers.filter(answered).reduce((s, a) => s + averageOf(a), 0)
  return pointsFor(total / answers.length, timeChallenge && answers.every(answered))
}

// Buổi theo CV & JD: danh sách câu hỏi do trình duyệt gửi lên, mà quy tắc demo (và AI mô phỏng) chấm câu trả lời
// theo chính các câu hỏi đó, nên tự viết câu hỏi khớp câu trả lời là được điểm cao. Chỉ cộng điểm khi AI thật chấm.
export function pointsForSession(result, timeChallenge, cv) {
  return cv && result.mode !== 'ai' ? 0 : pointsForResult(result, timeChallenge)
}

export function completeLesson(p, topicId) {
  if (p.lessons[topicId]) return { progress: p, earned: 0 }
  return {
    progress: { ...p, points: p.points + 5, lessons: { ...p.lessons, [topicId]: true } },
    earned: 5
  }
}

// Đếm số buổi đã bắt đầu, để tính tỷ lệ hoàn thành (chỉ số H1 của MVP).
export function markStarted(p) {
  return { ...p, started: (p.started || 0) + 1 }
}

// s gồm id, thông tin buổi phỏng vấn và result (kết quả chấm đầy đủ để xem lại).
// Buổi theo CV & JD vẫn được cộng điểm nhưng không tính là đã qua chủ đề nào trong lộ trình.
export function recordSession(p, s) {
  const key = doneKey(s.companyId, s.topicId)
  const silent = s.result?.answers && !s.result.answers.some(answered) // bỏ trống cả buổi thì không mở chủ đề tiếp theo
  return {
    ...p,
    points: p.points + s.earned,
    done: isCvSession(s) || silent ? p.done : { ...p.done, [key]: Math.max(p.done[key] ?? 0, s.avg) },
    history: [{ at: new Date().toISOString(), ...s }, ...p.history].slice(0, 50)
  }
}

// Buổi luyện nói lưu riêng: không có điểm số, không cộng điểm rèn luyện, không ảnh hưởng tới lịch sử phỏng vấn.
export function recordSpeaking(p, s) {
  return { ...p, speaking: [{ at: new Date().toISOString(), ...s }, ...(p.speaking || [])].slice(0, 50) }
}

export function saveSurvey(p, sessionId, survey) {
  return {
    ...p,
    history: p.history.map((h) => (h.id === sessionId ? { ...h, survey: { ...survey, at: new Date().toISOString() } } : h))
  }
}

// ---------- Thống kê ----------
// Ngày theo giờ Việt Nam (UTC+7), để máy chủ và mọi thiết bị tính chuỗi ngày giống nhau.
const dayOf = (d) => Math.floor((new Date(d).getTime() + 7 * 3_600_000) / 86_400_000)

// Số ngày luyện liên tiếp tính đến hôm nay (hoặc hôm qua nếu hôm nay chưa luyện).
export function streakOf(history) {
  const days = new Set(history.map((h) => dayOf(h.at)))
  let day = dayOf(Date.now())
  if (!days.has(day)) day -= 1
  let n = 0
  while (days.has(day - n)) n += 1
  return n
}

export function statsOf(p) {
  const h = p.history
  const n = h.length
  const avgOf = (fn) => (n ? h.reduce((s, x) => s + fn(x), 0) / n : 0)
  const crit = (k) => avgOf((x) => x.result?.overall?.[k] ?? x.avg)
  return {
    sessions: n,
    avg: avgOf((x) => x.avg),
    best: n ? Math.max(...h.map((x) => x.avg)) : 0,
    streak: streakOf([...h, ...(p.speaking || [])]), // ngày nào có luyện, phỏng vấn hay luyện nói, đều tính
    criteria: { relevance: crit('relevance'), clarity: crit('clarity'), structure: crit('structure') }
  }
}

// Cấp độ theo điểm rèn luyện, mốc trùng với điểm mở khóa doanh nghiệp.
export const LEVELS = [
  { min: 0, name: 'Tân binh' },
  { min: 60, name: 'Ứng viên tiềm năng' },
  { min: 150, name: 'Ứng viên vững vàng' },
  { min: 300, name: 'Sẵn sàng đi làm' }
]

export function levelOf(points) {
  const i = LEVELS.findLastIndex((l) => points >= l.min)
  const next = LEVELS[i + 1]
  return {
    index: i,
    name: LEVELS[i].name,
    next: next || null,
    pct: next ? ((points - LEVELS[i].min) / (next.min - LEVELS[i].min)) * 100 : 100
  }
}
