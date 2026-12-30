// Mời nhập lịch sử luyện tập cũ (lưu trên trình duyệt) vào tài khoản trên máy chủ. Chỉ một lần cho mỗi tài khoản.
import { useState } from 'react'
import Icon from './Icons.jsx'
import { useApp } from '../context/AppContext.jsx'
import { api, importHistory, localHistories } from '../services/remote.js'

export default function ImportHistory() {
  const { user, applyRemote, toast } = useApp()
  const [sources] = useState(() => (user.remote && !user.importDone ? localHistories() : []))
  const [busy, setBusy] = useState('')
  if (!sources.length || user.importDone) return null

  const run = async (work) => {
    try {
      const { progress } = await work()
      applyRemote({ user: { ...user, importDone: true }, progress })
    } catch (e) {
      toast(`${e.message} Bạn có thể bấm nhập lại, các buổi đã gửi không bị trùng.`, 'warn')
    }
    setBusy('')
  }
  const take = (source) => run(async () => {
    setBusy('Đang nhập…')
    const done = await importHistory(source, (n, all) => setBusy(`Đang nhập ${n}/${all} buổi…`))
    toast(`Đã nhập ${done.saved} buổi cũ${done.skipped ? `, bỏ qua ${done.skipped} buổi không đọc được` : ''}.`, 'success')
    return done
  })

  return (
    <section className="card import-card">
      <h2 className="block-title"><Icon name="download" size={18} /> Nhập lịch sử cũ trên trình duyệt này?</h2>
      <p className="muted small">Các buổi đã nhập được đánh dấu riêng và không tính vào số liệu gửi nhà trường. Điểm rèn luyện được chấm lại bằng quy tắc demo, nên có thể khác với trên trình duyệt. Chỉ nhập lịch sử của chính bạn. Bản trên trình duyệt vẫn được giữ nguyên.</p>
      <div className="btn-list">
        {sources.map((s) => (
          <button key={s.id} className="btn btn-primary small" disabled={Boolean(busy)} onClick={() => take(s)}>
            Nhập {s.history.length + s.speaking.length} buổi của {s.name} ({s.email})
          </button>
        ))}
        <button className="btn btn-ghost small" disabled={Boolean(busy)} onClick={() => run(() => api('me/progress', 'POST', { importDone: true }))}>Không nhập</button>
      </div>
      <p className="muted small" role="status">{busy}</p>
    </section>
  )
}
