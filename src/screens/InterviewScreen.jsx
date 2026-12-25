import { useCallback, useEffect, useRef, useState } from 'react'
import { COMPANIES, PERSONAS, TOPICS } from '../data/content.js'
import { createEngine } from '../lib/interviewEngine.js'
import { AI_MODE, MODES, modeOf } from '../lib/modes.js'
import { countWords } from '../lib/text.js'
import { speak, stopSpeaking, useDictation, useHoldSubmit, TTS_SUPPORTED, TYPING_HINT } from '../lib/speech.js'
import { Avatar } from '../components/Brand.jsx'
import VoiceConsent from '../components/VoiceConsent.jsx'
import AccessCode from '../components/AccessCode.jsx'
import { Modal } from '../components/Feedback.jsx'
import Icon, { MicIcon, SpeakerIcon } from '../components/Icons.jsx'
import { useApp } from '../context/AppContext.jsx'
import { removeDraft, saveDraft } from '../services/drafts.js'

const KIND_LABEL = { followup: 'Câu hỏi đào sâu', situation: 'Tình huống thay đổi', reverse: 'Câu hỏi cuối buổi · không tính điểm' }

const TIPS = {
  behavior: ['Bối cảnh: chuyện xảy ra ở đâu, khi nào', 'Nhiệm vụ: bạn chịu trách nhiệm gì', 'Hành động: chính bạn đã làm gì', 'Kết quả: con số, bài học'],
  tech: ['Định nghĩa ngắn gọn', 'Ví dụ từ dự án của bạn', 'So sánh, đánh đổi: khi nào nên dùng'],
  incident: ['Bình tĩnh, xác nhận và khoanh vùng vấn đề', 'Tìm nguyên nhân', 'Khắc phục hoặc đề xuất giải pháp', 'Báo cáo, phòng tránh lặp lại'],
  situation: ['Xác nhận lại yêu cầu mới', 'Sắp xếp ưu tiên', 'Nói rõ rủi ro và đề xuất phương án'],
  reverse: ['Hỏi về công việc, nhóm hoặc lộ trình học tập', 'Tránh hỏi ngay về lương thưởng ở vòng đầu']
}

// Mỗi lần chờ bộ máy phỏng vấn là một bước có thể gọi lại y nguyên khi lỗi.
const PHASE_OF = { start: 'starting', reply: 'waiting', evaluate: 'evaluating' }
const ERROR_TITLE = { start: 'Chưa bắt đầu được buổi phỏng vấn.', reply: 'Chưa gửi được câu trả lời.', evaluate: 'Chưa chấm được điểm.' }

