// Buổi phỏng vấn với AI. Trình duyệt chỉ giữ hội thoại và gửi lên máy chủ;
// lời nhắc, thứ tự câu hỏi và việc kiểm tra kết quả của AI nằm ở functions/api/interview.
import { careerOf } from '../data/content.js'
import { postApi } from './aiClient.js'
import { assembleResult, readResults } from './evaluation.js'
import { buildPlan } from './mockEngine.js'

// turns: { who: 'interviewer' | 'candidate', q: chỉ số câu chính, kind, text, timedOut, spoken }
export function createAiSession(ctx) {
  const plan = ctx.custom ? ctx.custom.plan : buildPlan(ctx.topicId, ctx.careerId || careerOf(ctx.companyId))
  return { ctx, plan, turns: [], index: 0, simulated: null }
}

// Phần gửi lên máy chủ: chỉ lựa chọn của người học và hội thoại.
function requestOf({ ctx, plan }, turns) {
  const { companyId, topicId, personaId, language, position, custom } = ctx
  const setup = custom
    ? {
        personaId, language,
        custom: {
          role: custom.role, company: custom.company, level: custom.level, careerId: custom.careerId,
          jdSummary: custom.jdSummary, cvSummary: custom.cvSummary, jdText: custom.jdText, cvText: custom.cvText, plan
        }
      }
    : { companyId, topicId, personaId, language, position, plan: plan.map((q) => q.id) }
  return { setup, turns }
}

const saidIn = (session, q) => session.turns.filter((t) => t.who === 'candidate' && t.q === q).map(({ text, timedOut, spoken }) => ({ text, timedOut, spoken }))

// Chỉ ghi vào session sau khi máy chủ trả lời hợp lệ, nên khi lỗi có thể gọi lại y nguyên.
async function advance(session, turns, signal) {
  const data = await postApi('interview/reply', requestOf(session, turns), signal)
  const messages = Array.isArray(data.messages) ? data.messages.filter((m) => m?.role === 'interviewer' && typeof m.text === 'string' && m.text) : []
  const done = data.done === true
  if (!messages.length || !Number.isInteger(data.index) || data.index < 0 || data.index > session.plan.length || !(done || messages.some((m) => m.ask))) {
    throw new Error('Máy chủ AI trả về dữ liệu không đọc được.')
  }
  // Một lượt của người phỏng vấn (lời dẫn + câu hỏi) là một dòng hội thoại.
  const text = messages.map((m) => m.text).join(' ')
  session.turns = [...turns, { who: 'interviewer', q: data.index, kind: messages[messages.length - 1].kind, text }]
  session.index = data.index
  session.simulated = data.simulated === true
  return { done, messages }
}

export async function aiStart(session, signal) {
  return (await advance(session, [], signal)).messages
}

export function aiReply(session, text, timedOut, spoken = false, signal) {
  return advance(session, [...session.turns, { who: 'candidate', q: session.index, text, timedOut, spoken }], signal)
}

export async function aiEvaluate(session, signal) {
  const { plan, turns, ctx } = session
  const lang = ctx.language === 'en' ? 'en' : 'vi'
  // Bản nháp cũ (trước Phase 2) có thể thiếu câu mà AI đã bỏ qua: không chấm câu chưa từng được hỏi.
  const asked = plan.map((_, i) => i).filter((i) => turns.some((t) => t.who === 'interviewer' && t.q === i))
  const data = await postApi('interview/evaluate', requestOf(session, turns), signal)
  const all = readResults(data, asked)
  const questions = asked.map((i) => ({ question: plan[i][lang], outline: plan[i].outline, parts: saidIn(session, i) }))
  const results = new Map(asked.map((i, k) => [k, all.get(i)]).filter(([, r]) => r))
  const result = assembleResult(questions, results, data.summary, data.simulated === true ? 'simulated' : 'ai')
  result.reverse = saidIn(session, plan.length)[0] || null
  return result
}

// Bản nháp lưu trên trình duyệt. Nội dung CV/JD nằm trong ctx, không lưu ở đây.
export function packAiSession({ ctx: _ctx, ...rest }) {
  return rest
}

export function unpackAiSession(ctx, saved) {
  // Trước Phase 2, turns là số lượt đã gọi AI chứ không phải hội thoại.
  return Array.isArray(saved.turns) ? { ...saved, ctx } : { ctx, ...fromOldDraft(saved, ctx.language === 'en' ? 'en' : 'vi') }
}

// Bản nháp của phiên bản trước lưu câu trả lời theo từng câu, chưa có turns. Dựng lại để không mất buổi đang dở.
function fromOldDraft({ plan, answers, index, reverseAsked, reverse }, lang) {
  const turns = []
  const ask = (q, kind, text) => turns.push({ who: 'interviewer', q, kind, text })
  for (let q = 0; q <= index; q++) {
    if (q < index && !answers[q].length) continue
    ask(q, 'question', plan[q][lang])
    answers[q].forEach((a, k) => {
      turns.push({ who: 'candidate', q, ...a })
      const waiting = q === index && !reverseAsked && k === answers[q].length - 1
      if (k < answers[q].length - 1 || waiting) ask(q, 'followup', lang === 'en' ? '(Follow-up question)' : '(Câu hỏi đào sâu)')
    })
  }
  if (reverseAsked) {
    ask(plan.length, 'reverse', lang === 'en' ? '(Any questions for us?)' : '(Bạn có câu hỏi nào không?)')
    if (reverse) turns.push({ who: 'candidate', q: plan.length, ...reverse })
  }
  return { plan, turns, index: reverseAsked ? plan.length : index, simulated: null }
}

// Chuyển buổi đang dở sang chế độ demo, giữ nguyên câu hỏi và mọi câu đã trả lời.
export function toDemoSession(session) {
  const { ctx, plan, index } = session
  const reverseAsked = index === plan.length
  const answers = plan.map((_, i) => saidIn(session, i))
  return {
    ctx, plan, answers, reverseAsked,
    index,
    reverse: saidIn(session, plan.length)[0] || null,
    followUpAsked: !reverseAsked && answers[index].length > 0
  }
}
