// Thông báo nổi (toast) và hộp xác nhận dùng chung.
import { useEffect, useRef, useState } from 'react'
import Icon from './Icons.jsx'
import Mascot from './Mascot.jsx'
import { useApp } from '../context/AppContext.jsx'

const TOAST_ICON = { info: 'info', success: 'check', warn: 'alert', badge: 'award' }

export function Toaster() {
  const { toasts, dismissToast } = useApp()
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          <Icon name={TOAST_ICON[t.tone] || 'info'} />
          <span>{t.text}</span>
          <button className="icon-btn" onClick={() => dismissToast(t.id)} aria-label="Đóng thông báo">
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}

// Báo khi mất mạng, vì AI, giọng nói và việc lưu lên máy chủ đều phải đợi.
export function Offline() {
  const [off, setOff] = useState(() => navigator.onLine === false)
  useEffect(() => {
    const update = () => setOff(navigator.onLine === false)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  return (
    <div role="status">
      {off && <p className="offline"><Icon name="alert" size={16} /> Đang mất mạng. Bạn vẫn luyện được ở chế độ demo; những gì chưa gửi sẽ tự gửi khi có mạng.</p>}
    </div>
  )
}

export function Modal({ open, title, children, onClose, footer }) {
  const box = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // Giữ phím Tab trong hộp thoại, đóng bằng Escape, và trả focus về nút đã mở hộp thoại.
  useEffect(() => {
    if (!open) return
    const before = document.activeElement
    const items = () => [...box.current.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')]
    if (!box.current.contains(before)) box.current.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') return closeRef.current()
      if (e.key !== 'Tab') return
      const list = items()
      const [first, last] = [list[0], list.at(-1)]
      const at = document.activeElement
      if (e.shiftKey ? at === first || at === box.current : at === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (!box.current.contains(at)) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (before?.isConnected) before.focus()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng"><Icon name="x" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({ open, title, body, confirmLabel = 'Xác nhận', danger = false, onConfirm, onClose }) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Hủy</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</button>
        </>
      }
    >
      <p>{body}</p>
    </Modal>
  )
}

export function EmptyState({ icon = 'info', mascot = false, title, children, action }) {
  return (
    <div className="empty">
      {mascot ? <Mascot size={110} /> : <span className="empty-icon"><Icon name={icon} size={26} /></span>}
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  )
}
