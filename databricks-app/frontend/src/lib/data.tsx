// Shared data (catalog, what's deployed, history, runs) loaded once and
// refreshed in the background, so every page and picker shows the same thing.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import type { Catalog, Deployment, LedgerRow, Me, Run } from '../types'
import { buildRows, type ProcessRow } from './state'

interface Data {
  me: Me | null
  catalog: Catalog | null
  current: Deployment[] | null
  ledger: LedgerRow[] | null
  runs: Run[] | null
  rows: ProcessRow[]
  error: string | null
  loading: boolean
  reload: () => void
  reloadRuns: () => void
  /** Ask Boomi for a fresh process list; the page reloads itself when it's likely ready. */
  refreshCatalog: () => void
  refreshing: 'idle' | 'busy' | 'started'
  /** True when the app itself started the refresh because the list was over an hour old. */
  autoRefreshed: boolean
}

const Ctx = createContext<Data | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [current, setCurrent] = useState<Deployment[] | null>(null)
  const [ledger, setLedger] = useState<LedgerRow[] | null>(null)
  const [runs, setRuns] = useState<Run[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState<'idle' | 'busy' | 'started'>('idle')
  const [autoRefreshed, setAutoRefreshed] = useState(false)
  const autoTried = useRef(false)

  const fail = (e: Error) => setError(e.message)

  const reloadRuns = useCallback(() => {
    api.runs(undefined, 50).then(setRuns).catch(fail)
  }, [])

  const reload = useCallback(() => {
    setLoading(true)
    setError(null)
    Promise.all([
      api.me().then(setMe),
      api.processes().then(setCatalog),
      api.current().then(setCurrent),
      api.ledger().then(setLedger),
      api.runs(undefined, 50).then(setRuns),
    ])
      .catch(fail)
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    reload()
    const t = setInterval(reloadRuns, 20000)
    return () => clearInterval(t)
  }, [reload, reloadRuns])

  /** A refresh is on its way: reload the list as it's likely to be ready (one to three minutes). */
  const awaitCatalog = useCallback(() => {
    setRefreshing('started')
    for (const s of [90, 150, 240]) setTimeout(() => api.processes().then(setCatalog).catch(() => undefined), s * 1000)
    setTimeout(() => { setRefreshing('idle'); setAutoRefreshed(false) }, 240_000)
  }, [])

  const refreshCatalog = useCallback(() => {
    setRefreshing('busy')
    api.refreshProcesses().then(awaitCatalog, (e: Error) => { setRefreshing('idle'); setError(e.message) })
  }, [awaitCatalog])

  // Once per visit: if the list is over an hour old, the server starts a refresh
  // (unless one is already running or was started in the last few minutes).
  useEffect(() => {
    if (!catalog || autoTried.current) return
    autoTried.current = true
    const age = catalog.generated_at ? Date.now() - new Date(catalog.generated_at).getTime() : Infinity
    const oldFormat = catalog.components.length > 0 && catalog.components.every((c) => c.packages === undefined)
    if (age < 3_600_000 && !oldFormat) return
    api.autoRefreshProcesses().then((r) => {
      if (r.started || r.reason === 'running' || r.reason === 'recently-started') {
        setAutoRefreshed(true)
        awaitCatalog()
      }
    }, () => undefined)  // quiet: the banner's "Refresh now" is still there
  }, [catalog, awaitCatalog])

  const rows = useMemo(() => buildRows(catalog?.components ?? [], current ?? []), [catalog, current])

  return (
    <Ctx.Provider value={{ me, catalog, current, ledger, runs, rows, error, loading, reload, reloadRuns, refreshCatalog, refreshing, autoRefreshed }}>
      {children}
    </Ctx.Provider>
  )
}

export function useData(): Data {
  const d = useContext(Ctx)
  if (!d) throw new Error('useData outside DataProvider')
  return d
}
