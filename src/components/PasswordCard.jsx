// Đặt hoặc đổi mật khẩu của tài khoản trên máy chủ.
import { useState } from 'react'
import Icon from './Icons.jsx'
import { useApp } from '../context/AppContext.jsx'
import { MIN_PASSWORD } from '../lib/passwordKey.js'
import { setPassword } from '../services/remote.js'

export default function PasswordCard() {
  const { user, applyRemote, toast } = useApp()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      applyRemote(await setPassword(user.email, value))
      setValue('')
      toast('Đã lưu mật khẩu. Các thiết bị khác đã được đăng xuất.', 'success')
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }
  return (
    <section className="card">
      <h3 className="block-title"><Icon name="shield" size={16} /> Mật khẩu</h3>
      <form className="form" onSubmit={save}>
        <p className="muted small">{user.hasPassword ? 'Đổi mật khẩu dùng để đăng nhập bằng email.' : 'Đặt mật khẩu để đăng nhập được bằng cả email và Google.'}</p>
        <input type="email" value={user.email} autoComplete="username" readOnly hidden />
        <label className="field">
          <span>Mật khẩu mới</span>
          <input type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder={`Ít nhất ${MIN_PASSWORD} ký tự`} autoComplete="new-password" />
        </label>
        {error && <div className="form-error" role="alert"><Icon name="alert" size={16} /> {error}</div>}
        <div><button className="btn btn-primary small" disabled={busy || !value}>{busy ? 'Đang lưu…' : user.hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}</button></div>
      </form>
    </section>
  )
}
