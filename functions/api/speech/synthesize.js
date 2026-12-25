// POST /api/speech/synthesize: đọc một đoạn tiếng Anh. Gửi { text }, nhận file âm thanh.
import { cleanText } from '../../../src/lib/text.js'
import { ApiError } from '../../_lib/errors.js'
import { guarded } from '../../_lib/guard.js'
import { MAX_TTS_CHARS, speechService } from '../../_lib/speech.js'

export const onRequestPost = guarded(async ({ input, provider }) => {
  const text = cleanText(input.text)
  if (!text || text.length > MAX_TTS_CHARS) throw new ApiError(400, 'invalid', 'Đoạn cần đọc trống hoặc quá dài.')
  const { type, body } = await provider.synthesize(text)
  return new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}, { create: speechService })
