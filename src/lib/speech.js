// Giọng nói. Ưu tiên Web Speech API có sẵn trong trình duyệt (miễn phí, chạy cả ở chế độ demo).
// - Nói thành chữ: Chrome, Edge. Trình duyệt khác (Safari, Firefox) dùng dịch vụ nhận diện của máy chủ nếu đã cấu hình.
// - Đọc chữ thành tiếng: giọng của máy chủ cho tiếng Anh nếu đã cấu hình, không thì giọng của trình duyệt.
import { useCallback, useEffect, useRef, useState } from 'react'
import { postAudio, postForAudio, SPEECH } from './aiClient.js'
import { hasVoiceConsent } from './consent.js'
import { RECORDING_SUPPORTED, startRecording } from './recorder.js'

const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null
const BROWSER_TTS = typeof window !== 'undefined' && 'speechSynthesis' in window
const SERVER_STT = !Recognition && SPEECH.stt && RECORDING_SUPPORTED
export const STT_SUPPORTED = Boolean(Recognition) || SERVER_STT
export const TTS_SUPPORTED = BROWSER_TTS || SPEECH.tts
export const TYPING_HINT = 'Trình duyệt này chưa hỗ trợ nói thành chữ. Bạn vẫn luyện được bằng cách gõ, hoặc mở bằng Chrome hay Edge để dùng micro.'

const LANG = { vi: 'vi-VN', en: 'en-US' }

const STT_ERRORS = {
  'not-allowed': 'Trình duyệt chưa được cấp quyền dùng micro. Bấm biểu tượng ổ khóa cạnh thanh địa chỉ để cho phép.',
  'service-not-allowed': 'Trình duyệt chưa được cấp quyền dùng micro.',
  'audio-capture': 'Không tìm thấy micro. Kiểm tra lại tai nghe hoặc micro.',
  'no-speech': 'Không nghe thấy giọng nói. Hãy nói to và gần micro hơn.',
  network: 'Nhận diện giọng nói cần kết nối mạng.'
}

// Chrome tải danh sách giọng sau khi mở trang, nên lần đọc đầu tiên phải đợi (tối đa 1 giây) để không đọc nhầm giọng.
let voicesReady = null
function whenVoicesReady() {
  if (!BROWSER_TTS || window.speechSynthesis.getVoices().length) return null
  voicesReady ??= new Promise((resolve) => {
    window.speechSynthesis.addEventListener?.('voiceschanged', resolve, { once: true })
    setTimeout(resolve, 1000)
  })
  return voicesReady
}

function pickVoice(lang) {
  const voices = window.speechSynthesis.getVoices()
  const code = LANG[lang]
  const same = (v, prefix) => v.lang?.toLowerCase().replace('_', '-').startsWith(prefix)
  return voices.find((v) => same(v, code.toLowerCase())) || voices.find((v) => same(v, code.slice(0, 2))) || null
}

let speechToken = 0
let player = null // âm thanh từ máy chủ đang phát

// Đọc một đoạn văn bản. onEnd luôn được gọi, kể cả khi lỗi (trừ khi đã bị thay bằng lần đọc mới).
// rate: tốc độ đọc, dùng khi luyện nghe và nói lại.
export function speak(text, lang, { onStart, onEnd, rate = 1 } = {}) {
  stopSpeaking()
  if (!TTS_SUPPORTED || !text) {
    onEnd?.()
    return
  }
  const token = speechToken
  const current = () => token === speechToken
  const viaBrowser = async () => {
    const wait = whenVoicesReady()
    if (wait) await wait
    if (!current()) return
    if (BROWSER_TTS) speakInBrowser(text, lang, { onStart, onEnd, rate, current })
    else onEnd?.()
  }
  if (SPEECH.tts && lang === 'en') speakFromServer(text, { onStart, onEnd, rate, current }).catch(() => { if (current()) viaBrowser() })
  else viaBrowser()
}

async function speakFromServer(text, { onStart, onEnd, rate, current }) {
  const blob = await postForAudio('speech/synthesize', { text })
  if (!current()) return
  const url = URL.createObjectURL(blob)
  const audio = new Audio(url)
  player = audio
  audio.playbackRate = rate
  const done = () => URL.revokeObjectURL(url)
  audio.onended = () => { done(); if (current()) onEnd?.() }
  audio.onplaying = () => onStart?.()
  try {
    await audio.play()
  } catch (e) {
    done()
    throw e
  }
}

// Đoạn dài được chia theo câu rồi xếp hàng đọc lần lượt, vì Chrome hay tự ngắt một lần đọc kéo dài quá khoảng 15 giây.
function speakInBrowser(text, lang, { onStart, onEnd, rate, current }) {
  const parts = text.split(/(?<=[.!?…])\s+/).filter((p) => p.trim())
  const voice = pickVoice(lang)
  let finished = false
  const words = text.split(/\s+/).length
  // Phòng khi trình duyệt không báo đọc xong (không có giọng đọc phù hợp...).
  const guard = setTimeout(() => finish(), (words * 600) / rate + 3000)
  function finish() {
    if (finished) return
    finished = true
    clearTimeout(guard)
    if (current()) onEnd?.() // lần đọc đã bị thay bằng lần mới thì bỏ qua
  }
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part)
    u.lang = LANG[lang] || 'vi-VN'
    if (voice) u.voice = voice
    u.rate = rate
    if (i === 0) u.onstart = () => onStart?.()
    if (i === parts.length - 1) u.onend = finish
    u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') finish() }
    window.speechSynthesis.speak(u)
  })
}

export function stopSpeaking() {
  speechToken++
  player?.pause()
  player = null
  if (BROWSER_TTS) window.speechSynthesis.cancel()
}

