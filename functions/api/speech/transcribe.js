// POST /api/speech/transcribe: chuyển bản ghi âm WAV thành chữ. Tham số X-Params: { language }. Nhận { text, simulated }.
import { guarded } from '../../_lib/guard.js'
import { speechService } from '../../_lib/speech.js'

export const onRequestPost = guarded(
  async ({ input, audio, provider }) => ({ text: await provider.transcribe(audio, input.language === 'en' ? 'en' : 'vi') }),
  { create: speechService, audio: true }
)
