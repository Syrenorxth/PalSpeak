import { useEffect } from 'react'
import { AppProvider, useApp } from './context/AppContext.jsx'
import WithEntry from './components/WithEntry.jsx'
import { Toaster } from './components/Feedback.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { useRoute, Redirect } from './router.jsx'
import LandingPage from './pages/LandingPage.jsx'
import AuthPage from './pages/AuthPage.jsx'
import OnboardingPage from './pages/OnboardingPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import PracticePage from './pages/PracticePage.jsx'
import SpeakingPage from './pages/SpeakingPage.jsx'
import CvInterviewPage from './pages/CvInterviewPage.jsx'
import HistoryPage from './pages/HistoryPage.jsx'
import SessionPage from './pages/SessionPage.jsx'
import LibraryPage from './pages/LibraryPage.jsx'
import AchievementsPage from './pages/AchievementsPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import SchoolPage from './pages/SchoolPage.jsx'
import ConsentPage from './pages/ConsentPage.jsx'
import TermsPage from './pages/TermsPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'

export default function App() {
  const { path, search } = useRoute()
  return (
    <ErrorBoundary>
      <AppProvider>
        <ErrorBoundary resetKey={`${path}?${search}`}>
          <Routes />
        </ErrorBoundary>
        <Toaster />
      </AppProvider>
    </ErrorBoundary>
  )
}

const homeOf = (user) => (user.role === 'school' ? '/school' : '/dashboard')

function Routes() {
  const { path, search, query } = useRoute()
  const { user, progress, boot, retryBoot, skipBoot } = useApp()
  const [first, second] = path.split('/').filter(Boolean)

  // Hàm trong useEffect không được trả về giá trị (trừ hàm dọn dẹp).
  // Chrome bản mới cho window.scrollTo trả về Promise, nếu viết gọn
  // "() => window.scrollTo(0, 0)" thì React sẽ báo lỗi và trang bị trắng.
  useEffect(() => { window.scrollTo(0, 0) }, [path])

  // Trang công khai
  if (!first) return <LandingPage />
  if (first === 'terms') return <TermsPage />
  if (boot === 'loading') return <div className="crash" role="status"><p>Đang mở tài khoản…</p></div>
  if (boot === 'error') {
    return (
      <div className="crash" role="alert">
        <h1>Không kết nối được với máy chủ</h1>
        <p>Dữ liệu của bạn trên máy chủ vẫn an toàn. Hãy kiểm tra mạng rồi thử lại, hoặc dùng tài khoản demo không cần mạng.</p>
        <div className="actions left">
          <button className="btn btn-primary" onClick={retryBoot}>Thử lại</button>
          <button className="btn btn-ghost" onClick={skipBoot}>Dùng tài khoản demo</button>
        </div>
      </div>
    )
  }
  if (first === 'login' || first === 'register') {
    if (user) return <Redirect to={query.next || homeOf(user)} />
    return <AuthPage mode={first} next={query.next} failed={query.error} />
  }

  // Các trang còn lại cần đăng nhập
  if (!user) return <Redirect to={`/login?next=${encodeURIComponent(search ? `${path}?${search}` : path)}`} />
  if (user.remote && !user.termsAccepted) return <ConsentPage />
  if (user.role === 'student' && !user.onboarded && first !== 'onboarding') return <Redirect to="/onboarding" />

  switch (first) {
    case 'onboarding': return <OnboardingPage />
    case 'dashboard': return user.role === 'school' ? <Redirect to="/school" /> : <DashboardPage />
    case 'practice': return <PracticePage key={search} query={query} />
    case 'cv-interview': return <WithEntry key={search} id={query.from} list={progress.history}>{(entry) => <CvInterviewPage source={entry} resume={query.resume} />}</WithEntry>
    case 'speaking': return <WithEntry key={`${second}?${search}`} id={second} list={progress.speaking}>{(entry) => <SpeakingPage id={second} entry={entry} query={query} />}</WithEntry>
    case 'history': return second ? <WithEntry key={second} id={second} list={progress.history}>{(entry) => <SessionPage entry={entry} />}</WithEntry> : <HistoryPage tab={query.tab} />
    case 'library': return <LibraryPage tab={query.tab} />
    case 'achievements': return <AchievementsPage />
    case 'profile': return <ProfilePage />
    case 'school': return user.role === 'school' ? <SchoolPage tab={second || 'overview'} /> : <Redirect to="/dashboard" />
    default: return <NotFoundPage />
  }
}
