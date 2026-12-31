// Shared data (catalog, what's deployed, history, runs) loaded once and
// refreshed in the background, so every page and picker shows the same thing.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, USE_MOCKS } from '../api'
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
}

const Ctx = createContext<Data | null>(null)

// The last data seen is kept in the browser and shown at once on the next visit,
// while the real data loads behind it, so the app opens populated, not blank.
const CACHE_KEY = 'qco-boomi-ui:last-data:v1'
const CACHE_MAX_AGE_MS = 12 * 3_600_000

interface Cached { me: Me | null; catalog: Catalog; current: Deployment[]; ledger: LedgerRow[]; runs: Run[] }

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as Cached & { savedAt: number }
    if (!c.catalog || !c.current || !c.ledger || Date.now() - c.savedAt > CACHE_MAX_AGE_MS) return null
    return c
  } catch {
    return null
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const cached = useRef(USE_MOCKS ? null : readCache()).current
  const [me, setMe] = useState<Me | null>(cached?.me ?? null)
  const [catalog, setCatalog] = useState<Catalog | null>(cached?.catalog ?? null)
  const [current, setCurrent] = useState<Deployment[] | null>(cached?.current ?? null)
  const [ledger, setLedger] = useState<LedgerRow[] | null>(cached?.ledger ?? null)
  const [runs, setRuns] = useState<Run[] | null>(cached?.runs ?? null)
  const [error, setError] = useState<string | null>(null)
  // Only "loading" (spinners) when there is nothing to show yet.
  const [loading, setLoading] = useState(!cached)
  const hasData = useRef(!!cached)
  const [refreshing, setRefreshing] = useState<'idle' | 'busy' | 'started'>('idle')
  const autoTried = useRef(false)

  const fail = (e: Error) => setError(e.message)

  const reloadRuns = useCallback(() => {
    api.runs(undefined, 50).then(setRuns).catch(fail)
  }, [])

  const reload = useCallback(() => {
    if (!hasData.current) setLoading(true)
    setError(null)
    Promise.all([
      api.me().then(setMe),
      api.processes().then(setCatalog),
      api.current().then(setCurrent),
      api.ledger().then(setLedger),
      api.runs(undefined, 50).then(setRuns),
    ])
      .catch(fail)
      .finally(() => { hasData.current = true; setLoading(false) })
  }, [])

  useEffect(() => {
    if (USE_MOCKS || !catalog || !current || !ledger || !runs) return
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ me, catalog, current, ledger, runs, savedAt: Date.now() }))
    } catch { /* storage full or blocked: the app just opens without the head start */ }
  }, [me, catalog, current, ledger, runs])

  useEffect(() => {
    reload()
    const t = setInterval(reloadRuns, 20000)
    return () => clearInterval(t)
  }, [reload, reloadRuns])

  /** A refresh is on its way: reload the list as it's likely to be ready (one to three minutes). */
  const awaitCatalog = useCallback(() => {
    setRefreshing('started')
    for (const s of [90, 150, 240]) setTimeout(() => api.processes().then(setCatalog).catch(() => undefined), s * 1000)
    setTimeout(() => setRefreshing('idle'), 240_000)
  }, [])

  const refreshCatalog = useCallback(() => {
    setRefreshing('busy')
    api.refreshProcesses().then(awaitCatalog, (e: Error) => { setRefreshing('idle'); setError(e.message) })
  }, [awaitCatalog])

  // Once per visit: if the list is stale, the server starts a refresh (unless one is
  // already running or just started). Normally it isn't: the server keeps the list
  // fresh while it runs, so this is only a safety net.
  useEffect(() => {
    if (!catalog || autoTried.current) return
    autoTried.current = true
    const age = catalog.generated_at ? Date.now() - new Date(catalog.generated_at).getTime() : Infinity
    const oldFormat = catalog.components.length > 0 && catalog.components.every((c) => c.packages === undefined)
    if (age < 2_700_000 && !oldFormat) return
    api.autoRefreshProcesses().then((r) => {
      if (r.started || r.reason === 'running' || r.reason === 'recently-started') awaitCatalog()
    }, () => undefined)  // quiet: the banner's "Refresh now" is still there
  }, [catalog, awaitCatalog])

  const rows = useMemo(() => buildRows(catalog?.components ?? [], current ?? []), [catalog, current])

  return (
    <Ctx.Provider value={{ me, catalog, current, ledger, runs, rows, error, loading, reload, reloadRuns, refreshCatalog, refreshing }}>
      {children}
    </Ctx.Provider>
  )
}

export function useData(): Data {
  const d = useContext(Ctx)
  if (!d) throw new Error('useData outside DataProvider')
  return d
}
