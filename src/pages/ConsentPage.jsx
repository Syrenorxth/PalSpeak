// Đồng ý điều khoản trước khi máy chủ lưu bất kỳ buổi luyện nào của tài khoản mới.
import { useState } from 'react'
import { Brand } from '../components/Brand.jsx'
import { Link } from '../router.jsx'
import { useApp } from '../context/AppContext.jsx'
import { api } from '../services/remote.js'

export default function ConsentPage() {
  const { user, applyRemote, logout } = useApp()
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <div className="onboard">
      <header className="onboard-top"><Brand to="/" /></header>
      <main className="onboard-card card form">
        <h1>Trước khi bắt đầu</h1>
        <p>Bạn đang đăng nhập bằng <strong>{user.email}</strong>. Máy chủ PalSpeak sẽ lưu:</p>
        <ul className="ticks">
          <li>tên, email{user.google && ' và mã tài khoản Google'} của bạn;</li>
          <li>hồ sơ luyện tập, câu trả lời dạng chữ, điểm và nhận xét của từng buổi.</li>
        </ul>
        <p className="muted small">Không lưu mật khẩu Google, bản ghi âm hay toàn văn CV/JD. Nhà trường không xem được câu trả lời của bạn. Bạn có thể tải về hoặc xóa toàn bộ dữ liệu bất cứ lúc nào trong Hồ sơ & cài đặt.</p>
        <label className="check">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>Tôi đồng ý với <Link to="/terms">điều khoản sử dụng và quyền riêng tư</Link>.</span>
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="onboard-actions">
          <button className="btn btn-ghost" disabled={busy} onClick={() => run(logout)}>Đăng xuất</button>
          <button className="btn btn-primary" disabled={busy || !agree} onClick={() => run(async () => applyRemote(await api('me/consents', 'POST', { kind: 'terms', granted: true })))}>Đồng ý và tiếp tục</button>
        </div>
      </main>
    </div>
  )
}
