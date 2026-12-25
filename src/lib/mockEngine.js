// "Chế độ demo": người phỏng vấn theo kịch bản, chấm điểm theo quy tắc (src/lib/scoring.js).
// Dùng khi chưa cấu hình API key, hoặc khi cần trình chiếu không có mạng.
import { QUESTIONS, SITUATION_CHANGES, PERSONAS, TOPICS, COMPANIES, REVERSE_QUESTION, careerOf, stageIds, stageName, modelAnswerFor } from '../data/content.js'
import { EXAMPLE_WORDS, PREVENT_WORDS, RESULT_WORDS, analyzeSentences, finalize, scoreAnswer } from './scoring.js'
import { countWords, hasAny } from './text.js'

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]

export const FOLLOW_UPS = {
  specific: {
    vi: 'Bạn có thể nói cụ thể hơn không? Chính bạn đã làm phần nào?',
    en: 'Could you be more specific? What exactly did you do yourself?'
  },
  result: {
    vi: 'Kết quả cuối cùng ra sao? Có con số hay minh chứng cụ thể nào không?',
    en: 'What was the final result? Any numbers or concrete evidence?'
  },
  example: {
    vi: 'Em lấy một ví dụ cụ thể từ dự án em đã làm được không?',
    en: 'Can you give a concrete example from a project you worked on?'
  },
  prevent: {
    vi: 'Sau khi xử lý xong, em làm gì để lỗi đó không lặp lại?',
    en: 'And afterwards, how would you make sure it does not happen again?'
  },
  shorten: {
    vi: 'Em tóm lại ý chính trong hai câu giúp chị.',
    en: 'Please sum up your main point in two sentences.'
  }
}

export const CLOSING = {
  vi: 'Cảm ơn bạn. Công ty sẽ liên hệ với bạn về các bước tiếp theo. Nhận xét chi tiết sẽ hiện ngay sau đây.',
  en: 'Thank you. We will contact you about the next steps. Your detailed feedback is coming up next.'
}

// Lập danh sách câu hỏi chính theo trình tự của chủ đề và ngành: mỗi bước chọn một câu,
// tình huống thay đổi (nếu có) luôn ở cuối. Dùng chung cho chế độ demo và AI thật.
export function buildPlan(topicId, careerId) {
  const topic = TOPICS.find((t) => t.id === topicId)
  const plan = topic.stages.map((stage) => {
    const id = pick(stageIds(stage, careerId))
    return { ...QUESTIONS[id], id, stage: stageName(stage, careerId), bridge: stage.bridge }
  })
  if (topic.situationChange) {
    plan.push({
      ...pick(SITUATION_CHANGES),
      kind: 'situation',
      stage: 'Tình huống thay đổi',
      bridge: { vi: 'Câu cuối cùng.', en: 'One last question.' }
    })
  }
  return plan
}

export function createMockSession(ctx) {
  const plan = ctx.custom ? ctx.custom.plan : buildPlan(ctx.topicId, ctx.careerId || careerOf(ctx.companyId))
  return { ctx, plan, index: 0, followUpAsked: false, reverseAsked: false, reverse: null, answers: plan.map(() => []) }
}

// Lý do cần hỏi đào sâu (khóa của FOLLOW_UPS), hoặc null.
export function followUpReason(q, answer, persona) {
  const n = countWords(answer)
  if (n < 25) return 'specific'
  if (persona === 'manager' && n > 150) return 'shorten'
  if (q.kind === 'tech' && PERSONAS[persona]?.specialist && !hasAny(answer, EXAMPLE_WORDS)) return 'example'
  if (q.kind === 'incident') return hasAny(answer, PREVENT_WORDS) ? null : 'prevent'
  if (q.kind !== 'tech' && !hasAny(answer, RESULT_WORDS) && !answer.includes('%')) return 'result'
  return null
}

const questionMessage = (q, lang) => ({
  role: 'interviewer',
  kind: q.kind === 'situation' ? 'situation' : 'question',
  text: q[lang],
  ask: true
})

// Trả về danh sách tin nhắn mở đầu.
export function mockStart(session) {
  const lang = session.ctx.language
  const persona = PERSONAS[session.ctx.personaId]
  const q = session.plan[0]
  const intro = q.bridge ? `${persona.intro[lang]} ${q.bridge[lang]}` : persona.intro[lang]
  return [
    { role: 'interviewer', kind: 'intro', text: intro },
    questionMessage(q, lang)
  ]
}

// Nhận câu trả lời, trả về { messages, done }.
export function mockReply(session, answer, timedOut, spoken = false) {
  const lang = session.ctx.language
  const persona = PERSONAS[session.ctx.personaId]

  // Ứng viên vừa trả lời câu "Bạn có câu hỏi nào không?" → kết thúc buổi phỏng vấn.
  if (session.reverseAsked) {
    session.reverse = { text: answer, timedOut, spoken }
    return { done: true, messages: [{ role: 'interviewer', kind: 'closing', text: CLOSING[lang] }] }
  }

  session.answers[session.index].push({ text: answer, timedOut, spoken })

  if (!session.followUpAsked && !timedOut) {
    const reason = followUpReason(session.plan[session.index], answer, session.ctx.personaId)
    if (reason) {
      session.followUpAsked = true
      return { done: false, messages: [{ role: 'interviewer', kind: 'followup', text: FOLLOW_UPS[reason][lang], ask: true }] }
    }
  }

  session.index += 1
  session.followUpAsked = false
  const ack = pick(persona.ack[lang])

  // Hết câu hỏi chính → mời ứng viên hỏi lại, như cuối một buổi phỏng vấn thật.
  if (session.index >= session.plan.length) {
    session.reverseAsked = true
    return {
      done: false,
      messages: [{ role: 'interviewer', kind: 'reverse', text: `${ack} ${REVERSE_QUESTION[lang]}`, ask: true }]
    }
  }

  const q = session.plan[session.index]
  return {
    done: false,
    messages: [
      { role: 'interviewer', kind: 'ack', text: q.bridge ? `${ack} ${q.bridge[lang]}` : ack },
      questionMessage(q, lang)
    ]
  }
}

export function mockEvaluate(session) {
  const lang = session.ctx.language
  const answers = session.plan.map((q, i) => {
    const parts = session.answers[i]
    const text = parts.map((p) => p.text).join(' ')
    const timedOut = parts.some((p) => p.timedOut)
    const spoken = parts.some((p) => p.spoken)
    const companyName = session.ctx.custom?.company || COMPANIES.find((c) => c.id === session.ctx.companyId)?.name || ''
    // Câu hỏi tạo từ CV và JD không có trong ngân hàng câu hỏi nên mang theo câu trả lời mẫu riêng.
    const model = q.model ? q.model[lang] : modelAnswerFor(q.id, session.ctx.careerId || careerOf(session.ctx.companyId), lang, companyName)
    return {
      question: q[lang],
      answer: text,
      timedOut,
      spoken,
      better: q.outline,
      model,
      sentenceIssues: analyzeSentences(q, text, lang),
      ...scoreAnswer(q, text, timedOut, lang, session.ctx.custom)
    }
  })
  const result = finalize(answers, null, 'demo')
  result.reverse = session.reverse
  return result
}
