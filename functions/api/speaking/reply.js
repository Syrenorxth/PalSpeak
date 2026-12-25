// POST /api/speaking/reply: lời tiếp theo của người đối thoại (đóng vai hoặc trò chuyện tự do).
// Gửi { activity, itemId, level, turns }, nhận { text, done, simulated }. Máy chủ quyết định khi nào hết buổi.
import { cleanText } from '../../../src/lib/text.js'
import { ApiError } from '../../_lib/errors.js'
import { guarded } from '../../_lib/guard.js'
import { speakingReplyPrompt } from '../../_lib/prompts.js'
import { askJson } from '../../_lib/provider.js'
import { readSpeaking } from '../../_lib/speaking.js'

export const onRequestPost = guarded(async ({ input, provider }) => {
  const talk = readSpeaking(input, ['roleplay', 'free'])
  if (talk.turns.at(-1).who !== 'me') throw new ApiError(400, 'invalid', 'Chưa đến lượt người đối thoại.')
  const text = await askJson(
    provider,
    () => ({ task: 'speakingReply', ...speakingReplyPrompt(talk), data: talk }),
    (data) => cleanText(data?.text).slice(0, 500) || null,
    'AI trả lời sai định dạng hai lần liên tiếp. Hãy thử lại.'
  )
  return { text, done: talk.last }
})