// draft: bản nháp của buổi đang dở (services/drafts.js), để làm tiếp từ đúng chỗ đã dừng.
export default function InterviewScreen({ setup, draft = null, onFinish, onExit }) {
  const { user, toast } = useApp()
  // Buổi tạo từ CV và JD (setup.custom) không gắn với doanh nghiệp mô phỏng hay chủ đề nào.
  const company = setup.custom ? { name: setup.custom.company || 'Nhà tuyển dụng' } : COMPANIES.find((c) => c.id === setup.companyId)
  const persona = PERSONAS[setup.personaId]
  const topic = TOPICS.find((t) => t.id === setup.topicId)
  const sessionLabel = setup.custom ? `${setup.custom.role} · Theo CV & JD` : `${setup.position} · Chủ đề ${topic.id}: ${topic.name}`

  const [messages, setMessages] = useState(draft?.messages || [])
  const [input, setInput] = useState(draft?.input || '')
  const [phase, setPhase] = useState(draft ? PHASE_OF[draft.step?.name] || 'answering' : 'starting') // starting | answering | waiting | evaluating | error
  const [error, setError] = useState(null)
  const [mode, setMode] = useState(setup.mode)
  const [draftOk, setDraftOk] = useState(true)
  const [confirmExit, setConfirmExit] = useState(false)
  const [askId, setAskId] = useState(draft && !draft.step ? 1 : 0)
  const [timeLeft, setTimeLeft] = useState(null)
  const [speakingIdx, setSpeakingIdx] = useState(null)
  const [plan, setPlan] = useState([])

  const engineRef = useRef(null)
  const stepRef = useRef(draft?.step || null) // bước đang chờ hoặc vừa lỗi: { name, said }
  const abortRef = useRef(null)
  const resumeTimeRef = useRef(draft?.timeLeft ?? null)
  const submitRef = useRef(null)
  const inputRef = useRef('')
  const listRef = useRef(null)
  const phaseRef = useRef(phase)
  const speakingRef = useRef(false)
  const spokenRef = useRef(false) // câu trả lời hiện tại có dùng micro không
  phaseRef.current = phase
  inputRef.current = input

  // ---------- Speech-to-Text ----------
  const dictation = useDictation(setup.language, (text) => {
    spokenRef.current = true
    setInput((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text))
  })

  const hold = useHoldSubmit(dictation, submitRef)

  // ---------- Text-to-Speech ----------
  const readAloud = useCallback((text, idx) => {
    speakingRef.current = true
    setSpeakingIdx(idx)
    speak(text, setup.language, {
      onEnd: () => {
        speakingRef.current = false
        setSpeakingIdx(null)
      }
    })
  }, [setup.language])

  const countRef = useRef(0)
  useEffect(() => { countRef.current = messages.length }, [messages])

  const pushInterviewer = useCallback((msgs) => {
    const lastIdx = countRef.current + msgs.length - 1
    countRef.current += msgs.length
    setMessages((m) => [...m, ...msgs])
    resumeTimeRef.current = null
    if (setup.voice && TTS_SUPPORTED) readAloud(msgs.map((x) => x.text).join(' '), lastIdx)
    if (msgs.some((x) => x.ask)) setAskId((n) => n + 1)
  }, [setup.voice, readAloud])

  // Chạy một bước của buổi phỏng vấn. Trả lời đến muộn (đã thoát) bị bỏ qua.
  const run = async (step) => {
    const { signal } = abortRef.current
    const engine = engineRef.current
    stepRef.current = step
    phaseRef.current = PHASE_OF[step.name]
    setError(null)
    setPhase(PHASE_OF[step.name])
    try {
      if (step.name === 'evaluate') {
        const result = await engine.evaluate()
        if (signal.aborted) return
        abortRef.current.abort() // xong buổi: không lưu nháp thêm nữa
        stopSpeaking()
        removeDraft(user.id)
        onFinish(result, engine.record())
        return
      }
      const { done, messages: next } = step.name === 'start'
        ? { done: false, messages: await engine.start() }
        : await engine.reply(step.said.text, step.said.timedOut, step.said.spoken)
      if (signal.aborted) return
      pushInterviewer(next)
      if (done) {
        run({ name: 'evaluate' })
      } else {
        stepRef.current = null
        setPhase('answering')
      }
    } catch (e) {
      if (signal.aborted) return
      setError({ step: step.name, code: e?.code, text: e?.message || 'Lỗi không xác định.' })
      setPhase('error')
    }
  }

  const switchToDemo = () => {
    engineRef.current = engineRef.current.toDemo()
    setMode('demo')
    run(stepRef.current)
  }

  // Mở đầu hoặc làm tiếp buổi phỏng vấn; rời trang thì hủy mọi yêu cầu đang chờ.
  useEffect(() => {
    const controller = new AbortController()
    abortRef.current = controller
    // Đợi một nhịp để StrictMode (chạy effect hai lần khi phát triển) không gọi AI hai lần.
    const id = setTimeout(() => {
      engineRef.current = createEngine(setup, { signal: controller.signal, saved: draft?.engine })
      setPlan(engineRef.current.plan)
      const step = draft ? draft.step : { name: 'start' }
      if (step) run(step)
    }, 0)
    return () => {
      clearTimeout(id)
      controller.abort()
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Tự cuộn xuống tin nhắn mới nhất
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, phase, dictation.interim])

  const submit = (timedOut = false) => {
    if (phaseRef.current !== 'answering' || !engineRef.current || hold(timedOut)) return
    const pending = dictation.interim.trim()
    const text = [inputRef.current.trim(), pending].filter(Boolean).join(' ')
    if (!text && !timedOut) return
    if (dictation.listening) dictation.stop(true)
    stopSpeaking()
    speakingRef.current = false
    setSpeakingIdx(null)
    const spoken = spokenRef.current
    spokenRef.current = false
    setTimeLeft(null)
    countRef.current += 1
    setMessages((m) => [...m, { role: 'candidate', text: text || '(Hết giờ, chưa kịp trả lời)', timedOut, spoken }])
    setInput('')
    run({ name: 'reply', said: { text, timedOut, spoken } }) // đổi phaseRef ngay nên không gửi trùng được
  }
  submitRef.current = submit

  // Đồng hồ cho thử thách giới hạn thời gian (tạm dừng khi đang đọc câu hỏi)
  useEffect(() => {
    if (!setup.timeChallenge || askId === 0) return
    setTimeLeft(resumeTimeRef.current ?? persona.timeLimit)
    const id = setInterval(() => {
      setTimeLeft((t) => (t === null || t <= 0 || speakingRef.current ? t : t - 1))
    }, 1000)
    return () => clearInterval(id)
  }, [askId, setup.timeChallenge, persona.timeLimit])

  // Hết giờ thì tự gửi phần đang viết hoặc đang nói
  useEffect(() => {
    if (timeLeft === 0) submitRef.current(true)
  }, [timeLeft])

  // Lưu nháp sau mỗi thay đổi để tải lại trang không mất buổi phỏng vấn
  useEffect(() => {
    if (!messages.length || !engineRef.current || abortRef.current?.signal.aborted) return
    const engine = engineRef.current
    setDraftOk(saveDraft(user.id, { setup: { ...setup, mode: engine.mode }, engine: engine.pack(), messages, input, step: stepRef.current, timeLeft }))
  }, [messages, input, phase, mode, timeLeft, setup, user.id])

  useEffect(() => {
    if (!draftOk) toast('Trình duyệt không lưu được bản nháp. Đừng tải lại trang trước khi xong buổi phỏng vấn.', 'warn')
  }, [draftOk, toast])

  const answered = messages.filter((m) => m.role === 'candidate').length
  const hasWork = answered > 0 || Boolean(input.trim())

  // Hỏi lại trước khi đóng hoặc tải lại trang
  useEffect(() => {
    if (!hasWork) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasWork])

  const onKey = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      submit(false)
    }
  }

  const toggleMic = () => {
    if (dictation.listening) dictation.stop()
    else {
      stopSpeaking()
      speakingRef.current = false
      setSpeakingIdx(null)
      dictation.start()
    }
  }

  const leave = (keepDraft) => {
    abortRef.current.abort()
    stopSpeaking()
    dictation.stop(true)
    // Chưa có câu hỏi nào thì buổi này chưa lưu gì: không được xóa bản nháp của buổi trước.
    if (!keepDraft && messages.length) removeDraft(user.id)
    onExit()
  }

  const label = engineRef.current ? modeOf(engineRef.current.label()) : mode === 'ai' ? AI_MODE : MODES.demo
  const pct = timeLeft !== null ? (timeLeft / persona.timeLimit) * 100 : 100
  const canAnswer = phase === 'answering'
  const idx = messages.length ? engineRef.current?.index() ?? null : null
  let currentIdx = -1
  messages.forEach((m, i) => { if (m.role === 'interviewer' && m.ask) currentIdx = i })
  const current = messages[currentIdx]
  const kind = current?.kind === 'reverse' ? 'reverse' : current?.kind === 'situation' ? 'situation' : idx !== null && plan[idx] ? plan[idx].kind : null

  const status =
    phase === 'starting' ? 'Đang vào phòng…'
      : phase === 'waiting' ? 'Đang lắng nghe và suy nghĩ…'
        : phase === 'evaluating' ? 'Đang chấm điểm và chuẩn bị nhận xét…'
          : phase === 'error' ? 'Đang tạm dừng'
            : speakingIdx !== null ? 'Đang nói…'
              : dictation.listening ? 'Đang nghe bạn trả lời…'
                : 'Đang chờ bạn trả lời'

  const R = 26
  const C = 2 * Math.PI * R

  return (
    <section className="room">
      <div className="room-top">
        <div className="room-title">
          <span className="live-dot" />
          <strong>{company.name}</strong>
          <span className="muted">· {sessionLabel}</span>
        </div>
        <div className="room-top-right">
          <span className="chip-static"><Icon name="globe" size={14} /> {setup.language === 'vi' ? 'Tiếng Việt' : 'English'}</span>
          <span className="chip-static"><Icon name={label.icon} size={14} /> {label.name}</span>
          <button className="btn btn-end small" onClick={() => (hasWork ? setConfirmExit(true) : leave(false))}><Icon name="phoneOff" size={16} /> Kết thúc</button>
        </div>
      </div>

      <div className="room-grid">
        <div className="room-main">
          <div className={`stage ${speakingIdx !== null ? 'is-speaking' : ''} ${dictation.listening ? 'is-listening' : ''} ${phase === 'waiting' || phase === 'starting' ? 'is-thinking' : ''}`}>
            {setup.timeChallenge && timeLeft !== null && canAnswer && (
              <div className={`stage-timer ${timeLeft <= 10 ? 'urgent' : ''}`} title={speakingIdx !== null ? 'Đồng hồ tạm dừng khi đang đọc câu hỏi' : `Còn ${timeLeft} giây`}>
                <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
                  <circle cx="32" cy="32" r={R} className="t-track" />
                  <circle cx="32" cy="32" r={R} className="t-value" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 32 32)" />
                </svg>
                <span>{speakingIdx !== null ? <Icon name="speaker" size={16} /> : timeLeft}</span>
              </div>
            )}
            <div className="stage-avatar">
              <span className="pulse p1" />
              <span className="pulse p2" />
              <Avatar name={persona.name} size={104} />
            </div>
            <div className="stage-name">{persona.name}</div>
            <div className="stage-role">{persona.role} · {company.name}</div>
            <div className="stage-status">
              <div className={`wave ${speakingIdx !== null ? 'on' : ''}`}><span /><span /><span /><span /><span /></div>
              {status}
            </div>
            <div className={`self-tile ${dictation.listening ? 'on' : ''}`}>
              <Icon name="user" size={18} />
              <span>Bạn</span>
              <span className="self-mic"><Icon name="mic" size={13} /></span>
            </div>
          </div>

          <div className="card caption">
            {current ? (
              <>
                <div className="caption-head">
                  <span className="caption-label">{KIND_LABEL[current.kind] || 'Câu hỏi'}</span>
                  {TTS_SUPPORTED && (
                    <button className="listen" onClick={() => readAloud(current.text, currentIdx)}>
                      <SpeakerIcon /> {speakingIdx === currentIdx ? 'Đang đọc…' : 'Nghe lại'}<span className="sr-only"> câu hỏi</span>
                    </button>
                  )}
                </div>
                <p className="caption-text">{current.text}</p>
              </>
            ) : (
              <p className="caption-text muted">Người phỏng vấn đang vào phòng…</p>
            )}
          </div>

          {phase === 'error' ? (
            <div className="card error-box" role="alert">
              <strong><Icon name="alert" size={16} /> {ERROR_TITLE[error.step]}</strong>
              <p>{error.text}</p>
              {answered > 0 && <p>Các câu bạn đã trả lời vẫn được giữ nguyên.</p>}
              {error.code === 'access' && <AccessCode buttonLabel="Lưu mã và thử lại" onSaved={() => run(stepRef.current)} />}
              <div className="actions left">
                {error.code !== 'access' && <button className="btn btn-primary small" onClick={() => run(stepRef.current)}>Thử lại</button>}
                {mode === 'ai' && <button className="btn btn-ghost small" onClick={switchToDemo}>Tiếp tục ở chế độ demo</button>}
              </div>
            </div>
          ) : (
            <div className="card composer">
              <textarea
                id="answer"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                placeholder={canAnswer ? 'Nhập câu trả lời, hoặc bấm micro để nói… (Ctrl + Enter để gửi)' : phase === 'evaluating' ? 'Đang chấm điểm…' : 'Chờ người phỏng vấn…'}
                disabled={!canAnswer || dictation.transcribing}
                rows={4}
              />
              {dictation.listening && (
                <div className="live-transcript">
                  <span className="rec-dot" /> Đang nghe… {dictation.interim && <em>{dictation.interim}</em>}
                </div>
              )}
              {dictation.transcribing && <div className="live-transcript" role="status">Đang chuyển lời nói thành chữ…</div>}
              {dictation.error && <div className="mic-error"><Icon name="alert" size={14} /> {dictation.error}</div>}
              <div className="composer-bar">
                <div className="composer-left">
                  <button
                    className={`btn mic ${dictation.listening ? 'on' : ''}`}
                    onClick={toggleMic}
                    disabled={!canAnswer || !dictation.supported || dictation.transcribing}
                    title={dictation.supported ? 'Trả lời bằng giọng nói' : 'Trình duyệt chưa hỗ trợ nhận diện giọng nói, hãy dùng Chrome hoặc Edge'}
                  >
                    <MicIcon /> {dictation.listening ? 'Dừng nói' : 'Nói câu trả lời'}
                  </button>
                  <span className="muted small">{countWords(input)} từ</span>
                  {setup.timeChallenge && timeLeft !== null && canAnswer && (
                    <span className={`time-pill ${timeLeft <= 10 ? 'urgent' : ''}`}>
                      <Icon name="clock" size={13} /> {speakingIdx !== null ? 'Tạm dừng khi đang đọc' : `Còn ${timeLeft} giây`}
                    </span>
                  )}
                </div>
                <button className="btn btn-accent" onClick={() => submit(false)} disabled={!canAnswer || dictation.transcribing || !(input.trim() || dictation.interim.trim() || (dictation.viaServer && dictation.listening))}>
                  <Icon name="send" size={16} /> Gửi câu trả lời
                </button>
              </div>
              {!dictation.supported && (
                <p className="muted small">{TYPING_HINT}</p>
              )}
            </div>
          )}
        </div>

        <aside className="room-side">
          <div className="card agenda">
            <h3>Trình tự buổi phỏng vấn</h3>
            <ol>
              {plan.map((q, i) => (
                <li key={i} className={idx === null ? '' : i < idx ? 'done' : i === idx ? 'current' : ''}>
                  <span className="agenda-dot">{idx !== null && i < idx ? <Icon name="check" size={12} /> : i + 1}</span>
                  {q.stage}
                </li>
              ))}
              <li className={idx !== null && idx >= plan.length ? 'current' : ''}>
                <span className="agenda-dot">?</span>
                Bạn hỏi lại nhà tuyển dụng
              </li>
            </ol>
            <p className="muted small">{answered} lượt trả lời{setup.timeChallenge ? ` · ${persona.timeLimit} giây/câu` : ''}</p>
          </div>

          {kind && TIPS[kind] && (
            <div className="card tips">
              <h3><Icon name="info" size={15} /> Gợi ý khung trả lời</h3>
              <ol>{TIPS[kind].map((t) => <li key={t}>{t}</li>)}</ol>
            </div>
          )}

          <div className="card transcript">
            <h3>Bản ghi hội thoại</h3>
            <div className="chat-list" ref={listRef}>
              {messages.map((m, i) => (
                <div key={i} className={`msg ${m.role} ${m.kind || ''} ${speakingIdx === i ? 'speaking' : ''}`}>
                  {KIND_LABEL[m.kind] && <span className="msg-label">{KIND_LABEL[m.kind]}</span>}
                  <p>{m.text}</p>
                  {m.role === 'interviewer' && TTS_SUPPORTED && (
                    <button className="listen" onClick={() => readAloud(m.text, i)}>
                      <SpeakerIcon /> {speakingIdx === i ? 'Đang đọc…' : 'Nghe'}<span className="sr-only"> lại câu này</span>
                    </button>
                  )}
                  {(m.spoken || m.timedOut) && (
                    <span className="msg-tags">
                      {m.spoken && <span className="msg-label light">Trả lời bằng giọng nói</span>}
                      {m.timedOut && <span className="msg-label warn">Hết giờ</span>}
                    </span>
                  )}
                </div>
              ))}
              {(phase === 'starting' || phase === 'waiting') && (
                <div className="msg interviewer typing"><span /><span /><span /></div>
              )}
              {phase === 'evaluating' && <div className="status-line">Đang chấm điểm và chuẩn bị nhận xét…</div>}
            </div>
          </div>
        </aside>
      </div>

      <VoiceConsent open={dictation.needsConsent} onClose={() => dictation.setNeedsConsent(false)} onAgree={dictation.start} />
      <Modal
        open={confirmExit}
        title="Dừng buổi phỏng vấn?"
        onClose={() => setConfirmExit(false)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setConfirmExit(false)}>Ở lại</button>
            <button className="btn btn-danger-ghost" onClick={() => leave(false)}>Bỏ buổi này</button>
            {draftOk && <button className="btn btn-primary" onClick={() => leave(true)}>Lưu và thoát</button>}
          </>
        }
      >
        <p>{draftOk ? 'Lưu lại thì bạn có thể làm tiếp trong 3 ngày trên trình duyệt này. ' : ''}Bỏ buổi này sẽ xóa các câu đã trả lời, không chấm điểm.</p>
      </Modal>
    </section>
  )
}
