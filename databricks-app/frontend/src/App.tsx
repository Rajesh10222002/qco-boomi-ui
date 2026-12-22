import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { USE_MOCKS } from './api'
import logo from './assets/quanta-logo.png'
import { Icon, type IconName } from './components/Icon'
import { Alert, Spinner } from './components/ui'
import { DataProvider, useData } from './lib/data'
import { timeAgo } from './lib/state'
import ActivityPage from './pages/ActivityPage'
import BuildPage from './pages/BuildPage'
import DashboardPage from './pages/DashboardPage'
import ProcessDetailPage from './pages/ProcessDetailPage'
import ProcessesPage from './pages/ProcessesPage'
import PromotePage from './pages/PromotePage'
import ReviewPage from './pages/ReviewPage'
import RollbackPage from './pages/RollbackPage'

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/processes', label: 'Processes', icon: 'layers' },
  { to: '/build', label: 'Build to Dev', icon: 'hammer' },
  { to: '/review', label: 'Review & Compare', icon: 'compare' },
  { to: '/promote', label: 'Promote to PD', icon: 'zap' },
  { to: '/rollback', label: 'Restore', icon: 'undo' },
  { to: '/activity', label: 'Activity', icon: 'activity' },
]

export default function App() {
  return (
    <DataProvider>
      <Shell />
    </DataProvider>
  )
}

function Shell() {
  const { me, error } = useData()
  const waiting = useData().runs?.filter((r) => r.status === 'waiting').length ?? 0

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b-4 border-infrared bg-white px-6">
        <div className="flex items-center gap-5">
          <img src={logo} alt="Quanta Services" className="h-8 w-auto" />
          <span className="h-8 w-px bg-carbon-7" />
          <span className="font-heading text-2xl uppercase tracking-brand text-carbon">Boomi CI/CD</span>
        </div>
        <div className="flex items-center gap-3 text-sm text-carbon-2">
          {USE_MOCKS && <span className="chip bg-bolt/15 text-bolt-dark">Sample data</span>}
          <Icon name="user" className="h-4 w-4" />
          <span>{me?.email ?? '…'}</span>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="w-64 shrink-0 bg-carbon text-white">
          <div className="px-6 pb-3 pt-6 text-xs font-bold uppercase tracking-label text-carbon-5">Dev → PD</div>
          <nav className="flex flex-col">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 border-l-4 px-5 py-3 text-sm font-bold transition-colors ${
                    isActive ? 'border-infrared bg-carbon-1 text-white' : 'border-transparent text-carbon-6 hover:bg-carbon-1/60 hover:text-white'}`}>
                <Icon name={n.icon} className="h-5 w-5" />
                <span className="flex-1">{n.label}</span>
                {n.to === '/activity' && waiting > 0 && (
                  <span className="rounded-full bg-bolt px-2 text-xs text-carbon">{waiting}</span>
                )}
              </NavLink>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 px-10 py-10">
          <div className="mx-auto max-w-7xl">
            {me && !me.allowed ? (
              <div className="card max-w-xl">
                <div className="eyebrow mb-1">Access</div>
                <h1 className="text-4xl">Access required</h1>
                <p className="mt-3 text-carbon-2">{me.email} doesn't have access to this app yet. Ask the app owner to add you.</p>
              </div>
            ) : (
              <>
                <Alert>{error}</Alert>
                <HealthBanner />
                <Routes>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/processes" element={<ProcessesPage />} />
                  <Route path="/processes/:name" element={<ProcessDetailPage />} />
                  <Route path="/build" element={<BuildPage />} />
                  <Route path="/review" element={<ReviewPage />} />
                  <Route path="/promote" element={<PromotePage />} />
                  <Route path="/rollback" element={<RollbackPage />} />
                  <Route path="/activity" element={<ActivityPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

const STALE_HOURS = 26 // the list refreshes daily; allow some slack

/** Warns when the process list (versions, what's live) may be out of date. */
function HealthBanner() {
  const { catalog, loading, refreshCatalog, refreshing, autoRefreshed } = useData()
  if (loading || !catalog) return null
  if (refreshing === 'started' && autoRefreshed) {
    return (
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded border border-carbon-7 bg-white px-4 py-3 text-sm text-carbon-2">
        <Spinner />
        <span className="flex-1">
          Updating the process list from Boomi{catalog.generated_at && <> (last updated {timeAgo(catalog.generated_at)})</>}.
          It reloads by itself in a few minutes; you can keep working.
        </span>
      </div>
    )
  }
  const comps = catalog.components
  const age = catalog.generated_at ? (Date.now() - new Date(catalog.generated_at).getTime()) / 3_600_000 : Infinity
  const oldFormat = comps.length > 0 && comps.every((c) => c.packages === undefined)
  const message = !catalog.generated_at ? "The process list hasn't been loaded from Boomi yet."
    : oldFormat ? 'Refresh the process list to load every version, sub-processes and change tracking.'
    : age > STALE_HOURS ? `The process list was last updated ${timeAgo(catalog.generated_at)}, so what's shown may be out of date.`
    : ''
  if (!message) return null
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded border border-bolt/40 bg-bolt/10 px-4 py-3 text-sm text-carbon">
      <Icon name="clock" className="h-4 w-4 shrink-0 text-bolt-dark" />
      <span className="flex-1">{message}</span>
      <button type="button" className="btn-outline px-3 py-1.5 text-xs" disabled={refreshing !== 'idle'} onClick={refreshCatalog}>
        <Icon name="refresh" className="h-3.5 w-3.5" />
        {refreshing === 'started' ? 'Refreshing, back in a few minutes' : refreshing === 'busy' ? 'Requesting…' : 'Refresh now'}
      </button>
    </div>
  )
}
