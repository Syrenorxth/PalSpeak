// Hỏi đồng ý trước lần đầu ghi âm gửi lên máy chủ. Từ chối thì vẫn luyện bằng cách gõ.
import { Modal } from './Feedback.jsx'
import { useApp } from '../context/AppContext.jsx'
import { setVoiceConsent } from '../lib/consent.js'

export default function VoiceConsent({ dictation }) {
  const { sync } = useApp()
  const close = () => dictation.setNeedsConsent(false)
  return (
    <Modal
      open={dictation.needsConsent}
      title="Cho phép ghi âm câu trả lời?"
      onClose={close}
      footer={
        <>
          <button className="btn btn-ghost" onClick={close}>Không, tôi sẽ gõ</button>
          <button className="btn btn-primary" onClick={() => { setVoiceConsent(true); sync({ type: 'consent', kind: 'voice', granted: true }); close(); dictation.start() }}>Đồng ý ghi âm</button>
        </>
      }
    >
      <p>
        Trình duyệt này không tự nhận diện được giọng nói. Nếu bạn đồng ý, đoạn ghi âm câu trả lời sẽ đi qua máy chủ PalSpeak tới dịch vụ Cloudflare Workers AI để chuyển thành chữ.
        PalSpeak không lưu bản ghi âm. Bạn có thể rút lại đồng ý trong Hồ sơ & cài đặt.
      </p>
    </Modal>
  )
}
