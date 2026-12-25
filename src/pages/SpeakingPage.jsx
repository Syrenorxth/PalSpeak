// Luyện nói tiếng Anh: chọn trình độ và hoạt động → phòng luyện → nhận xét (lưu riêng, không cộng vào điểm phỏng vấn).
import { useState } from 'react'
import { AppShell } from '../components/Layout.jsx'
import { EmptyState } from '../components/Feedback.jsx'
import Icon from '../components/Icons.jsx'
import SpeakingHistory, { speakingTitle } from '../components/SpeakingHistory.jsx'
import SpeakingRoom from '../screens/SpeakingRoom.jsx'
import SpeakingResult from '../screens/SpeakingResult.jsx'
import { Link, navigate } from '../router.jsx'
import { useApp } from '../context/AppContext.jsx'
import { ACTIVITIES, SPEAKING_LEVELS, findItem, isLevel, itemsOf, topicOfDay } from '../data/speaking.js'
import { AI_ENABLED } from '../lib/aiClient.js'
import { awardBadges } from '../lib/achievements.js'
import { recordSpeaking } from '../lib/progress.js'
import { fmtDateTime } from '../lib/format.js'
import { DEFAULT_PREFS } from '../services/auth.js'
import { rememberEntry } from '../services/remote.js'
import { newId } from '../services/storage.js'

export default function SpeakingPage({ id, entry, query }) {
  const { user, progress, setProgress, sync, toast } = useApp()
  const [level, setLevel] = useState(() => (isLevel(query.level) ? query.level : progress.speaking[0]?.level || 'a2'))
  // Từ trang nhận xét, "Luyện lại" mở thẳng bài đó.
  const [setup, setSetup] = useState(() => {
    const item = findItem(query.activity, query.item)
    return item && !(ACTIVITIES[query.activity].needsAi && !AI_ENABLED) ? setupOf(query.activity, item, item.level || level) : null
  })

  function setupOf(activity, item, lv) {
    return { activity, item, level: lv, mode: AI_ENABLED ? 'ai' : 'demo', voice: { ...DEFAULT_PREFS, ...user.prefs }.voice }
  }
  const start = (activity, item) => { setSetup(setupOf(activity, item, level)); window.scrollTo(0, 0) }

  if (id) {
    if (!entry) {
      return (
        <AppShell title="Không tìm thấy buổi luyện nói">
          <div className="card"><EmptyState icon="search" title="Buổi này không còn trong lịch sử" action={<Link to="/speaking" className="btn btn-primary">Về Luyện nói</Link>}>Lịch sử chỉ giữ 50 buổi luyện nói gần nhất.</EmptyState></div>
        </AppShell>
      )
    }
    return (
      <AppShell title="Nhận xét buổi luyện nói" subtitle={`${ACTIVITIES[entry.activity].name} · ${speakingTitle(entry)} · ${fmtDateTime(entry.at)}`}>
        <SpeakingResult entry={entry} onHome={() => navigate('/speaking')} onRetry={() => navigate(`/speaking?activity=${entry.activity}&item=${entry.itemId}&level=${entry.level}`)} />
      </AppShell>
    )
  }

  if (setup) {
    const finish = ({ turns, result, evaluation }) => {
      const done = { id: newId(), activity: setup.activity, itemId: setup.item.id, level: setup.level, turns, result }
      if (user.remote) {
        rememberEntry({ at: new Date().toISOString(), ...done })
        sync({ type: 'session', body: { id: done.id, at: new Date().toISOString(), kind: 'speaking', activity: done.activity, itemId: done.itemId, level: done.level, turns, evaluation } })
      }
      const { progress: next, newly } = awardBadges(recordSpeaking(progress, done))
      setProgress(next)
      newly.forEach((b) => toast(`Huy hiệu mới: ${b.name}`, 'badge'))
      navigate(`/speaking/${done.id}`)
    }
    return (
      <AppShell title="Luyện nói tiếng Anh" focus>
        <SpeakingRoom setup={setup} onFinish={finish} onExit={() => { setSetup(null); if (query.activity) navigate('/speaking') }} />
      </AppShell>
    )
  }

  const today = topicOfDay(level)
  const others = itemsOf('topic', level).filter((t) => t.id !== today.id)
  return (
    <AppShell title="Luyện nói tiếng Anh" subtitle="Nói mỗi ngày vài phút, xem lại ngữ pháp, từ vựng và tốc độ">
      <div className="toolbar" role="group" aria-label="Trình độ">
        <div className="chips">
          {SPEAKING_LEVELS.map((l) => <button key={l.id} className={`chip ${level === l.id ? 'on' : ''}`} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}>{l.name} · {l.cefr}</button>)}
        </div>
        <span className="muted small">{SPEAKING_LEVELS.find((l) => l.id === level).hint}</span>
      </div>

      <div className="grid grid-2">
        <section className="card speak-card">
          <Head id="topic" />
          <p className="speak-today" lang="en">{today.text}</p>
          <p className="muted small">{today.vi}</p>
          <button className="btn btn-accent" onClick={() => start('topic', today)}><Icon name="mic" size={16} /> Nói về chủ đề hôm nay</button>
          <details><summary>Chủ đề khác</summary><Items list={others} label={(t) => t.text} onPick={(t) => start('topic', t)} /></details>
        </section>
        <section className="card speak-card">
          <Head id="roleplay" />
          <Items list={itemsOf('roleplay', level)} label={(r) => r.title} onPick={(r) => start('roleplay', r)} />
        </section>
        <section className="card speak-card">
          <Head id="shadowing" />
          <Items list={itemsOf('shadowing', level)} label={(s) => s.title} vi onPick={(s) => start('shadowing', s)} />
        </section>
        <section className="card speak-card">
          <Head id="free" />
          {AI_ENABLED
            ? <button className="btn btn-primary" onClick={() => start('free', findItem('free'))}><Icon name="chat" size={16} /> Bắt đầu trò chuyện</button>
            : <p className="tip"><Icon name="info" size={16} /><span>Hoạt động này cần chế độ AI nên chưa dùng được ở bản demo. Ba hoạt động còn lại chạy được cả khi không có mạng.</span></p>}
        </section>
      </div>

      <h2 className="section-title">Buổi luyện nói gần đây</h2>
      <div className="card"><SpeakingHistory list={progress.speaking.slice(0, 5)} link={false} /></div>
    </AppShell>
  )
}

function Head({ id }) {
  const a = ACTIVITIES[id]
  return <><h2 className="block-title"><Icon name={a.icon} size={18} /> {a.name}</h2><p className="muted small">{a.desc}</p></>
}

function Items({ list, label, vi = false, onPick }) {
  return (
    <div className="stack">
      {list.map((x) => (
        <button key={x.id} className="option" onClick={() => onPick(x)}>
          <span className="option-title" lang={vi ? undefined : 'en'}>{label(x)}</span>
          <span className="option-desc">{x.vi || `${x.lines.length} câu`}</span>
        </button>
      ))}
    </div>
  )
}
