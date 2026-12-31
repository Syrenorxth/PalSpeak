// Bảng điều khiển cho nhà trường (khách hàng B2B).
// Trường đã được duyệt lấy số liệu thật từ máy chủ; tài khoản nhà trường demo dùng DỮ LIỆU MẪU, có nhãn ở mọi tab.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AppShell } from '../components/Layout.jsx'
import { BarChart, Meter } from '../components/Charts.jsx'
import ScoreBar, { tone } from '../components/ScoreBar.jsx'
import { Confirm, EmptyState, Modal } from '../components/Feedback.jsx'
import Icon from '../components/Icons.jsx'
import { Link } from '../router.jsx'
import { useApp } from '../context/AppContext.jsx'
import { TOPICS } from '../data/content.js'
import { api } from '../services/remote.js'
import { addClass, localReport, pilotMetrics, weakestOf } from '../services/schoolData.js'
import { fmtDate, score1, downloadFile, toCsv } from '../lib/format.js'

const CRIT = { relevance: 'Relevance', clarity: 'Clarity', structure: 'Structure' }
const ADVICE = {
  relevance: 'nên tổ chức buổi chia sẻ về cách đọc mô tả công việc và trả lời đúng trọng tâm.',
  clarity: 'nên cho sinh viên luyện trả lời bằng giọng nói với giới hạn thời gian.',
  structure: 'nên tổ chức workshop về phương pháp STAR và khung trả lời câu hỏi chuyên môn.'
}
const TITLES = {
  overview: ['Tổng quan nhà trường', 'Tình hình luyện phỏng vấn của sinh viên'],
  students: ['Sinh viên', 'Theo dõi từng sinh viên theo lớp'],
  classes: ['Lớp & mã mời', 'Sinh viên nhập mã lớp trong Hồ sơ & cài đặt để vào đúng lớp'],
  pilot: ['Chỉ số thử nghiệm MVP', 'Đo các giả thuyết H1–H3 từ dữ liệu thật']
}

const NoStudents = () => (
  <div className="card">
    <EmptyState icon="users" title="Chưa có sinh viên nào vào lớp" action={<Link to="/school/classes" className="btn btn-primary">Tạo lớp và lấy mã mời</Link>}>
      Số liệu sẽ xuất hiện khi sinh viên nhập mã lớp và đồng ý chia sẻ kết quả luyện tập.
    </EmptyState>
  </div>
)

