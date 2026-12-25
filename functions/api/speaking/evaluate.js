// POST /api/speaking/evaluate: nhận xét ngữ pháp và từ vựng cho buổi luyện nói.
// Gửi { activity, itemId, level, turns }, nhận { grammar, vocabulary, strengths, improvements, sample, simulated }.
// Không có điểm số và không nhận xét phát âm, vì AI chỉ đọc được chữ.
import { cleanList, cleanText, hasPhrase, tokensOf } from '../../../src/lib/text.js'
import { guarded } from '../../_lib/guard.js'
import { speakingEvaluatePrompt } from '../../_lib/prompts.js'
import { askJson } from '../../_lib/provider.js'
import { giveReceipt } from '../../_lib/store.js'
import { readSpeaking } from '../../_lib/speaking.js'

const plain = (text) => tokensOf(text).join(' ')
const list = (v) => (Array.isArray(v) ? v : [])

export const onRequestPost = guarded(async ({ input, provider, user, env }) => {
  const talk = readSpeaking(input, ['topic', 'roleplay', 'free'])
  const said = talk.turns.filter((t) => t.who === 'me').map((t) => t.text).join('\n')
  const heard = ` ${plain(said)} `
  const result = await askJson(
    provider,
    () => ({ task: 'speakingEvaluate', ...speakingEvaluatePrompt(talk), data: talk }),
    (data) => {
      if (!Array.isArray(data?.grammar)) return null
      const strengths = cleanList(data.strengths, 3)
      const improvements = cleanList(data.improvements, 3)
      if (!strengths.length && !improvements.length) return null
      return {
        // Chỉ giữ lỗi trích đúng lời người học và có sửa khác bản gốc: AI hay bịa câu.
        grammar: list(data.grammar)
          .map((g) => ({ text: cleanText(g?.text), issue: cleanText(g?.issue), fix: cleanText(g?.fix) }))
          .filter((g) => plain(g.text) && heard.includes(` ${plain(g.text)} `) && g.issue && g.fix && plain(g.fix) !== plain(g.text))
          .slice(0, 5),
        vocabulary: list(data.vocabulary)
          .map((v) => ({ word: cleanText(v?.word), suggest: cleanText(v?.suggest) }))
          .filter((v) => v.word && v.suggest && hasPhrase(said, v.word))
          .slice(0, 4),
        strengths,
        improvements,
        sample: cleanText(data.sample).slice(0, 900)
      }
    },
    'AI nhận xét sai định dạng hai lần liên tiếp. Hãy thử lại.'
  )
  await giveReceipt(env, user, { activity: input.activity, itemId: input.itemId, level: input.level }, input.turns, { ...result, simulated: provider.simulated })
  return result
})
