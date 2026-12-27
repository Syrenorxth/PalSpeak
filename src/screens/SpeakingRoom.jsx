// Phòng luyện nói: dùng chung cho nói theo chủ đề, đóng vai, nghe và nói lại, trò chuyện tự do.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ACTIVITIES, SPEAKING_LEVELS, itemTitle, turnsOf } from '../data/speaking.js'
import { evaluateSpeaking, openingOf, partnerReply } from '../lib/speakingEngine.js'
import { compareSpeech } from '../lib/fluency.js'
import { countWords } from '../lib/text.js'
import { AI_MODE, MODES } from '../lib/modes.js'
import { speak, stopSpeaking, TTS_SUPPORTED, TYPING_HINT, useDictation, useHoldSubmit } from '../lib/speech.js'
import AccessCode from '../components/AccessCode.jsx'
import { Modal } from '../components/Feedback.jsx'
import Icon, { MicIcon, SpeakerIcon } from '../components/Icons.jsx'
import Pronunciation, { PRONUNCIATION_ON } from '../components/Pronunciation.jsx'
import ShadowWords from '../components/ShadowWords.jsx'
import VoiceConsent from '../components/VoiceConsent.jsx'

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// setup: { activity, item, level, mode, voice }
export default function SpeakingRoom({ setup, onFinish, onExit }) {
  const { activity, item } = setup
  const level = SPEAKING_LEVELS.find((l) => l.id === setup.level)
  const shadowing = activity === 'shadowing'
  const talking = activity === 'roleplay' || activity === 'free'
  const total = turnsOf(activity, item)

  const [turns, setTurns] = useState(() => (talking ? [{ who: 'partner', text: openingOf(activity, item) }] : []))
  const [input, setInput] = useState('')
  const [phase, setPhase] = useState('answering') // answering | checking (xem lại câu vừa nhại) | waiting | evaluating | error
  const [error, setError] = useState(null)
  const [mode, setMode] = useState(setup.mode)
  const [elapsed, setElapsed] = useState(0)
  const [speaking, setSpeaking] = useState(false)
  const [confirmExit, setConfirmExit] = useState(false)
  const abortRef = useRef(null)
  const heardRef = useRef(0) // số từ micro nhận được trong lượt này
  const submitRef = useRef(null)
  const stepRef = useRef(null) // bước đang chờ, để thử lại y nguyên khi lỗi
  const listRef = useRef(null)

  const said = turns.filter((t) => t.who === 'me')
  const lineNo = Math.min(said.length - (phase === 'checking' ? 1 : 0), total - 1)
  const line = shadowing ? item.lines[lineNo] : ''
  const partnerText = talking ? turns.findLast((t) => t.who === 'partner')?.text : ''
  const prompt = shadowing ? line : activity === 'topic' ? item.text : partnerText

  const dictation = useDictation('en', (text) => {
    heardRef.current += countWords(text)
    setInput((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text))
  })
  const hold = useHoldSubmit(dictation, submitRef)

  const read = useCallback((text, rate) => {
    setSpeaking(true)
    speak(text, 'en', { rate, onEnd: () => setSpeaking(false) })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    abortRef.current = controller
    return () => { controller.abort(); stopSpeaking() }
  }, [])

  // Đọc câu mới: lời người đối thoại hoặc câu cần nói lại.
  useEffect(() => {
    if (setup.voice && TTS_SUPPORTED && prompt && activity !== 'topic') read(prompt)
  }, [prompt, setup.voice, activity, read])

  useEffect(() => {
    if (!dictation.listening) return
    const id = setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [dictation.listening])

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }) }, [turns, phase])

  const hasWork = said.length > 0 || Boolean(input.trim())
  useEffect(() => {
    if (!hasWork) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasWork])

  // Một bước cần đợi: 'reply' (người đối thoại nói tiếp) hoặc 'evaluate' (nhận xét cả buổi).
  const run = async (name, list, useMode = mode) => {
    const { signal } = abortRef.current
    stepRef.current = { name, list }
    setError(null)
    setPhase(name === 'reply' ? 'waiting' : 'evaluating')
    const current = { ...setup, mode: useMode }
    try {
      if (name === 'reply') {
        const next = await partnerReply(current, list, signal)
        if (signal.aborted) return
        const all = [...list, { who: 'partner', text: next.text }]
        setTurns(all)
        if (next.done) return run('evaluate', all, useMode)
        setPhase('answering')
        return
      }
      const evaluated = await evaluateSpeaking(current, list, signal)
      if (signal.aborted) return
      stopSpeaking()
      onFinish({ turns: list, ...evaluated })
    } catch (e) {
      if (signal.aborted) return
      setError({ code: e?.code, text: e?.message || 'Lỗi không xác định.' })
      setPhase('error')
    }
  }

  const submit = () => {
    if (phase !== 'answering' || hold()) return
    const text = [input.trim(), dictation.interim.trim()].filter(Boolean).join(' ')
    if (!text) return
    if (dictation.listening) dictation.stop(true)
    stopSpeaking()
    setSpeaking(false)
    const seconds = dictation.takeSeconds()
    const heard = heardRef.current && heardRef.current + countWords(dictation.interim)
    const list = [...turns, { who: 'me', text, spoken: heard > 0, ...(heard ? { seconds, heard } : { seconds: 0 }) }]
    heardRef.current = 0
    setTurns(list)
    setInput('')
    setElapsed(0)
    if (shadowing) setPhase('checking')
    else run(talking ? 'reply' : 'evaluate', list)
  }
  submitRef.current = submit

  const again = () => {
    setTurns(turns.slice(0, -1))
    setPhase('answering')
  }
  const nextLine = () => (said.length >= total ? run('evaluate', turns) : setPhase('answering'))

  const finishEarly = () => {
    if (dictation.listening) dictation.stop(true)
    run('evaluate', turns)
  }

  const offline = () => {
    setMode('demo')
    run(stepRef.current.name, stepRef.current.list, 'demo')
  }

  const toggleMic = () => {
    if (dictation.listening) return dictation.stop()
    stopSpeaking()
    setSpeaking(false)
    dictation.start()
  }

  const leave = () => {
    dictation.stop(true)
    onExit()
  }

  const label = activity === 'shadowing' || mode !== 'ai' ? MODES.demo : AI_MODE
  const canAnswer = phase === 'answering'
  const last = said.at(-1)

  return (
    <section className="room">
      <div className="room-top">
        <div className="room-title">
          <strong>{ACTIVITIES[activity].name}</strong>
          <span className="muted">· {activity === 'topic' ? item.vi : item.vi || itemTitle(activity, item)}</span>
        </div>
        <div className="room-top-right">
          <span className="chip-static">{level.name} · {level.cefr}</span>
          <span className="chip-static"><Icon name={label.icon} size={14} /> {label.name}</span>
          <button className="btn btn-end small" onClick={() => (hasWork ? setConfirmExit(true) : leave())}><Icon name="x" size={16} /> Thoát</button>
        </div>
      </div>

      <div className="room-grid">
        <div className="room-main">
          <div className="card caption">
            <div className="caption-head">
              <span className="caption-label">
                {shadowing ? `Câu ${lineNo + 1}/${total}` : activity === 'topic' ? 'Chủ đề' : item.who || 'Người bạn AI'}
              </span>
              {TTS_SUPPORTED && prompt && (
                <span className="caption-actions">
                  <button className="listen" onClick={() => read(prompt)}><SpeakerIcon /> {speaking ? 'Đang đọc…' : 'Nghe'}</button>
                  <button className="listen" onClick={() => read(prompt, 0.75)}>Nghe chậm</button>
                </span>
              )}
            </div>
            <p className="caption-text" lang="en" aria-live="polite">{prompt}</p>
            {activity === 'topic' && <p className="muted small">Mục tiêu: nói liên tục khoảng {level.seconds} giây. Nghĩ vài giây rồi hãy bắt đầu.</p>}
          </div>

          {phase === 'error' ? (
            <div className="card error-box" role="alert">
              <strong><Icon name="alert" size={16} /> {stepRef.current.name === 'reply' ? 'Chưa gửi được lời của bạn.' : 'Chưa nhận xét được buổi luyện.'}</strong>
              <p>{error.text}</p>
              <p>Những gì bạn đã nói vẫn được giữ nguyên.</p>
              {error.code === 'access' && <AccessCode buttonLabel="Lưu mã và thử lại" onSaved={() => run(stepRef.current.name, stepRef.current.list)} />}
              <div className="actions left">
                {error.code !== 'access' && <button className="btn btn-primary small" onClick={() => run(stepRef.current.name, stepRef.current.list)}>Thử lại</button>}
                {(activity !== 'free' || stepRef.current.name === 'evaluate') && <button className="btn btn-ghost small" onClick={offline}>Tiếp tục ở chế độ demo</button>}
              </div>
            </div>
          ) : phase === 'checking' ? (
            <div className="card shadow-check" role="status">
              <h3>{compareSpeech(line, last.text).percent}% số từ khớp với câu gốc</h3>
              <ShadowWords line={compareSpeech(line, last.text)} />
              <p className="muted small">Bạn đã nói: <span lang="en">{last.text}</span></p>
              <div className="actions left">
                <button className="btn btn-accent" onClick={nextLine}>{said.length >= total ? 'Xem kết quả' : 'Câu tiếp theo'} <Icon name="arrowRight" size={16} /></button>
                <button className="btn btn-ghost" onClick={again}><Icon name="refresh" size={16} /> Nói lại câu này</button>
              </div>
            </div>
          ) : (
            <div className="card composer">
              <textarea
                id="answer"
                lang="en"
                aria-label="Lời nói của bạn"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit() } }}
                placeholder={canAnswer ? 'Bấm micro rồi nói tiếng Anh, hoặc gõ vào đây… (Ctrl + Enter để gửi)' : phase === 'evaluating' ? 'Đang chuẩn bị nhận xét…' : 'Đang đợi người đối thoại…'}
                disabled={!canAnswer || dictation.transcribing}
                rows={4}
              />
              {dictation.listening && <div className="live-transcript"><span className="rec-dot" /> Đang nghe… {dictation.interim && <em>{dictation.interim}</em>}</div>}
              {dictation.transcribing && <div className="live-transcript" role="status">Đang chuyển lời nói thành chữ…</div>}
              {dictation.error && <div className="mic-error" role="alert"><Icon name="alert" size={14} /> {dictation.error}</div>}
              <div className="composer-bar">
                <div className="composer-left">
                  <button className={`btn mic ${dictation.listening ? 'on' : ''}`} onClick={toggleMic} disabled={!canAnswer || !dictation.supported || dictation.transcribing}>
                    <MicIcon /> {dictation.listening ? 'Dừng nói' : 'Bắt đầu nói'}
                  </button>
                  <span className="time-pill"><Icon name="clock" size={13} /> {clock(elapsed)}{activity === 'topic' ? ` / ${clock(level.seconds)}` : ''}</span>
                  <span className="muted small">{countWords(input)} từ</span>
                </div>
                <button className="btn btn-accent" onClick={submit} disabled={!canAnswer || dictation.transcribing || !(input.trim() || dictation.interim.trim() || (dictation.viaServer && dictation.listening))}>
                  <Icon name="send" size={16} /> {activity === 'topic' ? 'Xong, xem nhận xét' : shadowing ? 'So với câu gốc' : 'Gửi'}
                </button>
              </div>
              {!dictation.supported && <p className="muted small">{TYPING_HINT}</p>}
              {phase === 'waiting' && <div className="status-line" role="status">Người đối thoại đang trả lời…</div>}
              {phase === 'evaluating' && <div className="status-line" role="status">Đang chuẩn bị nhận xét…</div>}
            </div>
          )}
          {shadowing && PRONUNCIATION_ON && ['answering', 'checking'].includes(phase) && (
            <Pronunciation key={lineNo} itemId={item.id} line={lineNo} onStart={() => dictation.stop(true)} />
          )}
        </div>

        <aside className="room-side">
          {(item.goal || item.words?.length > 0) && (
            <div className="card tips">
              <h3><Icon name="info" size={15} /> Gợi ý</h3>
              {item.goal && <p className="small">{item.goal}</p>}
              {item.words?.length > 0 && <div className="word-chips" lang="en">{item.words.map((w) => <span key={w} className="tag">{w}</span>)}</div>}
            </div>
          )}
          {shadowing && (
            <div className="card tips">
              <h3><Icon name="info" size={15} /> Cách luyện</h3>
              <ol><li>Nghe câu một đến hai lần</li><li>Nói lại ngay, theo đúng nhịp</li><li>Xem từ nào bị thiếu rồi nói lại</li></ol>
            </div>
          )}
          {talking && (
            <div className="card transcript">
              <h3>Cuộc trò chuyện</h3>
              <div className="chat-list" ref={listRef} lang="en">
                {turns.map((t, i) => <div key={i} className={`msg ${t.who === 'me' ? 'candidate' : 'interviewer'}`}><p>{t.text}</p></div>)}
                {phase === 'waiting' && <div className="msg interviewer typing"><span /><span /><span /></div>}
              </div>
              <p className="muted small">{said.length}/{total} lượt nói</p>
              {said.length > 0 && canAnswer && <button className="btn btn-ghost small" onClick={finishEarly}>Kết thúc và xem nhận xét</button>}
            </div>
          )}
        </aside>
      </div>

      <VoiceConsent open={dictation.needsConsent} onClose={() => dictation.setNeedsConsent(false)} onAgree={dictation.start} />
      <Modal
        open={confirmExit}
        title="Dừng buổi luyện nói?"
        onClose={() => setConfirmExit(false)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setConfirmExit(false)}>Ở lại</button>
            <button className="btn btn-danger-ghost" onClick={leave}>Bỏ buổi này</button>
          </>
        }
      >
        <p>Những gì bạn vừa nói sẽ không được lưu.</p>
      </Modal>
    </section>
  )
}
