// Đọc và kiểm tra dữ liệu buổi phỏng vấn do trình duyệt gửi lên. Trình duyệt chỉ gửi lựa chọn và câu trả lời;
// câu hỏi có sẵn, vai người phỏng vấn, doanh nghiệp... luôn lấy từ content.js ở máy chủ.
import { COMPANIES, PERSONAS, POSITIONS, QUESTIONS, SITUATION_CHANGES, TOPICS, careerById, stageIds, stageName } from '../../src/data/content.js'
import { MAX_QUESTIONS, cleanQuestion } from '../../src/lib/cvRules.js'
import { cleanText } from '../../src/lib/text.js'
import { ApiError } from './errors.js'

export const MAX_ANSWER = 6000 // ký tự mỗi lượt trả lời gửi cho AI
const MAX_TURNS = 80

const invalid = (what) => new ApiError(400, 'invalid', `Dữ liệu buổi phỏng vấn không hợp lệ (${what}).`)
const oneOf = (list, id, what) => {
  const found = list.find((x) => x.id === id)
  if (!found) throw invalid(what)
  return found
}

// Buổi theo lộ trình: trình duyệt gửi mã câu hỏi đã chọn, máy chủ kiểm tra mã đó đúng chủ đề và ngành.
function standardPlan(topic, careerId, ids) {
  const size = topic.stages.length + (topic.situationChange ? 1 : 0)
  if (!Array.isArray(ids) || ids.length !== size) throw invalid('danh sách câu hỏi')
  const plan = topic.stages.map((stage, i) => {
    if (!stageIds(stage, careerId).includes(ids[i])) throw invalid('danh sách câu hỏi')
    return { ...QUESTIONS[ids[i]], id: ids[i], stage: stageName(stage, careerId), bridge: stage.bridge }
  })
  if (topic.situationChange) plan.push({ ...oneOf(SITUATION_CHANGES, ids[size - 1], 'danh sách câu hỏi'), kind: 'situation', stage: 'Tình huống thay đổi' })
  return plan
}

export function readSetup(raw) {
  if (!raw || typeof raw !== 'object') throw invalid('thiết lập')
  const persona = Object.hasOwn(PERSONAS, raw.personaId) ? PERSONAS[raw.personaId] : null
  if (!persona) throw invalid('người phỏng vấn')
  const language = raw.language === 'en' ? 'en' : 'vi'

  if (raw.custom) {
    const c = raw.custom
    const plan = (Array.isArray(c.plan) ? c.plan : []).map(cleanQuestion)
    if (!plan.length || plan.length > MAX_QUESTIONS || plan.includes(null)) throw invalid('danh sách câu hỏi')
    const text = (v, max) => cleanText(v).slice(0, max)
    return {
      persona, language, plan,
      career: careerById(c.careerId),
      position: c.level === 'Intern' ? 'Intern' : 'Fresher',
      custom: {
        role: text(c.role, 120), company: text(c.company, 120), careerId: careerById(c.careerId).id,
        jdSummary: text(c.jdSummary, 1500), cvSummary: text(c.cvSummary, 1500), jdText: text(c.jdText, 2500), cvText: text(c.cvText, 2500)
      }
    }
  }

  const company = oneOf(COMPANIES, raw.companyId, 'doanh nghiệp')
  const topic = oneOf(TOPICS, raw.topicId, 'chủ đề')
  if (!Object.hasOwn(POSITIONS, raw.position)) throw invalid('vị trí')
  return {
    persona, language, company, topic,
    career: careerById(company.career),
    position: raw.position,
    plan: standardPlan(topic, company.career, raw.plan)
  }
}

// turns: hội thoại từ đầu buổi, mỗi lượt { who: 'interviewer' | 'candidate', q, text, timedOut, spoken }.
// q là chỉ số câu chính (từ 0); q = plan.length là lượt "Bạn có câu hỏi nào không?" ở cuối buổi.
export function readTurns(raw, plan) {
  if (!Array.isArray(raw) || raw.length > MAX_TURNS) throw invalid('hội thoại')
  let last = 0
  return raw.map((t) => {
    if (!t || !['interviewer', 'candidate'].includes(t.who) || typeof t.text !== 'string') throw invalid('hội thoại')
    if (!Number.isInteger(t.q) || t.q < last || t.q > plan.length) throw invalid('thứ tự câu hỏi')
    last = t.q
    return { who: t.who, q: t.q, text: t.text.slice(0, MAX_ANSWER), timedOut: t.timedOut === true, spoken: t.spoken === true }
  })
}

export const partsOf = (turns, q) => turns.filter((t) => t.who === 'candidate' && t.q === q)
export const answerOf = (turns, q) => partsOf(turns, q).map((t) => t.text.trim()).filter(Boolean).join(' ')

// Máy chủ tự tính buổi phỏng vấn đang ở đâu từ hội thoại, không tin số thứ tự do AI hay trình duyệt báo.
export function stateOf(turns, plan) {
  if (!turns.length) return { step: 'start', index: 0 }
  const last = turns[turns.length - 1]
  if (last.who !== 'candidate') throw invalid('hội thoại')
  const index = last.q
  if (index === plan.length) return { step: 'close', index }
  const asked = turns.filter((t) => t.who === 'interviewer' && t.q === index).length
  // Mỗi câu chính được đào sâu tối đa một lần, và không đào sâu khi đã hết giờ.
  return { step: 'answer', index, mayFollowUp: asked < 2 && !last.timedOut }
}
