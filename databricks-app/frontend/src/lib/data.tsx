// Shared data (catalog, what's deployed, history, runs) loaded once and
// refreshed in the background, so every page and picker shows the same thing.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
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

  const refreshCatalog = useCallback(() => {
    setRefreshing('busy')
    api.refreshProcesses().then(() => {
      setRefreshing('started')
      // The list comes back from Boomi in one to three minutes.
      for (const s of [90, 150, 240]) setTimeout(() => api.processes().then(setCatalog).catch(() => undefined), s * 1000)
      setTimeout(() => setRefreshing('idle'), 240_000)
    }, (e: Error) => { setRefreshing('idle'); setError(e.message) })
  }, [])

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
