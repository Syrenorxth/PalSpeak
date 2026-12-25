// Hỏi đồng ý trước lần đầu ghi âm gửi lên máy chủ. Từ chối thì vẫn luyện bình thường.
import { Modal } from './Feedback.jsx'
import { useApp } from '../context/AppContext.jsx'
import { setConsent } from '../lib/consent.js'

const TEXT = {
  voice: {
    title: 'Cho phép ghi âm câu trả lời?',
    refuse: 'Không, tôi sẽ gõ',
    body: 'Trình duyệt này không tự nhận diện được giọng nói. Nếu bạn đồng ý, đoạn ghi âm câu trả lời sẽ đi qua máy chủ PalSpeak tới dịch vụ Cloudflare Workers AI để chuyển thành chữ.'
  },
  pronunciation: {
    title: 'Cho phép ghi âm để chấm phát âm?',
    refuse: 'Không chấm phát âm',
    body: 'Nếu bạn đồng ý, đoạn ghi âm câu bạn đọc sẽ đi qua máy chủ PalSpeak tới dịch vụ Microsoft Azure Speech để chấm từng từ. PalSpeak cũng không lưu điểm phát âm.'
  }
}

export default function VoiceConsent({ open, kind = 'voice', onClose, onAgree }) {
  const { sync } = useApp()
  const { title, refuse, body } = TEXT[kind]
  const agree = () => {
    setConsent(kind, true)
    sync({ type: 'consent', kind, granted: true })
    onClose()
    onAgree()
  }
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>{refuse}</button>
          <button className="btn btn-primary" onClick={agree}>Đồng ý ghi âm</button>
        </>
      }
    >
      <p>{body} PalSpeak không lưu bản ghi âm. Bạn có thể rút lại đồng ý trong Hồ sơ & cài đặt.</p>
    </Modal>
  )
}
