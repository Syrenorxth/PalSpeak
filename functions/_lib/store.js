// Buổi luyện trên máy chủ. Điểm và phần thưởng luôn do máy chủ tính:
//   - buổi demo: chấm lại từ câu trả lời bằng đúng bộ quy tắc của app
//   - buổi AI: chỉ nhận kết quả khớp với biên nhận mà API chấm điểm đã cấp cho chính tài khoản này
//   - lịch sử nhập từ trình duyệt: đánh dấu imported, không đưa vào số liệu nhà trường, và điểm thưởng được chấm lại
//     bằng quy tắc demo (điểm cũ do trình duyệt tự khai nên không tin)
import { COMPANIES, PERSONAS, POSITIONS, QUESTIONS, SITUATION_CHANGES, TOPICS, careerById } from '../../src/data/content.js'
import { ACTIVITIES, findItem, isLevel } from '../../src/data/speaking.js'
import { awardBadges } from '../../src/lib/achievements.js'
import { resultFromTurns } from '../../src/lib/evaluation.js'
import { analyzeSpeaking } from '../../src/lib/fluency.js'
import { mockEvaluate } from '../../src/lib/mockEngine.js'
import { isCompanyUnlocked, isTopicUnlocked, pointsForResult, pointsForSession, resetProgress } from '../../src/lib/progress.js'
import { finalize } from '../../src/lib/scoring.js'
import { cleanList, cleanText } from '../../src/lib/text.js'
import { ApiError } from './errors.js'
import { sha256 } from './http.js'
import { readSetup, readTurns } from './interview.js'

const DAY = 86_400_000
export const HISTORY = 50
const invalid = (what) => new ApiError(400, 'invalid', `Dữ liệu buổi luyện không hợp lệ (${what}).`)
const text = (v, max) => cleanText(v).slice(0, max)
const list = (v) => (Array.isArray(v) ? v : [])

// ---------- Biên nhận kết quả AI ----------
// Không băm nội dung CV/JD: khi lưu lịch sử, trình duyệt không gửi lại phần đó.
function receiptText(userId, setup, turns, evaluation) {
  const custom = setup?.custom && { role: setup.custom.role, company: setup.custom.company, level: setup.custom.level, careerId: setup.custom.careerId, plan: setup.custom.plan }
  return JSON.stringify([userId, { ...setup, custom }, turns, evaluation])
}

export async function giveReceipt(env, user, setup, turns, evaluation) {
  if (!user) return
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ai_receipts WHERE user_id = ?1 AND expires_at < ?2').bind(user.id, now),
    env.DB.prepare('INSERT OR REPLACE INTO ai_receipts (hash, user_id, expires_at) VALUES (?1, ?2, ?3)').bind(await sha256(receiptText(user.id, setup, turns, evaluation)), user.id, now + 7 * DAY)
  ])
}

async function checkReceipt(db, user, setup, turns, evaluation) {
  const hash = await sha256(receiptText(user.id, setup, turns, evaluation))
  if (!(await db.prepare('SELECT 1 AS ok FROM ai_receipts WHERE hash = ?1 AND user_id = ?2').bind(hash, user.id).first('ok'))) {
    throw new ApiError(400, 'receipt', 'Kết quả này không phải do máy chủ chấm nên không lưu được.')
  }
}

// ---------- Tiến độ ----------
// Cùng hình dạng với tiến độ lưu trên trình duyệt (src/lib/progress.js). Lịch sử chỉ có số liệu tóm tắt; chi tiết lấy riêng từng buổi.
export async function loadServerProgress(db, user) {
  const q = (sql) => db.prepare(sql).bind(user.id)
  const [interviews, speaking, points, done, me] = await db.batch([
    q(`SELECT summary, survey FROM practice_sessions WHERE user_id = ?1 AND kind <> 'speaking' ORDER BY created_at DESC, rowid DESC LIMIT ${HISTORY}`),
    q(`SELECT summary FROM practice_sessions WHERE user_id = ?1 AND kind = 'speaking' ORDER BY created_at DESC, rowid DESC LIMIT ${HISTORY}`),
    q('SELECT COALESCE(SUM(earned), 0) AS total FROM practice_sessions WHERE user_id = ?1'),
    q("SELECT company_id, topic_id, MAX(avg) AS best FROM practice_sessions WHERE user_id = ?1 AND kind = 'interview' AND answered = 1 AND avg IS NOT NULL GROUP BY company_id, topic_id"),
    q('SELECT lessons, badges, started FROM users WHERE id = ?1')
  ])
  const { lessons, badges, started } = me.results[0]
  const doneLessons = JSON.parse(lessons)
  const progress = {
    ...resetProgress(),
    points: points.results[0].total + Object.keys(doneLessons).length * 5,
    lessons: doneLessons,
    done: Object.fromEntries(done.results.map((d) => [`${d.company_id}:${d.topic_id}`, d.best])),
    history: interviews.results.map((r) => ({ ...JSON.parse(r.summary), ...(r.survey ? { survey: JSON.parse(r.survey) } : {}) })),
    speaking: speaking.results.map((r) => JSON.parse(r.summary)),
    started,
    badges: JSON.parse(badges)
  }
  const { progress: awarded, newly } = awardBadges(progress)
  if (newly.length) await db.prepare('UPDATE users SET badges = ?2 WHERE id = ?1').bind(user.id, JSON.stringify(awarded.badges)).run()
  return awarded
}

