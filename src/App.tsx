import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { FullLayout, TabLayout } from '@/components/Layout'
import { ROLE_CONFIG_KEY } from '@/components/GenderSelectDialog'
import { PasscodeGate } from '@/components/PasscodeGate'
import { useStore } from '@/hooks/useStore'
import ChancePage from '@/features/chance/ChancePage'
import CouplePage from '@/features/couple/CouplePage'
import HomePage from '@/features/home/HomePage'
import JournalPage from '@/features/journal/JournalPage'
import NotificationsPage from '@/features/notifications/NotificationsPage'
import OnboardingPage from '@/features/onboarding/OnboardingPage'
import RevealPage from '@/features/reveal/RevealPage'

const StatsPage = lazy(() => import('@/features/stats/StatsPage'))

function Page({ children }: { children: ReactNode }) {
  return <>{children}</>
}

/** Redirects to onboarding until the journey is fully set up. */
function Gate({ children }: { children: ReactNode }) {
  const { journey } = useStore()
  if (!journey || !journey.setupDone) return <Navigate to="/welcome" replace />
  return <>{children}</>
}

/**
 * First person entering the app today (once role Nam/Nu is selected) is immediately taken to /reveal
 * to roll today's random savings amounts!
 */
function HomeGate({ children }: { children: ReactNode }) {
  const { journey, state, today, goalReached } = useStore()
  const forceHomeOnceRef = useRef<boolean | null>(null)
  if (forceHomeOnceRef.current === null) {
    try {
      forceHomeOnceRef.current = sessionStorage.getItem('piggy_landing_home_once') === 'true'
    } catch {
      forceHomeOnceRef.current = false
    }
  }
  const forceHomeOnce = forceHomeOnceRef.current

  useEffect(() => {
    if (!forceHomeOnce) return
    try {
      sessionStorage.removeItem('piggy_landing_home_once')
    } catch {}
  }, [forceHomeOnce])

  if (!journey || !journey.setupDone) return <Navigate to="/welcome" replace />

  const isRoleConfigured =
    typeof window !== 'undefined' &&
    localStorage.getItem(ROLE_CONFIG_KEY) === 'true' &&
    (localStorage.getItem('piggy_my_member') === 'a' || localStorage.getItem('piggy_my_member') === 'b')

  const hasTodayReveal = state.reveals.some((r) => r.date === today)
  if (!forceHomeOnce && isRoleConfigured && !hasTodayReveal && !goalReached && journey.revealEnabled !== false) {
    return <Navigate to="/reveal" replace />
  }
  return <>{children}</>
}

/** On /welcome, if a completed journey already exists (or arrives from Google Sheets), go straight to Home! */
function WelcomeGate() {
  const { journey } = useStore()
  if (journey?.setupDone) return <Navigate to="/" replace />
  return <Page><OnboardingPage /></Page>
}

export const ROUTE_THEME: Record<string, { top: string; bottom: string }> = {
  '/': { top: '#b8e1ff', bottom: '#fde8f1' },
  '/reveal': { top: '#5b3dc8', bottom: '#fde8f1' },
  '/couple': { top: '#fde8f1', bottom: '#fdf2f7' },
  '/welcome': { top: '#f3e8ff', bottom: '#fff7fa' },
  '/journal': { top: '#e0f2fe', bottom: '#ffeef5' },
  '/chance': { top: '#100b2b', bottom: '#21123e' },
  '/stats': { top: '#e0f2fe', bottom: '#ffeef5' },
  '/notifications': { top: '#fce7f3', bottom: '#ffeef5' },
}

export default function App() {
  const loc = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
    const theme = ROUTE_THEME[loc.pathname] || { top: '#b8e1ff', bottom: '#f5efff' }
    document.documentElement.style.setProperty('--page-top-color', theme.top)
    document.documentElement.style.setProperty('--page-bottom-color', theme.bottom)
    document.documentElement.style.backgroundColor = theme.bottom
    document.body.style.backgroundColor = theme.bottom

    // Force iOS Safari WebKit to re-evaluate theme-color by replacing the meta tags in <head>
    const oldMetas = document.querySelectorAll('meta[name="theme-color"]')
    oldMetas.forEach((m) => m.parentNode?.removeChild(m))
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    meta.setAttribute('content', theme.top)
    document.head.appendChild(meta)
  }, [loc.pathname])
  return (
    <PasscodeGate>
      <Routes>
        <Route element={<FullLayout />}>
          <Route path="/welcome" element={<WelcomeGate />} />
          <Route path="/reveal" element={<Gate><Page><RevealPage /></Page></Gate>} />
          <Route path="/stats" element={<Gate><Page><Suspense fallback={<div className="p-8 text-center font-black text-vio">Đang tải biểu đồ…</div>}><StatsPage /></Suspense></Page></Gate>} />
          <Route path="/notifications" element={<Gate><Page><NotificationsPage /></Page></Gate>} />
        </Route>
        <Route element={<TabLayout />}>
          <Route path="/" element={<HomeGate><Page><HomePage /></Page></HomeGate>} />
          <Route path="/journal" element={<Gate><Page><JournalPage /></Page></Gate>} />
          <Route path="/chance" element={<Gate><Page><ChancePage /></Page></Gate>} />
          <Route path="/challenges" element={<Navigate to="/" replace />} />
          <Route path="/couple" element={<Gate><Page><CouplePage /></Page></Gate>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PasscodeGate>
  )
}

