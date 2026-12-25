// Danh sách buổi luyện nói, tách riêng khỏi lịch sử và điểm phỏng vấn.
import { EmptyState } from './Feedback.jsx'
import Icon from './Icons.jsx'
import { Link } from '../router.jsx'
import { ACTIVITIES, SPEAKING_LEVELS, findItem, itemTitle } from '../data/speaking.js'
import { fmtDateTime } from '../lib/format.js'
import { modeOf } from '../lib/modes.js'

export const speakingTitle = (h) => {
  const item = findItem(h.activity, h.itemId)
  return item ? itemTitle(h.activity, item) : 'Bài luyện nói'
}
const measure = (r) => (r.shadow ? `${r.shadow.percent}% từ khớp` : [`${r.words} từ`, r.pace && `${r.pace.wpm} từ/phút`].filter(Boolean).join(' · '))

export default function SpeakingHistory({ list, link = true }) {
  if (!list.length) {
    return (
      <EmptyState icon="mic" title="Chưa có buổi luyện nói nào" action={link && <Link to="/speaking" className="btn btn-primary">Luyện nói ngay</Link>}>
        Nhận xét của từng buổi luyện nói sẽ được lưu ở đây, tách riêng với điểm phỏng vấn.
      </EmptyState>
    )
  }
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Thời gian</th><th>Hoạt động</th><th>Bài luyện</th><th>Kết quả ước tính</th><th><span className="sr-only">Chi tiết</span></th></tr></thead>
        <tbody>
          {list.map((h) => (
            <tr key={h.id}>
              <td>{fmtDateTime(h.at)}</td>
              <td>{ACTIVITIES[h.activity].name}<small className="block muted">{SPEAKING_LEVELS.find((l) => l.id === h.level)?.cefr} · {modeOf(h.result.scoring.engine).name}</small></td>
              <td lang="en">{speakingTitle(h)}</td>
              <td>{measure(h.result)}</td>
              <td><Link to={`/speaking/${h.id}`} className="link-more">Xem lại <Icon name="arrowRight" size={14} /></Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
