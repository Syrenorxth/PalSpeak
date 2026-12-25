// Xem lại kết quả chi tiết của một buổi phỏng vấn đã lưu.
import { AppShell } from '../components/Layout.jsx'
import FeedbackScreen from '../screens/FeedbackScreen.jsx'
import { EmptyState } from '../components/Feedback.jsx'
import Icon from '../components/Icons.jsx'
import { Link, navigate } from '../router.jsx'
import { useApp } from '../context/AppContext.jsx'
import { PERSONAS } from '../data/content.js'
import { saveSurvey, sessionLabel, isCvSession, trendKey } from '../lib/progress.js'
import { fmtDateTime } from '../lib/format.js'

export default function SessionPage({ entry }) {
  const { progress, setProgress, sync, toast } = useApp()

  if (!entry || !entry.result) {
    return (
      <AppShell title="Không tìm thấy buổi phỏng vấn">
        <div className="card">
          <EmptyState icon="search" title="Buổi phỏng vấn này không còn trong lịch sử" action={<Link to="/history" className="btn btn-primary">Về lịch sử</Link>}>
            Lịch sử chỉ giữ 50 buổi gần nhất.
          </EmptyState>
        </div>
      </AppShell>
    )
  }

  const label = sessionLabel(entry)
  const cv = isCvSession(entry)
  const older = progress.history.slice(progress.history.findIndex((h) => h.id === entry.id) + 1).find((h) => trendKey(h) === trendKey(entry))

  return (
    <AppShell
      title={label.title}
      subtitle={`${fmtDateTime(entry.at)} · ${label.topicName} · ${PERSONAS[entry.personaId]?.name}${entry.sample ? ' · Buổi mẫu' : ''}${entry.imported ? ' · Đã nhập từ trình duyệt' : ''}`}
      actions={<Link to="/history" className="btn btn-ghost small hide-xs"><Icon name="arrowLeft" size={16} /> Lịch sử</Link>}
    >
      <FeedbackScreen
        readOnly
        result={{ ...entry.result, earned: entry.earned, previousAvg: older?.avg }}
        setup={{ language: entry.language || 'en', topicId: entry.topicId }}
        survey={entry.survey}
        onSurvey={entry.sample ? null : (s) => { setProgress((p) => saveSurvey(p, entry.id, s)); sync({ type: 'survey', id: entry.id, survey: s }); toast('Cảm ơn bạn đã góp ý!', 'success') }}
        retryLabel={cv ? 'Phỏng vấn lại với CV & JD này' : undefined}
        onRetry={() => navigate(cv ? `/cv-interview?from=${entry.id}` : `/practice?company=${entry.companyId}&topic=${entry.topicId}`)}
        onHistory={() => navigate('/history')}
      />
    </AppShell>
  )
}
