// Chấm phát âm tiếng Anh (giọng Mỹ) qua Azure Speech. Toàn bộ phần phụ thuộc nhà cung cấp nằm trong file này.
// Tài liệu: https://learn.microsoft.com/azure/ai-services/speech-service/rest-speech-to-text-short
//
//   AZURE_SPEECH_KEY           Secret
//   AZURE_SPEECH_RESOURCE      tên tài nguyên, tức phần đầu của https://<tên>.cognitiveservices.azure.com
//   PRONUNCIATION_PROVIDER     "simulated" để thử giao diện: điểm soạn sẵn, không nghe âm thanh
//   PRONUNCIATION_ENABLED      "true" lúc build trên Cloudflare, khi key để dạng Secret nên bước build không thấy
// Âm thanh chỉ đi qua bộ nhớ của yêu cầu này, không được lưu hay ghi log.
import { ApiError } from './errors.js'
import { wavSeconds } from './speech.js'

const TIMEOUT = 40_000
const MAX_SECONDS = 28 // Azure nhận tối đa 30 giây cho mỗi lần chấm

export const pronunciationOn = (env) => env.PRONUNCIATION_PROVIDER === 'simulated' || Boolean(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_RESOURCE) || env.PRONUNCIATION_ENABLED === 'true'

const unclear = () => new ApiError(422, 'unclear', 'Không nghe rõ lời nói. Hãy nói gần micro hơn rồi thử lại.')
const unreadable = () => new ApiError(502, 'provider', 'Dịch vụ chấm phát âm trả về dữ liệu không đọc được.')
const score = (v) => { if (!Number.isFinite(v)) throw unreadable(); return Math.max(0, Math.min(100, Math.round(v))) }

function base64(text) {
  let out = ''
  for (const b of new TextEncoder().encode(text)) out += String.fromCharCode(b)
  return btoa(out)
}

// Điểm nằm ngay trong NBest[0] hoặc trong PronunciationAssessment, tùy phiên bản API: đọc được cả hai.
export function readAssessment(data) {
  if (['NoMatch', 'InitialSilenceTimeout', 'BabbleTimeout'].includes(data?.RecognitionStatus)) throw unclear()
  const best = data?.NBest?.[0]
  if (data?.RecognitionStatus !== 'Success' || !Array.isArray(best?.Words)) throw unreadable()
  const all = { ...best, ...best.PronunciationAssessment }
  return {
    accuracy: score(all.AccuracyScore),
    fluency: score(all.FluencyScore),
    completeness: score(all.CompletenessScore),
    words: best.Words.slice(0, 80).map((w) => {
      const p = { ...w, ...w.PronunciationAssessment }
      const error = ['Omission', 'Insertion', 'Mispronunciation'].includes(p.ErrorType) ? p.ErrorType : null
      return { word: String(w.Word).slice(0, 60), score: error === 'Omission' ? 0 : score(p.AccuracyScore), error }
    })
  }
}

function pretend(reference) {
  const words = reference.replace(/[^\w' -]/g, '').split(/\s+/).filter(Boolean).map((word) => ({ word, score: word.length > 6 ? 48 : 92, error: word.length > 6 ? 'Mispronunciation' : null }))
  return { accuracy: Math.round(words.reduce((n, w) => n + w.score, 0) / words.length), fluency: 80, completeness: 100, words }
}

// Dùng với guarded(work, { create: pronunciationService, audio: true }).
export function pronunciationService(env, spend) {
  const measured = async (audio) => {
    const seconds = wavSeconds(audio)
    if (seconds > MAX_SECONDS) throw new ApiError(413, 'size', 'Bản ghi âm quá dài. Hãy chỉ đọc một câu.')
    await spend('assess', seconds)
  }
  if (env.PRONUNCIATION_PROVIDER === 'simulated') return { simulated: true, assess: async (audio, reference) => { await measured(audio); return pretend(reference) } }
  if (!env.AZURE_SPEECH_KEY || !env.AZURE_SPEECH_RESOURCE) throw new ApiError(503, 'config', 'Máy chủ chưa cấu hình chấm phát âm.')
  if (!/^[a-z0-9-]+$/i.test(env.AZURE_SPEECH_RESOURCE)) throw new ApiError(503, 'config', 'AZURE_SPEECH_RESOURCE trên máy chủ không hợp lệ.')
  return {
    simulated: false,
    async assess(audio, reference) {
      await measured(audio)
      let res
      try {
        res = await fetch(`https://${env.AZURE_SPEECH_RESOURCE}.cognitiveservices.azure.com/stt/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`, {
          method: 'POST',
          headers: {
            'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY,
            'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
            Accept: 'application/json',
            'Pronunciation-Assessment': base64(JSON.stringify({ ReferenceText: reference, GradingSystem: 'HundredMark', Granularity: 'Word', Dimension: 'Comprehensive', EnableMiscue: 'True' }))
          },
          body: audio,
          signal: AbortSignal.timeout(TIMEOUT)
        })
      } catch {
        console.error('Không gọi được dịch vụ chấm phát âm.')
        throw new ApiError(502, 'provider', 'Không kết nối được với dịch vụ chấm phát âm. Hãy thử lại sau.')
      }
      if (!res.ok) {
        console.error(`Dịch vụ chấm phát âm trả lỗi ${res.status}.`)
        if (res.status === 401 || res.status === 403) throw new ApiError(502, 'config', 'Dịch vụ chấm phát âm từ chối cấu hình của máy chủ.')
        throw new ApiError(res.status === 429 ? 429 : 502, 'provider', 'Dịch vụ chấm phát âm đang bận hoặc hết hạn mức. Bạn vẫn luyện tiếp được bình thường.')
      }
      return readAssessment(await res.json().catch(() => null))
    }
  }
}
