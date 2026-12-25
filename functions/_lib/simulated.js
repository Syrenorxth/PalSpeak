// AI MÔ PHỎNG: đóng giả nhà cung cấp AI để phát triển, kiểm thử và trình bày khi chưa có API key.
// Không phải AI: câu nói soạn sẵn, điểm tính bằng quy tắc của chế độ demo. App luôn ghi nhãn "điểm ước tính".
// Trả về chuỗi JSON giống AI thật để đi qua đúng các bước kiểm tra của máy chủ.
import { careerOf, modelAnswerFor } from '../../src/data/content.js'
import { demoAnalyze } from '../../src/lib/cvRules.js'
import { CLOSING, FOLLOW_UPS, followUpReason } from '../../src/lib/mockEngine.js'
import { FREE_CLOSING, turnsOf } from '../../src/data/speaking.js'
import { analyzeSpeaking } from '../../src/lib/fluency.js'
import { analyzeSentences, scoreAnswer } from '../../src/lib/scoring.js'
import { answerOf, partsOf } from './interview.js'

const FREE_LINES = [
  'That sounds interesting! Can you tell me more about it?', 'I see. How did you feel about that?', 'Why is that important to you?',
  'What would you like to do next?', 'Do your friends think the same way?'
]

const TASKS = {
  reply({ setup, turns, state }) {
    const { persona, plan, language } = setup
    if (state.step === 'start') return { text: persona.intro[language] }
    if (state.step === 'close') return { text: CLOSING[language] }
    const reason = state.mayFollowUp && followUpReason(plan[state.index], turns[turns.length - 1].text, persona.id)
    if (reason) return { action: 'followup', text: FOLLOW_UPS[reason][language] }
    return { action: 'next', text: [persona.ack[language][0], plan[state.index + 1]?.bridge?.[language]].filter(Boolean).join(' ') }
  },

  evaluate({ setup, turns, wanted }) {
    const { plan, language, custom, company } = setup
    return {
      results: wanted.map((i) => {
        const q = plan[i]
        const text = answerOf(turns, i)
        const { relevance, clarity, structure, strengths, improvements } = scoreAnswer(q, text, partsOf(turns, i).some((t) => t.timedOut), language, custom)
        return {
          n: i + 1, relevance, clarity, structure, strengths, improvements,
          sentences: analyzeSentences(q, text, language).map(({ text: t, issue, fix }) => ({ text: t, issue, fix })),
          better: q.outline,
          model_answer: q.model?.[language] || (q.id ? modelAnswerFor(q.id, careerOf(company.id), language, company.name) : '')
        }
      }),
      summary: 'Đây là điểm ước tính từ AI mô phỏng, tính theo quy tắc, không phải nhận xét của AI thật.'
    }
  },

  analyze({ cv, jd }) {
    const a = demoAnalyze({ cv, jd })
    return {
      role: a.role, company: a.company, career: a.careerId, level: a.level, match: a.match, summary: a.summary,
      strengths: a.strengths, gaps: a.gaps, jd_summary: a.jdSummary, cv_summary: a.cvSummary, questions: a.plan
    }
  },

  speakingReply({ activity, item, turns, last }) {
    const n = turns.filter((t) => t.who === 'me').length
    if (activity === 'roleplay') return { text: item.partner[Math.min(n, turnsOf(activity, item))] }
    return { text: last ? FREE_CLOSING : FREE_LINES[(n - 1) % FREE_LINES.length] }
  },

  speakingEvaluate({ activity, item, turns }) {
    const { grammar, vocabulary } = analyzeSpeaking({ activity, item, turns })
    return {
      grammar,
      vocabulary: vocabulary.repeated.map(({ word, suggest }) => ({ word, suggest })),
      strengths: vocabulary.used.length ? [`Đã dùng được: ${vocabulary.used.join(', ')}.`] : [],
      improvements: ['Nhận xét này do AI mô phỏng tạo theo quy tắc, không phải AI thật.'],
      sample: ''
    }
  }
}

export const simulate = ({ task, data }) => JSON.stringify(TASKS[task](data))
