// POST /api/cv/analyze: AI đọc CV và JD rồi soạn câu hỏi. Gửi { cv, jd }, nhận { analysis, simulated }.
import { cleanAnalysis } from '../../../src/lib/cvRules.js'
import { cleanText } from '../../../src/lib/text.js'
import { ApiError } from '../../_lib/errors.js'
import { guarded } from '../../_lib/guard.js'
import { analyzePrompt } from '../../_lib/prompts.js'
import { askJson } from '../../_lib/provider.js'

const MAX_CHARS = 6000 // đủ cho một CV và một JD thông thường
const MIN_CHARS = 80

export const onRequestPost = guarded(async ({ input, provider }) => {
  const cv = cleanText(input.cv).slice(0, MAX_CHARS)
  const jd = cleanText(input.jd).slice(0, MAX_CHARS)
  if (cv.length < MIN_CHARS || jd.length < MIN_CHARS) throw new ApiError(400, 'invalid', 'CV hoặc JD quá ngắn.')
  const analysis = await askJson(
    provider,
    () => ({ task: 'analyze', ...analyzePrompt({ cv, jd }), data: { cv, jd } }),
    (data) => (cleanAnalysis(data, { cv, jd }) ? data : null),
    'AI không soạn đủ câu hỏi.'
  )
  return { analysis }
})
