// Ô nhập mã truy cập AI (bản thử nghiệm chỉ mở AI cho người có mã).
import { useState } from 'react'
import { getAccessCode, setAccessCode } from '../lib/aiEngine.js'

export default function AccessCode({ onSaved, buttonLabel = 'Lưu mã', busy = false }) {
  const [code, setCode] = useState(getAccessCode)
  const save = (e) => {
    e.preventDefault()
    setAccessCode(code)
    onSaved?.()
  }
  return (
    <form className="access-code" onSubmit={save}>
      <label className="field">
        <span>Mã truy cập AI</span>
        <input type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Mã do nhóm PalSpeak cung cấp" />
      </label>
      <button className="btn btn-primary small" disabled={busy}>{buttonLabel}</button>
    </form>
  )
}
