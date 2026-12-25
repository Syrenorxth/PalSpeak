// POST /api/interview/reply: lượt nói tiếp theo của người phỏng vấn.
// Gửi { setup, turns }, nhận { index, done, messages, simulated }.
// Máy chủ quyết định đang ở câu nào; AI chỉ viết lời dẫn và câu đào sâu, câu hỏi chính luôn đúng nguyên văn.
import { REVERSE_QUESTION } from '../../../src/data/content.js'
import { cleanText, splitSentences } from '../../../src/lib/text.js'
import { guarded } from '../../_lib/guard.js'
import { readSetup, readTurns, stateOf } from '../../_lib/interview.js'
import { replyPrompt } from '../../_lib/prompts.js'
import { askJson } from '../../_lib/provider.js'

const MAX_TEXT = 700
const say = (kind, text, ask = false) => ({ role: 'interviewer', kind, text, ask })
// Lời dẫn không được chứa câu hỏi, để người học không bị hỏi hai câu cùng lúc.
const withoutQuestions = (text) => splitSentences(text).filter((s) => !s.includes('?')).join(' ')

export const onRequestPost = guarded(async ({ input, provider }) => {
  const setup = readSetup(input.setup)
  const { plan, language } = setup
  const turns = readTurns(input.turns, plan)
  const state = stateOf(turns, plan)

  const { action, text } = await askJson(
    provider,
    () => ({ task: 'reply', ...replyPrompt(setup, turns, state), data: { setup, turns, state } }),
    (data) => {
      const said = cleanText(data?.text).slice(0, MAX_TEXT)
      if (state.step !== 'answer') return said ? { text: said } : null
      if (data?.action === 'followup') return said && state.mayFollowUp ? { action: 'followup', text: said } : null
      return data?.action === 'next' ? { action: 'next', text: said } : null
    },
    'AI trả lời sai định dạng hai lần liên tiếp. Hãy thử lại.'
  )

  if (state.step === 'close') return { index: plan.length, done: true, messages: [say('closing', text)] }
  if (action === 'followup') return { index: state.index, done: false, messages: [say('followup', text, true)] }

  const index = state.step === 'start' ? 0 : state.index + 1
  const lead = withoutQuestions(text)
  const question = index === plan.length
    ? say('reverse', REVERSE_QUESTION[language], true)
    : say(plan[index].kind === 'situation' ? 'situation' : 'question', plan[index][language], true)
  return { index, done: false, messages: [...(lead ? [say(state.step === 'start' ? 'intro' : 'ack', lead)] : []), question] }
})
