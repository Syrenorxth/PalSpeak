import { useState } from 'react'
import { AppShell } from '../components/Layout.jsx'
import { Avatar } from '../components/Brand.jsx'
import { Confirm } from '../components/Feedback.jsx'
import Icon from '../components/Icons.jsx'
import ClassMembership from '../components/ClassMembership.jsx'
import AccessCode from '../components/AccessCode.jsx'
import { AI_ENABLED } from '../lib/aiClient.js'
import { removeDraft } from '../services/drafts.js'
import { navigate } from '../router.jsx'
import { useApp } from '../context/AppContext.jsx'
import PasswordCard from '../components/PasswordCard.jsx'
import { api } from '../services/remote.js'
import { DEFAULT_PREFS } from '../services/auth.js'
import { CAREERS, DEFAULT_CAREER } from '../data/content.js'
import { resetProgress } from '../lib/progress.js'
import { STT_SUPPORTED, TTS_SUPPORTED } from '../lib/speech.js'
import { hasConsent, setConsent } from '../lib/consent.js'
import { fmtDate, downloadFile } from '../lib/format.js'

const CONSENT_NAMES = { voice: 'nhận diện giọng nói', pronunciation: 'chấm phát âm' }
const THEMES = [['light', 'Sáng', 'sun'], ['dark', 'Tối', 'moon'], ['system', 'Theo hệ thống', 'monitor']]

