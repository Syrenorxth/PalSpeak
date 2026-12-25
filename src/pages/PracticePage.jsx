// Luồng luyện tập: ngành → doanh nghiệp → thiết lập → học trước → phỏng vấn → phản hồi.
import { useState } from 'react'
import { AppShell } from '../components/Layout.jsx'
import Stepper from '../components/Stepper.jsx'
import ResumeBanner from '../components/ResumeBanner.jsx'
import CareerScreen from '../screens/CareerScreen.jsx'
import CompanyScreen from '../screens/CompanyScreen.jsx'
import SetupScreen from '../screens/SetupScreen.jsx'
import LearnScreen from '../screens/LearnScreen.jsx'
import InterviewScreen from '../screens/InterviewScreen.jsx'
import FeedbackScreen from '../screens/FeedbackScreen.jsx'
import { useApp } from '../context/AppContext.jsx'
import { navigate } from '../router.jsx'
import { COMPANIES, TOPICS, DEFAULT_CAREER, careerOf, defaultPersonaOf } from '../data/content.js'
import { AI_ENABLED } from '../lib/aiClient.js'
import { completeLesson, isCompanyUnlocked, isTopicUnlocked } from '../lib/progress.js'
import { useInterviewSession } from '../lib/useInterviewSession.js'
import { awardBadges } from '../lib/achievements.js'
import { DEFAULT_PREFS } from '../services/auth.js'
import { isCvDraft } from '../services/drafts.js'

const STEP_OF = { career: 0, companies: 1, setup: 2, learn: 3, interview: 4, feedback: 5 }
const TITLES = {
  career: ['Luyện phỏng vấn', 'Chọn ngành bạn muốn luyện'],
  companies: ['Chọn doanh nghiệp', 'Mỗi doanh nghiệp có quy trình tuyển dụng riêng'],
  setup: ['Thiết lập buổi phỏng vấn', 'Chọn vị trí, chủ đề và người phỏng vấn'],
  learn: ['Học trước khi phỏng vấn', 'Ba phút ôn lại khung trả lời'],
  interview: ['Phòng phỏng vấn', 'Hãy trả lời như đang gặp nhà tuyển dụng thật'],
  feedback: ['Kết quả buổi phỏng vấn', 'Xem lỗi từng câu và luyện lại']
}

// Đọc ?company=&topic= từ địa chỉ (từ nút "Bắt đầu" ở trang Tổng quan), chỉ nhận nội dung đã mở khóa.
function initialFrom(query, progress) {
  const company = COMPANIES.find((c) => c.id === query.company && isCompanyUnlocked(progress, c))
  if (!company) return { company: null, topicId: 1, careerId: null }
  const t = Number(query.topic)
  return { company, careerId: company.career, topicId: TOPICS.some((x) => x.id === t) && isTopicUnlocked(progress, company.id, t) ? t : 1 }
}

export default function PracticePage({ query }) {
  const { user, progress, setProgress, sync, toast } = useApp()
  const prefs = { ...DEFAULT_PREFS, ...user.prefs }
  const [init] = useState(() => initialFrom(query, progress))
  const session = useInterviewSession({ wantsResume: Boolean(query.resume), accepts: (d) => !isCvDraft(d) })
  const [screen, setScreen] = useState(session.draft ? 'interview' : init.company ? 'setup' : 'career')
  const [firstSetup] = useState(() => {
    const position = user.position || 'Intern'
    return {
      careerId: init.careerId || user.career || DEFAULT_CAREER,
      companyId: init.company?.id ?? null,
      position: init.company ? (init.company.positions.includes(position) ? position : init.company.positions[0]) : position,
      topicId: init.topicId,
      personaId: defaultPersonaOf(TOPICS[init.topicId - 1], init.careerId || user.career || DEFAULT_CAREER),
      language: prefs.language,
      timeChallenge: prefs.timeChallenge,
      voice: prefs.voice,
      mode: AI_ENABLED ? 'ai' : 'demo'
    }
  })
  const setup = session.setup || firstSetup

  const go = (s) => {
    setScreen(s)
    window.scrollTo(0, 0)
  }
  const update = (patch) => session.setSetup((s) => ({ ...(s || firstSetup), ...patch }))

  const chooseCompany = (company) => {
    const position = company.positions.includes(setup.position) ? setup.position : company.positions[0]
    update({ companyId: company.id, careerId: company.career, position, topicId: 1, personaId: defaultPersonaOf(TOPICS[0], company.career) })
    go('setup')
  }

  const resume = (d) => {
    if (!session.resume(d)) return false
    go('interview')
  }

  const startInterview = () => {
    session.setSetup(setup)
    session.start()
    go('interview')
  }

  const finishLesson = () => {
    const { progress: next, earned } = completeLesson(progress, setup.topicId)
    if (earned) toast(`+${earned} điểm rèn luyện vì đã học trước`, 'success')
    setProgress(awardBadges(next).progress)
    if (earned) sync({ type: 'lesson', lesson: setup.topicId })
    startInterview()
  }

  const finishInterview = (evaluation, record) => {
    session.finish(evaluation, { companyId: setup.companyId, careerId: careerOf(setup.companyId), topicId: setup.topicId }, record)
    go('feedback')
  }

  const [title, subtitle] = TITLES[screen]

  return (
    <AppShell title={title} subtitle={subtitle} focus={screen === 'interview'}>
      {STEP_OF[screen] !== undefined && screen !== 'interview' && <Stepper current={STEP_OF[screen]} />}

      {['career', 'companies', 'setup'].includes(screen) && <ResumeBanner onResume={resume} />}

      {screen === 'career' && <CareerScreen current={setup.careerId} onPick={(careerId) => { update({ careerId }); go('companies') }} />}
      {screen === 'companies' && <CompanyScreen careerId={setup.careerId} progress={progress} onPick={chooseCompany} onBack={() => go('career')} />}
      {screen === 'setup' && (
        <SetupScreen
          setup={setup}
          progress={progress}
          onChange={update}
          onLearn={() => go('learn')}
          onSkip={startInterview}
          onBack={() => go('companies')}
        />
      )}
      {screen === 'learn' && (
        <LearnScreen
          topicId={setup.topicId}
          careerId={setup.careerId}
          alreadyDone={Boolean(progress.lessons[setup.topicId])}
          onDone={finishLesson}
          onBack={() => go('setup')}
        />
      )}
      {screen === 'interview' && (
        <InterviewScreen
          key={session.sessionKey}
          setup={setup}
          draft={session.draft}
          onFinish={finishInterview}
          onExit={() => go('setup')}
        />
      )}
      {screen === 'feedback' && session.result && (
        <FeedbackScreen
          result={session.result}
          setup={setup}
          survey={session.survey}
          onSurvey={session.sendSurvey}
          onRetry={startInterview}
          onNextTopic={() => {
            const next = Math.min(TOPICS.length, setup.topicId + 1)
            update({ topicId: next, personaId: defaultPersonaOf(TOPICS[next - 1], setup.careerId) })
            go('setup')
          }}
          onRoadmap={() => go('companies')}
          onHistory={() => navigate('/history')}
        />
      )}
    </AppShell>
  )
}
