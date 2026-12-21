import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import type { DispatchResult, Run, RunDetail } from '../types'

// ---------------------------------------------------------------- data hook
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = [], refreshMs?: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const reload = useCallback(() => {
    setLoading(true)
    return fnRef
      .current()
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => {
    reload()
    if (!refreshMs) return
    const t = setInterval(reload, refreshMs)
    return () => clearInterval(t)
  }, [reload, refreshMs])

  return { data, error, loading, reload }
}

// ---------------------------------------------------------------- layout bits
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold text-navy">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions}
    </div>
  )
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {message}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-slate-500">{children}</p>
}

export const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString() : '')
export const short = (id?: string) => (id ? `${id.slice(0, 8)}…` : '')

// ---------------------------------------------------------------- status
const PILL: Record<string, string> = {
  success: 'bg-emerald-100 text-emerald-800',
  failure: 'bg-red-100 text-red-800',
  cancelled: 'bg-slate-200 text-slate-700',
  skipped: 'bg-slate-200 text-slate-700',
  waiting: 'bg-amber-100 text-amber-800',
  running: 'bg-sky-100 text-sky-800',
}

export function runState(r: Pick<Run, 'status' | 'conclusion'>): { key: string; label: string } {
  if (r.status === 'completed') return { key: r.conclusion || 'cancelled', label: r.conclusion || 'completed' }
  if (r.status === 'waiting') return { key: 'waiting', label: 'awaiting approval' }
  return { key: 'running', label: r.status.replace('_', ' ') }
}

export function StatusPill({ run }: { run: Pick<Run, 'status' | 'conclusion'> }) {
  const s = runState(run)
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${PILL[s.key] ?? PILL.running}`}>
      {s.label}
    </span>
  )
}

export const isActive = (r: Pick<Run, 'status'>) => r.status !== 'completed'

// ---------------------------------------------------------------- after a dispatch
/** Shows the run a form just started and follows it until it finishes. */
export function RunTracker({ result }: { result: DispatchResult }) {
  const [run, setRun] = useState<RunDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!result.run_id) return
    let stop = false
    const tick = () =>
      api
        .run(result.run_id!)
        .then((r) => {
          if (stop) return
          setRun(r)
          setError(null)
          if (isActive(r)) setTimeout(tick, 5000)
        })
        .catch((e: Error) => !stop && setError(e.message))
    tick()
    return () => {
      stop = true
    }
  }, [result.run_id])

  return (
    <div className="card mt-6 border-navy-600/30 bg-navy-50">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium text-navy">Run started</span>
        {run && <StatusPill run={run} />}
        <a className="text-sm text-sky-700 underline" href={result.run_url || result.actions_url} target="_blank" rel="noreferrer">
          {result.run_url ? 'Open run in GitHub' : 'Open workflow in GitHub'}
        </a>
      </div>
      {!result.run_id && (
        <p className="mt-2 text-sm text-slate-600">
          GitHub didn't return the run id; it will appear on the Runs page within a few seconds.
        </p>
      )}
      {run?.waiting_for_approval && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Waiting for a required reviewer. Approve it in GitHub on the run page under <b>Review deployments</b>.
        </p>
      )}
      {run && run.jobs.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {run.jobs.map((j) => (
            <li key={j.name} className="flex items-center gap-2">
              <StatusPill run={{ status: j.status, conclusion: j.conclusion }} />
              <a href={j.html_url} target="_blank" rel="noreferrer" className="hover:underline">
                {j.name}
              </a>
            </li>
          ))}
        </ul>
      )}
      <ErrorBanner message={error} />
    </div>
  )
}

/** Wraps a form submit: busy state, error text, and the run it started. */
export function useDispatch() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<DispatchResult | null>(null)
  const submit = async (fn: () => Promise<DispatchResult>) => {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      setResult(await fn())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, result, submit }
}