// ---------- Dựng buổi luyện từ dữ liệu trình duyệt gửi lên ----------
// Buổi nằm trong hàng đợi khi mất mạng có thể tới muộn: nhận thời điểm trong vòng 7 ngày qua.
function timeOf(value, now, maxAge) {
  const at = Date.parse(value)
  return at > now - maxAge && at <= now + 60_000 ? Math.min(at, now) : now
}

const lite = ({ overall, scoring, mode }) => ({ overall, scoring, mode })

function cleanAnalysis(a, setup) {
  if (!a || typeof a !== 'object') return null
  const { custom } = setup
  return {
    role: custom.role, company: custom.company, careerId: custom.careerId, level: setup.position,
    match: Number.isFinite(a.match) ? Math.max(0, Math.min(100, Math.round(a.match))) : null,
    summary: text(a.summary, 1500), strengths: cleanList(a.strengths, 8), gaps: cleanList(a.gaps, 8),
    jdSummary: custom.jdSummary, cvSummary: custom.cvSummary, mode: ['ai', 'simulated'].includes(a.mode) ? a.mode : 'demo',
    plan: setup.plan, cvText: '', jdText: ''
  }
}

async function buildInterview(db, user, input) {
  const setup = readSetup(input.setup)
  const { plan, language, custom, persona, position } = setup
  const turns = readTurns(input.turns, plan)
  if (!turns.some((t) => t.who === 'candidate')) throw invalid('chưa có câu trả lời')
  const partsOf = (q) => turns.filter((t) => t.who === 'candidate' && t.q === q).map(({ text: said, timedOut, spoken }) => ({ text: said, timedOut, spoken }))
  let result
  if (input.evaluation) {
    await checkReceipt(db, user, input.setup, input.turns, input.evaluation)
    result = resultFromTurns(plan, turns, language, input.evaluation)
  } else {
    result = mockEvaluate({
      plan, answers: plan.map((_, i) => partsOf(i)), reverse: partsOf(plan.length)[0] || null,
      ctx: { language, companyId: setup.company?.id, careerId: setup.career.id, custom }
    })
  }
  const timeChallenge = input.timeChallenge === true
  if (!custom) {
    const progress = await loadServerProgress(db, user)
    if (!isCompanyUnlocked(progress, setup.company) || !isTopicUnlocked(progress, setup.company.id, setup.topic.id)) {
      throw new ApiError(403, 'locked', 'Bài này chưa được mở khóa nên buổi luyện không được lưu.')
    }
  }
  const analysis = custom && cleanAnalysis(input.analysis, setup)
  const entry = {
    ...(custom
      ? { kind: 'cv', cv: { role: custom.role, company: custom.company, careerId: custom.careerId, level: position, match: analysis?.match ?? null } }
      : { companyId: setup.company.id, topicId: setup.topic.id }),
    careerId: setup.career.id,
    position, personaId: persona.id, language, timeChallenge,
    spoken: result.answers.some((a) => a.spoken),
    mode: result.mode,
    avg: result.overall.avg,
    earned: pointsForSession(result, timeChallenge, Boolean(custom))
  }
  return { kind: custom ? 'cv' : 'interview', entry, result, detail: { result, ...(analysis ? { custom: analysis } : {}) } }
}

const NUMBER = (v) => (Number.isFinite(v) ? Math.max(1, Math.min(10, v)) : 1)

// Ngân hàng câu hỏi có sẵn, tra theo đúng câu chữ đã hỏi.
const BANK = [
  ...Object.entries(QUESTIONS).map(([id, q]) => ({ ...q, id })),
  ...SITUATION_CHANGES.map((q) => ({ ...q, kind: 'situation' }))
]

