// Lấy đủ chi tiết của một buổi trước khi hiển thị. Buổi trên trình duyệt có sẵn; buổi trên máy chủ phải tải riêng.
import { useEffect, useState } from 'react'
import { AppShell } from './Layout.jsx'
import { EmptyState } from './Feedback.jsx'
import { Link } from '../router.jsx'
import { useApp } from '../context/AppContext.jsx'
import { fetchEntry, knownEntry } from '../services/remote.js'

// children(entry): entry là undefined khi không có buổi này.
export default function WithEntry({ id, list, children }) {
  const { user } = useApp()
  const local = list.find((h) => h.id === id)
  const [state, setState] = useState(() => ({ entry: knownEntry(id) }))
  const [attempt, setAttempt] = useState(0)
  const need = Boolean(user.remote && id && !state.entry && !state.missing)

  useEffect(() => {
    if (!need) return
    let alive = true
    fetchEntry(id).then(
      (entry) => alive && setState({ entry }),
      (e) => alive && setState(e.status === 404 ? { missing: true } : { error: e.message })
    )
    return () => { alive = false }
  }, [need, id, attempt])

  if (!user.remote || !id) return children(local)
  if (state.error) {
    return (
      <AppShell title="Chưa tải được buổi luyện">
        <div className="card">
          <EmptyState icon="alert" title={state.error} action={<button className="btn btn-primary" onClick={() => { setState({}); setAttempt((n) => n + 1) }}>Thử lại</button>}>
            <Link to="/history">Về lịch sử</Link>
          </EmptyState>
        </div>
      </AppShell>
    )
  }
  if (need) return <AppShell title="Đang tải buổi luyện…"><div className="card" role="status">Đang lấy dữ liệu từ máy chủ…</div></AppShell>
  // Khảo sát vừa gửi nằm ở danh sách, mới hơn bản chi tiết.
  return children(state.entry && { ...state.entry, survey: local?.survey || state.entry.survey })
}
