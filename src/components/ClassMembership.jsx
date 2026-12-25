// Vào lớp bằng mã của nhà trường: nhập mã → xem đúng lớp và đồng ý chia sẻ số liệu → vào lớp. Rời lớp bất cứ lúc nào.
import { useState } from 'react'
import { Confirm, Modal } from './Feedback.jsx'
import Icon from './Icons.jsx'
import { useApp } from '../context/AppContext.jsx'
import { api } from '../services/remote.js'

export default function ClassMembership() {
  const { user, applyRemote, toast } = useApp()
  const [code, setCode] = useState('')
  const [found, setFound] = useState(null)
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }
  const find = (e) => {
    e.preventDefault()
    run(async () => setFound((await api('school/membership', 'POST', { code })).class))
  }
  const join = () => run(async () => {
    setFound(null)
    applyRemote(await api('school/membership', 'POST', { code, agree: true }))
    setCode('')
    toast('Bạn đã vào lớp.', 'success')
  })

  return (
    <section className="card">
      <h3 className="block-title"><Icon name="school" size={16} /> Lớp của tôi</h3>
      {user.class ? (
        <>
          <p><strong>{user.class.name}</strong><br /><span className="muted small">{user.class.school}</span></p>
          <p className="muted small">Nhà trường xem được tên, số buổi, điểm theo tiêu chí, số chủ đề đã xong và lần luyện gần nhất kể từ khi bạn vào lớp. Không xem được câu trả lời, bản ghi lời nói hay CV.</p>
          <button className="btn btn-ghost small" disabled={busy} onClick={() => setLeaving(true)}>Rời lớp</button>
        </>
      ) : (
        <form className="form" onSubmit={find}>
          <label className="field">
            <span>Mã lớp do nhà trường cấp <small>(không bắt buộc)</small></span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="PS-XXXXXXXX" autoComplete="off" />
          </label>
          <div><button className="btn btn-primary small" disabled={busy || !code.trim()}>Kiểm tra mã</button></div>
        </form>
      )}
      {error && <div className="form-error" role="alert"><Icon name="alert" size={16} /> {error}</div>}

      <Modal
        open={Boolean(found)}
        title="Vào lớp và chia sẻ số liệu?"
        onClose={() => setFound(null)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setFound(null)}>Không vào lớp</button>
            <button className="btn btn-primary" onClick={join}>Đồng ý và vào lớp</button>
          </>
        }
      >
        <p>Lớp <strong>{found?.name}</strong> của <strong>{found?.school}</strong>.</p>
        <p><strong>Nhà trường sẽ xem được:</strong> tên của bạn, số buổi luyện, điểm theo tiêu chí, số chủ đề đã xong và lần luyện gần nhất, tính từ lúc vào lớp.</p>
        <p><strong>Nhà trường không xem được:</strong> câu trả lời, nội dung luyện nói, CV, email và các buổi trước khi vào lớp.</p>
        <p className="muted small">Bạn có thể rời lớp bất cứ lúc nào; ngay sau đó nhà trường không còn thấy số liệu của bạn.</p>
      </Modal>
      <Confirm
        open={leaving}
        title="Rời lớp?"
        body="Nhà trường sẽ không còn thấy số liệu của bạn. Lịch sử luyện tập của bạn vẫn được giữ."
        confirmLabel="Rời lớp"
        onConfirm={() => run(async () => { applyRemote(await api('school/membership', 'DELETE')); toast('Bạn đã rời lớp.') })}
        onClose={() => setLeaving(false)}
      />
    </section>
  )
}