// Điểm trong lịch sử cũ do trình duyệt tự khai, nên không tin. Buổi theo lộ trình được chấm lại bằng quy tắc demo
// từ chính câu hỏi và câu trả lời. Không chấm lại được (buổi CV & JD, hoặc câu hỏi không còn trong ngân hàng) thì trả về null:
// buổi vẫn được giữ để xem lại, nhưng không có điểm thưởng và không mở chủ đề.
function rescoreImported(answers, company, language) {
  const plan = answers.map((a) => BANK.find((q) => q[language] === a.question))
  if (plan.includes(undefined)) return null
  return mockEvaluate({
    plan,
    answers: answers.map((a) => [{ text: a.answer, timedOut: a.timedOut, spoken: a.spoken }]),
    reverse: null,
    ctx: { language, companyId: company.id, careerId: company.career }
  })
}

// Lịch sử cũ trên trình duyệt: giữ nguyên để xem lại; điểm thưởng và điểm dùng để mở khóa lấy từ lần chấm lại.
function buildImported(raw) {
  const r = raw?.result
  if (!r || typeof r !== 'object' || !list(r.answers).length || r.answers.length > 10) throw invalid('buổi cũ')
  const cv = raw.kind === 'cv'
  const company = COMPANIES.find((c) => c.id === raw.companyId)
  if (!cv && (!company || !TOPICS.some((t) => t.id === raw.topicId))) throw invalid('buổi cũ')
  if (!Object.hasOwn(PERSONAS, raw.personaId)) throw invalid('buổi cũ')
  const mode = ['ai', 'simulated'].includes(raw.mode) ? raw.mode : 'demo'
  const answers = r.answers.map((a) => ({
    question: text(a?.question, 1000), answer: text(a?.answer, 6000), timedOut: a?.timedOut === true, spoken: a?.spoken === true,
    relevance: NUMBER(a?.relevance), clarity: NUMBER(a?.clarity), structure: NUMBER(a?.structure),
    strengths: cleanList(a?.strengths), improvements: cleanList(a?.improvements), better: text(a?.better, 2000), model: text(a?.model, 3000),
    sentenceIssues: list(a?.sentenceIssues).slice(0, 8).map((s) => ({ index: Number.isInteger(s?.index) ? s.index : -1, text: text(s?.text, 1000), issue: text(s?.issue, 500), fix: text(s?.fix, 1000) })).filter((s) => s.index >= 0)
  }))
  const result = finalize(answers, text(r.summary, 1500), mode)
  result.scoring = { version: Number.isInteger(r.scoring?.version) ? r.scoring.version : 1, engine: mode }
  result.reverse = r.reverse && typeof r.reverse === 'object' ? { text: text(r.reverse.text, 3000), spoken: r.reverse.spoken === true, timedOut: false } : null
  const timeChallenge = raw.timeChallenge === true
  const language = raw.language === 'vi' ? 'vi' : 'en'
  const rescored = cv ? null : rescoreImported(answers, company, language)
  const career = careerById(cv ? raw.cv?.careerId : company.career)
  const position = Object.hasOwn(POSITIONS, raw.position) ? raw.position : 'Intern'
  const entry = {
    ...(cv ? { kind: 'cv', cv: { role: text(raw.cv?.role, 120), company: text(raw.cv?.company, 120), careerId: career.id, level: position, match: null } } : { companyId: company.id, topicId: raw.topicId }),
    careerId: career.id, position, personaId: raw.personaId, language, timeChallenge,
    spoken: answers.some((a) => a.spoken), mode, avg: result.overall.avg,
    // Không kiểm tra được buổi cũ có thật sự bật giới hạn thời gian, nên không thưởng thêm.
    earned: rescored ? pointsForResult(rescored, false) : 0, imported: true
  }
  return { kind: cv ? 'cv' : 'interview', entry, result, detail: { result }, scores: rescored?.overall ?? null }
}

export function cleanSpeakingFeedback(data) {
  return {
    grammar: list(data?.grammar).slice(0, 8).map((g) => ({ text: text(g?.text, 600), issue: text(g?.issue, 400), fix: text(g?.fix, 600) })).filter((g) => g.text && g.issue),
    repeated: list(data?.vocabulary).slice(0, 8).map((v) => ({ word: text(v?.word, 80), suggest: text(v?.suggest, 200) })).filter((v) => v.word && v.suggest),
    strengths: cleanList(data?.strengths, 3), improvements: cleanList(data?.improvements, 3), sample: text(data?.sample, 900)
  }
}