export default function ProfilePage() {
  const { user, progress, setProgress, sync, updateUser, deleteAccount, logout, theme, setTheme, toast } = useApp()
  const isSchool = user.role === 'school'
  const [form, setForm] = useState({
    name: user.name || '',
    email: user.email || '',
    school: user.school || '',
    major: user.major || '',
    year: user.year || '',
    career: user.career || DEFAULT_CAREER,
    position: user.position || 'Intern',
    target: user.target || '',
    interviewDate: user.interviewDate || '',
    classCode: user.classCode || '',
    title: user.title || ''
  })
  const [prefs, setPrefs] = useState({ ...DEFAULT_PREFS, ...user.prefs })
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [agreed, setAgreed] = useState(() => Object.keys(CONSENT_NAMES).filter(hasConsent))
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = async (patch, msg) => {
    setBusy(true)
    try {
      await updateUser(patch)
      toast(msg, 'success')
    } catch (e) {
      toast(e.message, 'warn')
    }
    setBusy(false)
  }

  const attempt = async (work) => {
    setBusy(true)
    try {
      await work()
    } catch (e) {
      toast(e.message, 'warn')
    }
    setBusy(false)
  }
  const exportData = () => attempt(async () => {
    const data = user.remote ? await api('me/export') : { user, progress }
    downloadFile(`palspeak-du-lieu-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json')
  })
  const leave = (options) => attempt(async () => { navigate('/'); await logout(options) })

  return (
    <AppShell title="Hồ sơ & cài đặt" subtitle="Quản lý thông tin cá nhân và tùy chọn luyện tập">
      <div className="profile-head card">
        <Avatar name={user.name} size={72} />
        <div>
          <h2>{user.name}</h2>
          <p className="muted">{user.email} · {isSchool ? 'Tài khoản nhà trường' : 'Sinh viên'}{user.demo ? ' · Tài khoản demo' : ''}</p>
          <p className="muted small">Tham gia từ {fmtDate(user.createdAt)}</p>
        </div>
      </div>

      <div className="profile-grid">
        <section className="card">
          <h3 className="block-title"><Icon name="user" size={16} /> Thông tin {isSchool ? 'người phụ trách' : 'cá nhân'}</h3>
          <form className="form" onSubmit={(e) => { e.preventDefault(); save(form, 'Đã lưu hồ sơ.') }}>
            <div className="field-grid">
              <label className="field"><span>Họ và tên</span><input value={form.name} onChange={set('name')} /></label>
              <label className="field"><span>Email</span><input type="email" value={form.email} onChange={set('email')} readOnly={user.remote} /></label>
            </div>
            <label className="field"><span>Trường</span><input value={form.school} onChange={set('school')} readOnly={isSchool && user.remote} /></label>
            {isSchool ? (
              <label className="field"><span>Chức vụ</span><input value={form.title} onChange={set('title')} /></label>
            ) : (
              <>
                <div className="field-grid">
                  <label className="field"><span>Chuyên ngành</span><input value={form.major} onChange={set('major')} /></label>
                  <label className="field"><span>Năm học</span><input value={form.year} onChange={set('year')} /></label>
                </div>
                <div className="field-grid">
                  <label className="field">
                    <span>Ngành ứng tuyển</span>
                    <select value={form.career} onChange={set('career')}>{CAREERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  </label>
                  <label className="field">
                    <span>Vị trí ứng tuyển</span>
                    <select value={form.position} onChange={set('position')}><option>Intern</option><option>Fresher</option></select>
                  </label>
                  <label className="field"><span>Ngày phỏng vấn dự kiến</span><input type="date" value={form.interviewDate} onChange={set('interviewDate')} /></label>
                </div>
                <div className="field-grid">
                  <label className="field"><span>Mục tiêu</span><input value={form.target} onChange={set('target')} /></label>
                  {!user.remote && <label className="field"><span>Mã lớp <small>(minh họa)</small></span><input value={form.classCode} onChange={(e) => setForm((f) => ({ ...f, classCode: e.target.value.toUpperCase() }))} /></label>}
                </div>
              </>
            )}
            <div><button className="btn btn-primary" disabled={busy}>Lưu thay đổi</button></div>
          </form>
        </section>

        <div className="stack">
          {!isSchool && (
            <section className="card">
              <h3 className="block-title"><Icon name="sliders" size={16} /> Tùy chọn luyện tập mặc định</h3>
              <span className="field-label">Ngôn ngữ phỏng vấn</span>
              <div className="chips">
                <button aria-pressed={prefs.language === 'en'} className={`chip ${prefs.language === 'en' ? 'on' : ''}`} onClick={() => setPrefs((p) => ({ ...p, language: 'en' }))}>English</button>
                <button aria-pressed={prefs.language === 'vi'} className={`chip ${prefs.language === 'vi' ? 'on' : ''}`} onClick={() => setPrefs((p) => ({ ...p, language: 'vi' }))}>Tiếng Việt</button>
              </div>
              <label className="switch">
                <input type="checkbox" checked={prefs.voice} disabled={!TTS_SUPPORTED} onChange={(e) => setPrefs((p) => ({ ...p, voice: e.target.checked }))} />
                <span>Đọc câu hỏi thành tiếng</span>
              </label>
              <label className="switch">
                <input type="checkbox" checked={prefs.timeChallenge} onChange={(e) => setPrefs((p) => ({ ...p, timeChallenge: e.target.checked }))} />
                <span>Bật giới hạn thời gian mỗi câu</span>
              </label>
              <p className="muted small">
                Trình duyệt: đọc thành tiếng {TTS_SUPPORTED ? 'được hỗ trợ' : 'không hỗ trợ'} · trả lời bằng micro {STT_SUPPORTED ? 'được hỗ trợ' : 'cần Chrome hoặc Edge'}.
              </p>
              {agreed.map((kind) => (
                <p key={kind} className="muted small">
                  Bạn đã đồng ý gửi bản ghi âm lên máy chủ để {CONSENT_NAMES[kind]}.{' '}
                  <button className="link-btn" onClick={() => { setConsent(kind, false); sync({ type: 'consent', kind, granted: false }); setAgreed((a) => a.filter((k) => k !== kind)); toast('Đã rút lại đồng ý ghi âm.') }}>Rút lại đồng ý</button>
                </p>
              ))}
              <button className="btn btn-primary small" disabled={busy} onClick={() => save({ prefs }, 'Đã lưu tùy chọn luyện tập.')}>Lưu tùy chọn</button>
            </section>
          )}

          {!isSchool && user.remote && <ClassMembership />}

          {user.remote && <PasswordCard />}

          {!isSchool && AI_ENABLED && !user.remote && (
            <section className="card">
              <h3 className="block-title"><Icon name="sparkles" size={16} /> Chế độ AI</h3>
              <AccessCode onSaved={() => toast('Đã lưu mã truy cập AI trên trình duyệt này.', 'success')} />
            </section>
          )}

          <section className="card">
            <h3 className="block-title"><Icon name="monitor" size={16} /> Giao diện</h3>
            <div className="segmented">
              {THEMES.map(([k, label, icon]) => (
                <button key={k} aria-pressed={theme === k} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}><Icon name={icon} size={16} /> {label}</button>
              ))}
            </div>
          </section>

          <section className="card">
            <h3 className="block-title"><Icon name="shield" size={16} /> Dữ liệu & tài khoản</h3>
            {!isSchool && !user.remote && (
              <label className="switch">
                <input id="presenter" type="checkbox" checked={progress.presenter} onChange={() => setProgress((p) => ({ ...p, presenter: !p.presenter }))} />
                <span>Chế độ trình bày: mở khóa toàn bộ doanh nghiệp và chủ đề</span>
              </label>
            )}
            <div className="btn-list">
              <button className="btn btn-ghost small" onClick={exportData}><Icon name="download" size={16} /> Tải dữ liệu của tôi (JSON)</button>
              {!isSchool && <button className="btn btn-ghost small" onClick={() => setConfirm('reset')}><Icon name="refresh" size={16} /> Xóa toàn bộ tiến độ</button>}
              <button className="btn btn-ghost small" disabled={busy} onClick={() => leave()}><Icon name="logout" size={16} /> Đăng xuất</button>
              {user.remote && <button className="btn btn-ghost small" disabled={busy} onClick={() => leave({ all: true })}><Icon name="logout" size={16} /> Đăng xuất mọi thiết bị</button>}
              <button className="btn btn-danger-ghost small" onClick={() => setConfirm('delete')}><Icon name="trash" size={16} /> Xóa tài khoản</button>
            </div>
          </section>
        </div>
      </div>

      <Confirm
        open={confirm === 'reset'}
        title="Xóa toàn bộ tiến độ?"
        body="Điểm rèn luyện, huy hiệu, lịch sử phỏng vấn và luyện nói sẽ bị xóa. Không thể hoàn tác."
        confirmLabel="Xóa tiến độ"
        danger
        onConfirm={() => { setProgress(resetProgress()); sync({ type: 'reset' }); removeDraft(user.id); toast('Đã xóa tiến độ.') }}
        onClose={() => setConfirm(null)}
      />
      <Confirm
        open={confirm === 'delete'}
        title="Xóa tài khoản?"
        body={user.remote ? 'Tài khoản, câu trả lời, điểm và mọi dữ liệu khác của bạn sẽ bị xóa khỏi máy chủ PalSpeak. Không thể hoàn tác.' : 'Tài khoản và toàn bộ dữ liệu luyện tập sẽ bị xóa khỏi trình duyệt này. Không thể hoàn tác.'}
        confirmLabel="Xóa tài khoản"
        danger
        onConfirm={() => attempt(async () => { navigate('/'); await deleteAccount(); toast('Đã xóa tài khoản.') })}
        onClose={() => setConfirm(null)}
      />
    </AppShell>
  )
}
