// Vòng đời của một buổi phỏng vấn, dùng chung cho PracticePage (lộ trình) và CvInterviewPage (CV & JD):
// thiết lập → bắt đầu hoặc làm tiếp bản nháp → chấm xong thì lưu lịch sử, cộng điểm, trao huy hiệu.
import { useState } from 'react'
import { useApp } from '../context/AppContext.jsx'
import { rememberEntry } from '../services/remote.js'
import { newId } from '../services/storage.js'
import { loadDraft } from '../services/drafts.js'
import { awardBadges } from './achievements.js'
import { markStarted, pointsForSession, recordSession, saveSurvey, trendKey } from './progress.js'

// accepts(draft): bản nháp có thuộc trang này không.
// wantsResume: mở trang để làm tiếp ngay (?resume=1).
export function useInterviewSession({ accepts, wantsResume }) {
  const { user, progress, setProgress, sync, toast } = useApp()
  const [draft, setDraft] = useState(() => {
    const d = wantsResume ? loadDraft(user.id) : null
    return d && accepts(d) ? d : null
  })
  const [setup, setSetup] = useState(draft?.setup || null)
  const [result, setResult] = useState(null)
  const [sessionKey, setSessionKey] = useState(0) // đổi số này để phòng phỏng vấn mở lại từ đầu

  const begin = (d) => {
    setDraft(d)
    setSessionKey((k) => k + 1)
  }

  return {
    draft,
    setup,
    setSetup,
    update: (patch) => setSetup((s) => ({ ...s, ...patch })),
    result,
    sessionKey,

    start: () => {
      setProgress(markStarted)
      sync({ type: 'started' })
      begin(null)
    },

    // Trả về false khi bản nháp thuộc trang khác.
    resume: (d) => {
      if (!accepts(d)) return false
      setSetup(d.setup)
      begin(d)
      return true
    },

    // details: phần thông tin riêng của từng loại buổi để ghi vào lịch sử.
    // record: câu trả lời gốc để máy chủ lưu và tự tính điểm (tài khoản trên máy chủ).
    finish: (evaluation, details, record) => {
      const entry = {
        id: newId(),
        ...details,
        position: setup.position,
        personaId: setup.personaId,
        language: setup.language,
        timeChallenge: setup.timeChallenge,
        spoken: evaluation.answers.some((a) => a.spoken),
        mode: evaluation.mode,
        avg: evaluation.overall.avg,
        earned: pointsForSession(evaluation, setup.timeChallenge, details.kind === 'cv'),
        result: evaluation // có kèm scoring: phiên bản và cách chấm
      }
      const previous = progress.history.find((h) => trendKey(h) === trendKey(entry))
      const { progress: after, newly } = awardBadges(recordSession(progress, entry))
      setProgress(after)
      if (user.remote) {
        const at = new Date().toISOString()
        rememberEntry({ at, ...entry })
        const { cvText: _cv, jdText: _jd, plan: _plan, ...analysis } = details.custom || {}
        sync({ type: 'session', body: { id: entry.id, at, timeChallenge: setup.timeChallenge, ...record, ...(details.custom ? { analysis } : {}) } })
      }
      newly.forEach((b) => toast(`Huy hiệu mới: ${b.name}`, 'badge'))
      setResult({
        ...evaluation,
        id: entry.id,
        earned: entry.earned,
        pointsBefore: progress.points,
        pointsAfter: after.points,
        previousAvg: previous?.avg,
        newBadges: newly
      })
    },

    survey: result && progress.history.find((h) => h.id === result.id)?.survey,
    sendSurvey: (s) => {
      setProgress((p) => saveSurvey(p, result.id, s))
      sync({ type: 'survey', id: result.id, survey: s })
      toast('Cảm ơn bạn đã góp ý!', 'success')
    }
  }
}
