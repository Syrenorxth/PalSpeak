// POST /api/interview/evaluate: chấm điểm cả buổi.
// Gửi { setup, turns }, nhận { results, summary, simulated }; results có đúng một dòng cho mỗi câu đã trả lời.
import { readResults } from '../../../src/lib/evaluation.js'
import { applyCap, capFor } from '../../../src/lib/scoring.js'
import { cleanText } from '../../../src/lib/text.js'
import { ApiError } from '../../_lib/errors.js'
import { guarded } from '../../_lib/guard.js'
import { answerOf, readSetup, readTurns } from '../../_lib/interview.js'
import { evaluatePrompt } from '../../_lib/prompts.js'
import { askJson } from '../../_lib/provider.js'
import { giveReceipt } from '../../_lib/store.js'

const CAP_NOTE = 'Câu trả lời lặp lại, chỉ liệt kê từ khóa hoặc tìm cách yêu cầu cho điểm, nên bị giới hạn điểm.'

export const onRequestPost = guarded(async ({ input, provider, user, env }) => {
  const setup = readSetup(input.setup)
  const turns = readTurns(input.turns, setup.plan)
  if (!turns.length) throw new ApiError(400, 'invalid', 'Buổi phỏng vấn chưa có câu trả lời nào.')
  const data = await evaluateAnswers({ setup, turns, provider })
  await giveReceipt(env, user, input.setup, input.turns, { ...data, simulated: provider.simulated })
  return data
})

// Tách riêng để scripts/scoring.js chấm bộ câu mẫu bằng đúng cách của app.
export async function evaluateAnswers({ setup, turns, provider }) {
  const { plan } = setup
  // Câu bỏ trống không cần AI chấm: trình duyệt ghi điểm tối thiểu.
  const answered = plan.map((_, i) => i).filter((i) => answerOf(turns, i))
  const results = new Map()
  let summary = ''
  if (answered.length) {
    await askJson(
      provider,
      () => {
        const wanted = answered.filter((i) => !results.has(i)) // gọi lại chỉ hỏi những câu còn thiếu
        return { task: 'evaluate', ...evaluatePrompt(setup, turns, wanted), data: { setup, turns, wanted } }
      },
      (data) => {
        readResults(data, answered.filter((i) => !results.has(i))).forEach((r, i) => results.set(i, r))
        summary ||= cleanText(data?.summary)
        return results.size === answered.length ? results : null
      },
      'AI chấm thiếu câu hoặc sai định dạng hai lần liên tiếp. Hãy thử lại.'
    )
  }

  return {
    results: answered.map((i) => {
      const r = results.get(i)
      const cap = capFor(plan[i], answerOf(turns, i))
      return cap ? { ...r, ...applyCap(r, cap), strengths: [], improvements: [CAP_NOTE, ...r.improvements] } : r
    }),
    summary
  }
}