async function buildSpeaking(db, user, input) {
  const { activity } = input
  if (!Object.hasOwn(ACTIVITIES, activity)) throw invalid('hoạt động')
  const item = findItem(activity, input.itemId)
  const level = item?.level || input.level
  if (!item || !isLevel(level) || list(input.turns).length > 30) throw invalid('bài luyện')
  const turns = list(input.turns).map((t) => {
    if (!t || !['partner', 'me'].includes(t.who) || typeof t.text !== 'string') throw invalid('hội thoại')
    return { who: t.who, text: t.text.slice(0, 3000), ...(t.who === 'me' ? { spoken: t.spoken === true, seconds: Number.isFinite(t.seconds) ? Math.max(0, Math.min(600, t.seconds)) : 0, ...(Number.isInteger(t.heard) && t.heard > 0 ? { heard: t.heard } : {}) } : {}) }
  })
  if (!turns.some((t) => t.who === 'me' && t.text.trim())) throw invalid('chưa có lời nói')
  let result = analyzeSpeaking({ activity, item, turns })
  if (input.evaluation && activity !== 'shadowing') {
    if (!input.imported) await checkReceipt(db, user, { activity, itemId: input.itemId, level: input.level }, input.turns.map(({ who, text: said }) => ({ who, text: said })), input.evaluation)
    const { repeated, ...feedback } = cleanSpeakingFeedback(input.evaluation)
    result = { ...result, ...feedback, vocabulary: { ...result.vocabulary, repeated }, scoring: { ...result.scoring, engine: input.evaluation.simulated === false ? 'ai' : 'simulated' } }
  }
  const entry = { activity, itemId: item.id, level }
  const short = { words: result.words, seconds: result.seconds, pace: result.pace, scoring: result.scoring, ...(result.shadow ? { shadow: { percent: result.shadow.percent } } : {}) }
  return { kind: 'speaking', entry, short, result: { mode: result.scoring.engine }, detail: { turns, result } }
}

const MAX_IMPORT = 120

export async function saveSession(db, user, input) {
  if (!/^[a-z0-9-]{8,64}$/i.test(input.id)) throw invalid('mã buổi')
  if (input.imported && user.import_done) throw new ApiError(409, 'imported', 'Tài khoản này đã nhập lịch sử cũ rồi.')
  // Trình duyệt gửi lại vì chưa nhận được trả lời: buổi đã có thì coi như xong.
  if (await db.prepare('SELECT 1 AS ok FROM practice_sessions WHERE user_id = ?1 AND id = ?2').bind(user.id, input.id).first('ok')) return
  if (input.imported && (await db.prepare('SELECT COUNT(*) AS n FROM practice_sessions WHERE user_id = ?1 AND imported = 1').bind(user.id).first('n')) >= MAX_IMPORT) throw invalid('quá nhiều buổi cũ')

  const built = input.kind === 'speaking' ? await buildSpeaking(db, user, input) : input.imported ? buildImported(input.entry) : await buildInterview(db, user, input)
  const now = Date.now()
  const at = timeOf(input.at, now, input.imported ? 5 * 365 * DAY : 7 * DAY)
  const { kind, entry, result, detail, short } = built
  const summary = { id: input.id, at: new Date(at).toISOString(), ...entry, result: short || lite(result), ...(input.imported ? { imported: true } : {}) }
  // Cột điểm dùng để mở khóa chủ đề. Với buổi nhập là điểm chấm lại (null nếu không chấm lại được), không phải điểm trình duyệt khai.
  const o = 'scores' in built ? built.scores : result.overall
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO practice_sessions (user_id, id, kind, created_at, company_id, topic_id, mode, avg, relevance, clarity, structure, earned, answered, imported, summary)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`
    ).bind(
      user.id, input.id, kind, at, entry.companyId ?? null, entry.topicId ?? null, result.mode, o?.avg ?? null, o?.relevance ?? null, o?.clarity ?? null, o?.structure ?? null,
      entry.earned ?? 0, result.answers && !result.answers.some((a) => a.answer.trim()) ? 0 : 1, input.imported ? 1 : 0, JSON.stringify(summary)
    ),
    db.prepare('INSERT OR IGNORE INTO answers (user_id, session_id, data) VALUES (?1, ?2, ?3)').bind(user.id, input.id, JSON.stringify(detail))
  ])
}
