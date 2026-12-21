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

  const rows = useMemo(() => buildRows(catalog?.components ?? [], current ?? []), [catalog, current])

  return (
    <Ctx.Provider value={{ me, catalog, current, ledger, runs, rows, error, loading, reload, reloadRuns }}>
      {children}
    </Ctx.Provider>
  )
}

export function useData(): Data {
  const d = useContext(Ctx)
  if (!d) throw new Error('useData outside DataProvider')
  return d
}
