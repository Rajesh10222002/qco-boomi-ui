import { NavLink, Route, Routes } from 'react-router-dom'
import { USE_MOCKS, api } from './api'
import { useAsync } from './components/ui'
import BuildPage from './pages/BuildPage'
import DiagnosticsPage from './pages/DiagnosticsPage'
import HomePage from './pages/HomePage'
import PromotePage from './pages/PromotePage'
import RollbackPage from './pages/RollbackPage'
import RunsPage from './pages/RunsPage'

const NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/build', label: 'Build & Deploy to Dev' },
  { to: '/promote', label: 'Promote to PD' },
  { to: '/rollback', label: 'Rollback' },
  { to: '/runs', label: 'Runs' },
  { to: '/diagnostics', label: 'Diagnostics' },
]

export default function App() {
  const me = useAsync(() => api.me())

  return (
    <div className="flex min-h-screen">
      <aside className="w-60 shrink-0 bg-navy text-white">
        <div className="px-5 py-5">
          <div className="text-lg font-semibold">Boomi CI/CD</div>
          <div className="text-xs text-slate-300">Dev → PD</div>
        </div>
        <nav className="flex flex-col gap-0.5 px-2">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `rounded-md px-3 py-2 text-sm ${isActive ? 'bg-white/15 font-medium' : 'text-slate-200 hover:bg-white/10'}`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-8 px-5 text-xs text-slate-400">build {__BUILD_SHA__}</div>
      </aside>

      <div className="flex-1">
        <header className="flex items-center justify-end gap-3 border-b border-slate-200 bg-white px-8 py-3 text-sm">
          {USE_MOCKS && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">MOCK DATA</span>}
          <span className="text-slate-600">{me.data?.email ?? (me.error ? 'not signed in' : '…')}</span>
        </header>

        <main className="mx-auto max-w-6xl px-8 py-8">
          {me.data && !me.data.allowed ? (
            <div className="card">
              <h1 className="text-xl font-semibold text-navy">Access required</h1>
              <p className="mt-2 text-sm text-slate-600">
                {me.data.email} isn't on this app's allowed-users list. Ask the app owner to add you.
              </p>
            </div>
          ) : (
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/build" element={<BuildPage />} />
              <Route path="/promote" element={<PromotePage />} />
              <Route path="/rollback" element={<RollbackPage />} />
              <Route path="/runs" element={<RunsPage />} />
              <Route path="/diagnostics" element={<DiagnosticsPage />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
          )}
        </main>
      </div>
    </div>
  )
}
