// Chấm phát âm một câu của bài nghe và nói lại (tùy chọn). Lỗi hay hết hạn mức ở đây không ảnh hưởng tới buổi luyện.
import { useEffect, useRef, useState } from 'react'
import Icon, { MicIcon, SpeakerIcon } from './Icons.jsx'
import VoiceConsent from './VoiceConsent.jsx'
import { postAudio, SPEECH } from '../lib/aiClient.js'
import { hasConsent } from '../lib/consent.js'
import { RECORDING_SUPPORTED, startRecording } from '../lib/recorder.js'
import { speak, stopSpeaking, TTS_SUPPORTED } from '../lib/speech.js'

const WEAK = 60 // dưới mức này Azure coi là phát âm sai
const ERRORS = { Omission: 'chưa nghe thấy', Insertion: 'từ thừa', Mispronunciation: 'phát âm chưa rõ' }
export const PRONUNCIATION_ON = SPEECH.assess && RECORDING_SUPPORTED

// onStart: tắt micro nhận diện của phòng luyện trước khi ghi âm. Đặt key theo câu để kết quả cũ không hiện ở câu mới.
export default function Pronunciation({ itemId, line, onStart }) {
  const [state, setState] = useState('idle') // idle | recording | scoring
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const recording = useRef(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; recording.current?.cancel() }
  }, [])

  const stop = async () => {
    const current = recording.current
    if (!current) return
    recording.current = null
    setState('scoring')
    try {
      const { wav } = await current.stop()
      const data = await postAudio('speech/assess', wav, { itemId, line })
      if (alive.current) setResult(data)
    } catch (e) {
      if (alive.current) setError(e.message)
    }
    if (alive.current) setState('idle')
  }
  const start = async () => {
    if (!hasConsent('pronunciation')) return setAsking(true)
    onStart()
    stopSpeaking()
    setError('')
    setResult(null)
    setState('recording')
    try {
      const current = await startRecording({ maxSeconds: 25, onLimit: stop })
      if (!alive.current) return current.cancel()
      recording.current = current
    } catch (e) {
      if (!alive.current) return
      setState('idle')
      setError(e?.name === 'NotAllowedError' ? 'Trình duyệt chưa được cấp quyền dùng micro.' : 'Không bật được micro, hãy thử lại.')
    }
  }

  const weak = result?.words.filter((w) => w.error || w.score < WEAK) || []
  return (
    <section className="card pronunciation" aria-label="Chấm phát âm">
      <h3 className="block-title"><Icon name="mic" size={16} /> Chấm phát âm câu này <small className="muted">(không bắt buộc)</small></h3>
      <button className={`btn mic ${state === 'recording' ? 'on' : ''}`} disabled={state === 'scoring'} onClick={state === 'recording' ? stop : start}>
        <MicIcon /> {state === 'recording' ? 'Đọc xong, chấm điểm' : result ? 'Đọc lại câu này' : 'Ghi âm câu này'}
      </button>
      <p className="muted small" role="status">{state === 'recording' ? 'Đang ghi âm… Hãy đọc câu ở trên.' : state === 'scoring' ? 'Đang chấm…' : ''}</p>
      {error && <p className="mic-error" role="alert"><Icon name="alert" size={14} /> {error} Bạn vẫn luyện tiếp được bình thường.</p>}
      {result && (
        <div role="status">
          {result.simulated && <p className="tip"><Icon name="info" size={16} /><span><strong>Điểm mô phỏng.</strong> Chế độ thử nghiệm không nghe giọng của bạn.</span></p>}
          <p>Độ chính xác <strong>{result.accuracy}</strong>/100 · Trôi chảy <strong>{result.fluency}</strong>/100 · Đủ câu <strong>{result.completeness}</strong>/100</p>
          <p className="shadow-words" lang="en">
            {result.words.map((w, i) => <span key={i} className={w.error || w.score < WEAK ? 'missed' : 'heard'}>{w.word}</span>)}
          </p>
          {weak.length ? (
            <ul className="weak-words">
              {weak.map((w, i) => (
                <li key={i}>
                  <strong lang="en">{w.word}</strong> <span className="muted small">{ERRORS[w.error] || ERRORS.Mispronunciation}{w.error === 'Omission' ? '' : ` · ${w.score}/100`}</span>
                  {TTS_SUPPORTED && w.error !== 'Insertion' && <button className="listen" onClick={() => speak(w.word, 'en', { rate: 0.8 })} aria-label={`Nghe từ ${w.word}`}><SpeakerIcon /> Nghe</button>}
                </li>
              ))}
            </ul>
          ) : <p className="muted">Mọi từ đều rõ.</p>}
          <p className="muted small">Điểm so với giọng Anh Mỹ và chỉ để tham khảo. Giọng của bạn khác không có nghĩa là người nghe không hiểu.</p>
        </div>
      )}
      <VoiceConsent kind="pronunciation" open={asking} onClose={() => setAsking(false)} onAgree={start} />
    </section>
  )
}