const FATAL = ['not-allowed', 'service-not-allowed', 'audio-capture', 'network']
const MAX_RESTARTS = 8 // số lần liên tiếp tự bật lại mà không nghe được gì
const MAX_GAP = 2500 // khoảng lặng dài hơn mức này không tính vào thời gian nói (ms)

// Hook chuyển giọng nói thành chữ. onFinal nhận từng đoạn đã nhận diện xong.
// takeSeconds(): số giây đã nói kể từ lần gọi trước (ước tính, bỏ qua khoảng lặng dài).
export function useDictation(lang, onFinal) {
  const [listening, setListening] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const [needsConsent, setNeedsConsent] = useState(false)
  const recRef = useRef(null)
  const onFinalRef = useRef(onFinal)
  onFinalRef.current = onFinal
  const spokenMs = useRef(0)
  const markRef = useRef(0)

  const startBrowser = useCallback(() => {
    const control = { restarts: 0, wanted: true }
    const rec = new Recognition()
    rec.lang = LANG[lang] || 'vi-VN'
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      control.restarts = 0
      const now = Date.now()
      spokenMs.current += Math.min(now - markRef.current, MAX_GAP)
      markRef.current = now
      let finalText = ''
      let interimText = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interimText += r[0].transcript
      }
      if (finalText.trim()) onFinalRef.current(finalText.trim())
      setInterim(interimText)
    }
    rec.onerror = (e) => {
      if (FATAL.includes(e.error)) control.wanted = false
      if (e.error === 'aborted' || (e.error === 'no-speech' && control.wanted && control.restarts < MAX_RESTARTS)) return
      setError(STT_ERRORS[e.error] || 'Không nhận diện được giọng nói, hãy thử lại.')
    }
    rec.onend = () => {
      setInterim('')
      // Trình duyệt tự dừng khi im lặng một lúc: bật lại để người học không bị mất lời khi ngừng để suy nghĩ.
      if (control.wanted && control.restarts < MAX_RESTARTS) {
        control.restarts += 1
        try {
          rec.start()
          return
        } catch { /* không bật lại được thì dừng hẳn bên dưới */ }
      }
      recRef.current = null
      setListening(false)
    }
    rec.start()
    recRef.current = {
      stop: () => { control.wanted = false; rec.stop() },
      discard: () => {
        control.wanted = false
        rec.onresult = null // lời nói đến muộn không được lọt vào câu trả lời sau
        rec.abort()
      }
    }
  }, [lang])

  // Ghi âm rồi gửi máy chủ nhận diện khi bấm dừng. Bản ghi không được lưu ở đâu.
  const startServer = useCallback(async () => {
    const control = { dropped: false }
    // Bấm dừng khi trình duyệt còn đang hỏi quyền micro: coi như hủy.
    const drop = () => { control.dropped = true; recRef.current = null; setListening(false) }
    recRef.current = { stop: drop, discard: drop }
    const recording = await startRecording({ onLimit: () => recRef.current?.stop() })
    if (control.dropped) return recording.cancel()
    recRef.current = {
      stop: async () => {
        recRef.current = { stop: () => {}, discard: () => { control.dropped = true; recRef.current = null; setTranscribing(false) } }
        setListening(false)
        setTranscribing(true)
        try {
          const { wav, seconds } = await recording.stop()
          const { text } = await postAudio('speech/transcribe', wav, { language: lang })
          if (control.dropped) return
          spokenMs.current += seconds * 1000
          if (text) onFinalRef.current(text)
          else setError(STT_ERRORS['no-speech'])
        } catch (e) {
          if (!control.dropped) setError(e.message)
        }
        if (!control.dropped) { recRef.current = null; setTranscribing(false) }
      },
      discard: () => { control.dropped = true; recRef.current = null; recording.cancel(); setListening(false) }
    }
  }, [lang])

  const stop = useCallback((discard = false) => (discard ? recRef.current?.discard() : recRef.current?.stop()), [])

  const start = useCallback(async () => {
    if (!STT_SUPPORTED || recRef.current) return
    if (SERVER_STT && !hasVoiceConsent()) { setNeedsConsent(true); return }
    markRef.current = Date.now()
    setError('')
    setListening(true)
    try {
      if (SERVER_STT) await startServer()
      else startBrowser()
    } catch (e) {
      recRef.current = null
      setListening(false)
      setError(e?.name === 'NotAllowedError' ? STT_ERRORS['not-allowed'] : e?.name === 'NotFoundError' ? STT_ERRORS['audio-capture'] : 'Không bật được micro, hãy thử lại.')
    }
  }, [startBrowser, startServer])

  const takeSeconds = useCallback(() => {
    const seconds = spokenMs.current / 1000
    spokenMs.current = 0
    return seconds
  }, [])

  useEffect(() => () => recRef.current?.discard(), [])

  return { supported: STT_SUPPORTED, viaServer: SERVER_STT, listening, transcribing, interim, error, needsConsent, setNeedsConsent, start, stop, takeSeconds }
}

// Khi máy chủ nhận diện giọng nói, chữ chỉ có sau khi dừng ghi âm. hold(...) dừng ghi âm rồi gửi câu trả lời khi đã có chữ.
// Trả về true nếu đang phải đợi. submitRef.current nhận lại đúng các tham số đã đưa vào hold.
export function useHoldSubmit(dictation, submitRef) {
  const waiting = useRef(null)
  const { listening, transcribing, viaServer, stop } = dictation
  useEffect(() => {
    if (listening || transcribing || !waiting.current) return
    const args = waiting.current
    waiting.current = null
    submitRef.current(...args)
  }, [listening, transcribing, submitRef])
  return useCallback((...args) => {
    if (!viaServer || !(listening || transcribing)) return false
    waiting.current = args
    stop()
    return true
  }, [viaServer, listening, transcribing, stop])
}
