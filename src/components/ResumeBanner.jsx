// Nhắc buổi phỏng vấn đang dở: làm tiếp hoặc bỏ.
import { useState } from 'react'
import Icon from './Icons.jsx'
import { useApp } from '../context/AppContext.jsx'
import { navigate } from '../router.jsx'
import { COMPANIES } from '../data/content.js'
import { answeredCount, isCvDraft, loadDraft, removeDraft } from '../services/drafts.js'

// onResume (tùy chọn): trang hiện tại tự mở lại bản nháp, trả về false nếu bản nháp thuộc trang khác.
export default function ResumeBanner({ onResume }) {
  const { user } = useApp()
  const [draft, setDraft] = useState(() => loadDraft(user.id))
  if (!draft) return null

  const { setup } = draft
  const name = isCvDraft(draft)
    ? `${setup.custom.role} (theo CV & JD)`
    : `${COMPANIES.find((c) => c.id === setup.companyId)?.name || 'Buổi luyện'}, chủ đề ${setup.topicId}`

  const resume = () => {
    if (onResume && onResume(draft) !== false) return
    navigate(isCvDraft(draft) ? '/cv-interview?resume=1' : '/practice?resume=1')
  }

  return (
    <div className="banner resume-banner">
      <Icon name="clock" />
      <span>
        Bạn có buổi phỏng vấn đang dở: <strong>{name}</strong>, đã trả lời {answeredCount(draft)} lượt. Bắt đầu buổi mới sẽ thay thế buổi này.
      </span>
      <div className="resume-actions">
        <button className="btn btn-primary small" onClick={resume}>Tiếp tục</button>
        <button className="btn btn-ghost small" onClick={() => { removeDraft(user.id); setDraft(null) }}>Bỏ buổi này</button>
      </div>
    </div>
  )
}
