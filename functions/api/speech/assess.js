// POST /api/speech/assess: chấm phát âm một câu của bài nghe và nói lại. Thân là WAV, X-Params: { itemId, line }.
// Câu gốc lấy từ speaking.js ở máy chủ. Bản ghi âm và điểm không được lưu.
import { findItem } from '../../../src/data/speaking.js'
import { ApiError } from '../../_lib/errors.js'
import { guarded } from '../../_lib/guard.js'
import { pronunciationService } from '../../_lib/pronunciation.js'

export const onRequestPost = guarded(({ input, audio, provider }) => {
  const reference = Number.isInteger(input.line) ? findItem('shadowing', input.itemId)?.lines[input.line] : null
  if (!reference) throw new ApiError(400, 'invalid', 'Không tìm thấy câu cần chấm.')
  return provider.assess(audio, reference)
}, { create: pronunciationService, audio: true })