function Overview({ report }) {
  const { students, weeks, classes, modes = [] } = report
  const active = students.filter((s) => s.activated)
  // Sĩ số do nhà trường nhập có thể nhỏ hơn số sinh viên thật sự vào lớp.
  const enrolled = Math.max(students.length, report.sample ? 0 : classes.reduce((n, c) => n + c.size, 0))
  const practiced = students.filter((s) => s.sessions > 0)
  const sessions = students.reduce((n, s) => n + s.sessions, 0)
  // Điểm chỉ có ở sinh viên có buổi do AI thật chấm; buổi chấm bằng quy tắc chỉ được đếm số buổi (functions/_lib/school.js).
  const scored = practiced.filter((s) => s.avg !== null && s.avg !== undefined)
  const mean = (of) => (scored.length ? scored.reduce((n, s) => n + of(s), 0) / scored.length : null)
  const avgOf = (k) => mean((s) => s.criteria[k])
  const avg = mean((s) => s.avg)
  const funnel = TOPICS.map((t) => ({ t, n: students.filter((s) => s.topics >= t.id).length }))
  const support = scored.filter((s) => s.avg < 5.2).sort((a, b) => a.avg - b.avg).slice(0, 6)
  const idle = active.filter((s) => s.sessions === 0).length
  const weakest = scored.length > 0 && weakestOf({ relevance: avgOf('relevance'), clarity: avgOf('clarity'), structure: avgOf('structure') })

  return (
    <>
      <div className="stats">
        <div className="stat card"><span className="stat-icon brand"><Icon name="users" /></span><div><span className="stat-label">Đã kích hoạt</span><strong>{active.length}<small className="of">/{enrolled}</small></strong><small>{Math.round((active.length / enrolled) * 100)}% sinh viên</small></div></div>
        <div className="stat card"><span className="stat-icon green"><Icon name="chat" /></span><div><span className="stat-label">Buổi phỏng vấn</span><strong>{sessions}</strong><small>{practiced.length ? `${(sessions / practiced.length).toFixed(1)} buổi / sinh viên đã luyện` : 'Chưa có buổi nào'}</small></div></div>
        <div className="stat card"><span className="stat-icon accent"><Icon name="target" /></span><div><span className="stat-label">Điểm trung bình</span><strong>{score1(avg)}</strong><small>{scored.length < practiced.length ? `Thang 10 · ${scored.length}/${practiced.length} sinh viên có điểm AI` : 'Thang 10'}</small></div></div>
        <div className="stat card"><span className="stat-icon orange"><Icon name="alert" /></span><div><span className="stat-label">Cần hỗ trợ</span><strong>{scored.filter((s) => s.avg < 5.2).length}</strong><small>{idle} đã kích hoạt nhưng chưa luyện</small></div></div>
      </div>

      <div className="dash-grid wide">
        <section className="card">
          <div className="card-head"><h2>Số buổi luyện theo tuần</h2></div>
          <BarChart data={weeks} unit=" buổi" />
        </section>
        <section className="card">
          <div className="card-head"><h2>Điểm theo tiêu chí</h2></div>
          {weakest ? (
            <>
              <div className="criteria">
                {Object.entries(CRIT).map(([k, label]) => <ScoreBar key={k} label={label} value={avgOf(k)} />)}
              </div>
              <p className="tip"><Icon name="info" size={16} /><span>{CRIT[weakest]} thấp nhất: {ADVICE[weakest]}</span></p>
            </>
          ) : <p className="muted">{practiced.length ? 'Chưa có buổi phỏng vấn nào do AI thật chấm.' : 'Chưa có buổi phỏng vấn nào sau khi vào lớp.'}</p>}
          {modes.some((m) => m !== 'ai') && <p className="muted small">Điểm chỉ tính từ buổi do AI thật chấm. Buổi chấm bằng quy tắc (chế độ demo, AI mô phỏng) chỉ là ước tính nên chỉ được đếm số buổi.</p>}
        </section>
      </div>

      <div className="dash-grid wide">
        <section className="card">
          <div className="card-head"><h2>Tiến độ theo chủ đề</h2></div>
          <ul className="funnel">
            {funnel.map(({ t, n }) => (
              <li key={t.id}>
                <span>Chủ đề {t.id}: {t.name}</span>
                <span className="funnel-bar"><span style={{ width: `${(n / students.length) * 100}%` }} /></span>
                <strong>{n}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <div className="card-head">
            <h2>Sinh viên cần hỗ trợ</h2>
            <Link to="/school/students" className="link-more">Tất cả <Icon name="arrowRight" size={14} /></Link>
          </div>
          <ul className="recent">
            {!support.length && <li className="muted">Chưa có sinh viên nào dưới 5.2 điểm.</li>}
            {support.map((s) => (
              <li key={s.id} className="recent-item">
                <span className={`score-pill tone-${tone(s.avg)}`}>{s.avg.toFixed(1)}</span>
                <span className="recent-text">
                  <strong>{s.name}</strong>
                  <small>{s.className} · yếu nhất: {CRIT[weakestOf(s.criteria)]}</small>
                </span>
                <span className="muted small">{s.sessions} buổi</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}

function Students({ report }) {
  const [q, setQ] = useState('')
  const [cls, setCls] = useState('all')
  const [sort, setSort] = useState('avg-asc')
  const { classes, students } = report
  const rows = useMemo(() => {
    const list = students.filter((s) =>
      (cls === 'all' || s.classId === cls) && (!q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase()))
    )
    const [key, dir] = sort.split('-')
    // Sinh viên chưa có điểm luôn nằm cuối danh sách.
    const val = (s) => (key === 'avg' ? s.avg ?? (dir === 'asc' ? 99 : -1) : key === 'sessions' ? s.sessions : s.lastActive ?? 999)
    return [...list].sort((a, b) => (dir === 'asc' ? val(a) - val(b) : val(b) - val(a)))
  }, [students, q, cls, sort])

  const exportCsv = () => {
    downloadFile('palspeak-sinh-vien.csv', toCsv([
      ['Họ tên', 'Lớp', 'Kích hoạt', 'Số buổi', 'Chủ đề đã xong', 'Relevance', 'Clarity', 'Structure', 'Điểm TB', 'Hoạt động gần nhất (ngày)'],
      ...rows.map((s) => [s.name, s.className, s.activated ? 'Có' : 'Chưa', s.sessions, s.topics, score1(s.criteria?.relevance), score1(s.criteria?.clarity), score1(s.criteria?.structure), score1(s.avg), s.lastActive ?? ''])
    ]), 'text/csv;charset=utf-8')
  }

  return (
    <section className="card">
      <div className="card-head wrap">
        <h2>{rows.length} sinh viên</h2>
        <div className="filters">
          <label className="search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên…" aria-label="Tìm sinh viên" />
          </label>
          <select value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Lọc theo lớp">
            <option value="all">Mọi lớp</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{report.sample ? c.code : c.name}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp">
            <option value="avg-asc">Điểm thấp → cao</option>
            <option value="avg-desc">Điểm cao → thấp</option>
            <option value="sessions-desc">Nhiều buổi nhất</option>
            <option value="last-asc">Hoạt động gần đây</option>
          </select>
          <button className="btn btn-ghost small" onClick={exportCsv}><Icon name="download" size={16} /> CSV</button>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Sinh viên</th><th>Lớp</th><th className="num">Số buổi</th><th>Chủ đề</th><th>Tiêu chí yếu nhất</th><th className="num">Điểm TB</th><th>Hoạt động</th></tr>
          </thead>
          <tbody>
            {rows.slice(0, 80).map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.className}</td>
                <td className="num">{s.sessions}</td>
                <td>{s.topics}/{TOPICS.length}</td>
                <td>{s.criteria ? CRIT[weakestOf(s.criteria)] : '–'}</td>
                <td className="num">{s.avg ? <><span className={`score-pill tone-${tone(s.avg)}`}>{s.avg.toFixed(1)}</span><Meter value={s.avg} className="hide-sm" /></> : '–'}</td>
                <td>{!s.activated ? <span className="tag inline">Chưa kích hoạt</span> : s.lastActive === null ? 'Chưa luyện' : s.lastActive === 0 ? 'Hôm nay' : `${s.lastActive} ngày trước`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 80 && <p className="muted small">Hiển thị 80/{rows.length} sinh viên. Dùng bộ lọc hoặc xuất CSV để xem đầy đủ.</p>}
    </section>
  )
}

function Classes({ report, setReport }) {
  const { user, toast } = useApp()
  const { classes, students } = report
  const [open, setOpen] = useState(false)
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [size, setSize] = useState(40)

  const run = async (work, done) => {
    setBusy(true)
    try {
      setReport(await work())
      toast(done, 'success')
      setOpen(false)
      setName('')
    } catch (e) {
      toast(e.message, 'warn')
    }
    setBusy(false)
  }
  const create = () => run(async () => {
    const data = { name: name.trim(), size: Number(size) || 0 }
    return user.remote ? api('school/classes', 'POST', data) : { ...report, classes: addClass(data.name, data.size).filter((c) => report.sample || !/^c[1-4]$/.test(c.id)) }
  }, 'Đã tạo lớp và mã mời mới.')
  const expired = (c) => c.expiresAt && c.expiresAt < Date.now()

  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code)
      toast(`Đã sao chép mã ${code}`, 'success')
    } catch {
      toast(`Mã lớp: ${code}`)
    }
  }

  return (
    <>
      <div className="card-head">
        <p className="muted">Gửi mã cho lớp qua email hoặc nhóm Zalo. Sinh viên nhập mã trong Hồ sơ &amp; cài đặt và phải đồng ý trước khi vào lớp.</p>
        <button className="btn btn-primary small" onClick={() => setOpen(true)}><Icon name="plus" size={16} /> Tạo lớp mới</button>
      </div>
      {!classes.length && <div className="card"><EmptyState icon="school" title="Chưa có lớp nào">Tạo lớp đầu tiên để lấy mã mời sinh viên.</EmptyState></div>}
      <div className="grid grid-2">
        {classes.map((c) => {
          const list = students.filter((s) => s.classId === c.id)
          const done = list.filter((s) => s.sessions > 0)
          const withScore = done.filter((s) => s.avg !== null && s.avg !== undefined)
          const avg = withScore.length ? withScore.reduce((n, s) => n + s.avg, 0) / withScore.length : null
          return (
            <article key={c.id} className="card class-card">
              <div className="class-top">
                <div>
                  <h3>{c.name}</h3>
                  <p className="muted small">{c.size} sinh viên · {list.filter((s) => s.activated).length} đã {user.remote ? 'vào lớp' : 'kích hoạt'}</p>
                  {c.expiresAt && <p className="muted small">{expired(c) ? 'Mã đã hết hạn, hãy đổi mã mới' : `Mã dùng được đến ${fmtDate(c.expiresAt)}`}</p>}
                </div>
                <button className="code-chip" onClick={() => copy(c.code)} title="Sao chép mã lớp"><Icon name="copy" size={14} /> {c.code}</button>
              </div>
              <div className="class-stats">
                <span><strong>{done.length}</strong><small>đã luyện</small></span>
                <span><strong>{list.reduce((n, s) => n + s.sessions, 0)}</strong><small>buổi</small></span>
                <span><strong>{score1(avg)}</strong><small>điểm TB</small></span>
              </div>
              <div className="progress-line"><span style={{ width: `${list.length ? (done.length / Math.max(c.size, list.length)) * 100 : 0}%` }} /></div>
              {user.remote && (
                <div className="btn-list">
                  <button className="btn btn-ghost small" disabled={busy} onClick={() => run(() => api(`school/classes/${c.id}`, 'PATCH', { newCode: true }), 'Đã đổi mã. Mã cũ không dùng được nữa; sinh viên đã vào lớp không bị ảnh hưởng.')}><Icon name="refresh" size={14} /> Đổi mã</button>
                  <button className="btn btn-danger-ghost small" disabled={busy} onClick={() => setRemoving(c)}><Icon name="trash" size={14} /> Xóa lớp</button>
                </div>
              )}
            </article>
          )
        })}
      </div>

      <Modal
        open={open}
        title="Tạo lớp mới"
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>Hủy</button>
            <button className="btn btn-primary" disabled={!name.trim() || busy} onClick={create}>Tạo lớp</button>
          </>
        }
      >
        <div className="form">
          <label className="field"><span>Tên lớp</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Kỹ thuật phần mềm K20" autoFocus /></label>
          <label className="field"><span>Sĩ số</span><input type="number" min="1" value={size} onChange={(e) => setSize(e.target.value)} /></label>
        </div>
      </Modal>
      <Confirm
        open={Boolean(removing)}
        title={`Xóa lớp ${removing?.name || ''}?`}
        body="Sinh viên sẽ rời lớp và trường không còn xem được số liệu của họ. Tài khoản và lịch sử của sinh viên không bị ảnh hưởng."
        confirmLabel="Xóa lớp"
        danger
        onConfirm={() => run(() => api(`school/classes/${removing.id}`, 'DELETE'), 'Đã xóa lớp.')}
        onClose={() => setRemoving(null)}
      />
    </>
  )
}

function Pilot({ report }) {
  const { user } = useApp()
  const m = user.remote ? report.pilot : pilotMetrics()
  if (!m) {
    return (
      <div className="card">
        <EmptyState icon="percent" title={`Cần ít nhất ${report.minGroup} sinh viên trong các lớp`}>Chỉ số chung và kết quả khảo sát được ẩn khi nhóm quá nhỏ, để không đoán ra ý kiến của từng người.</EmptyState>
      </div>
    )
  }
  const pct = (v) => (v === null ? '–' : `${Math.round(v)}%`)
  const rows = [
    ['H1', 'Tỷ lệ hoàn thành buổi phỏng vấn', pct(m.completion), '≥ 70%', m.completion === null ? null : m.completion >= 70],
    ['H1', 'Tỷ lệ quay lại luyện buổi thứ hai', pct(m.returning), '≥ 40%', m.returning === null ? null : m.returning >= 40],
    ['H2', 'Điểm lần 2 so với lần 1 (cùng chủ đề)', m.gain === null ? '–' : `${m.gain >= 0 ? '+' : ''}${m.gain.toFixed(1)}`, 'Tăng', m.gain === null ? null : m.gain > 0],
    ['H2', 'Người học thấy phản hồi hữu ích (4–5/5)', pct(m.helpful), '≥ 60%', m.helpful === null ? null : m.helpful >= 60],
    ['H3', 'Đánh giá giống phỏng vấn thật (4–5/5)', pct(m.realism), '≥ 50%', m.realism === null ? null : m.realism >= 50]
  ]
  return (
    <>
      <div className="banner">
        <Icon name="info" />
        <span>
          Số liệu tính từ <strong>{m.students} {user.remote ? 'sinh viên trong các lớp của trường' : 'tài khoản sinh viên trên trình duyệt này'}</strong> ({m.finished} buổi đã hoàn thành, {m.surveys} phiếu đánh giá), không tính buổi mẫu.
        </span>
      </div>
      <section className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Giả thuyết</th><th>Chỉ số</th><th className="num">Hiện tại</th><th className="num">Mục tiêu</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {rows.map(([h, label, now, goal, ok]) => (
                <tr key={label}>
                  <td><span className="kind-tag">{h}</span></td>
                  <td>{label}</td>
                  <td className="num"><strong>{now}</strong></td>
                  <td className="num">{goal}</td>
                  <td>{ok === null ? <span className="muted small">Chưa đủ dữ liệu</span> : ok ? <span className="status ok"><Icon name="check" size={14} /> Đạt</span> : <span className="status no"><Icon name="alert" size={14} /> Chưa đạt</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Mục tiêu theo mục 8 tài liệu MVP, sẽ điều chỉnh sau khi có dữ liệu thử nghiệm thật. Chỉ số H4 (nhà trường đồng ý thử nghiệm) được ghi nhận thủ công.</p>
      </section>
    </>
  )
}

export default function SchoolPage({ tab }) {
  const { user } = useApp()
  const current = TITLES[tab] ? tab : 'overview'
  const [report, setReport] = useState(() => (user.remote ? null : localReport(user)))
  const [error, setError] = useState('')
  const load = useCallback(() => {
    setError('')
    api('school').then(setReport, (e) => setError(e.message))
  }, [])
  useEffect(() => { if (user.remote) load() }, [user.remote, load])
  const [title, subtitle] = TITLES[current]

  let body
  if (error) body = <div className="card" role="alert"><EmptyState icon="alert" title="Chưa tải được số liệu" action={<button className="btn btn-primary" onClick={load}>Thử lại</button>}>{error}</EmptyState></div>
  else if (!report) body = <div className="card" role="status">Đang tải số liệu…</div>
  else if (current === 'classes') body = <Classes report={report} setReport={setReport} />
  else if (current === 'pilot') body = <Pilot report={report} />
  else if (!report.students.length) body = <NoStudents />
  else body = current === 'overview' ? <Overview report={report} /> : <Students report={report} />

  return (
    <AppShell title={title} subtitle={`${user.school || 'Nhà trường'} · ${subtitle}`}>
      {report?.sample && current !== 'pilot' && (
        <div className="banner"><Icon name="info" /><span><strong>Dữ liệu mẫu.</strong> Sinh viên, lớp và điểm ở trang này được tạo ra để minh họa, không phải người thật.</span></div>
      )}
      {body}
    </AppShell>
  )
}
