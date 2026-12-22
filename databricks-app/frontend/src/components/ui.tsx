import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import { useData } from '../lib/data'
import { ENV_LABEL, STATUS_LABEL, short, timeAgo, type ProcessStatus } from '../lib/state'
import type { Deployment, DispatchResult, Run, RunDetail } from '../types'
import { Icon, type IconName } from './Icon'

// ---------------------------------------------------------------- data hook
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const reload = useCallback(() => {
    setLoading(true)
    return fnRef.current()
      .then((d) => { setData(d); setError(null) })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload, setData }
}

// ---------------------------------------------------------------- layout
export function PageHeader({ eyebrow, title, subtitle, actions }: {
  eyebrow?: string; title: string; subtitle?: ReactNode; actions?: ReactNode
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
        <h1 className="break-words text-4xl leading-none text-carbon">{title}</h1>
        {subtitle && <p className="mt-3 max-w-3xl text-base text-carbon-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  )
}

export function Card({ title, icon, actions, children, className = '' }: {
  title?: string; icon?: IconName; actions?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && (
            <h2 className="flex items-center gap-2 whitespace-nowrap text-xl text-carbon">
              {icon && <Icon name={icon} className="h-5 w-5 text-infrared" />}
              {title}
            </h2>
          )}
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'warn' | 'success'; children: ReactNode }) {
  if (!children) return null
  const style = {
    error: 'border-infrared/30 bg-infrared/5 text-infrared-dark',
    warn: 'border-bolt/40 bg-bolt/10 text-carbon',
    info: 'border-carbon-7 bg-carbon-8 text-carbon-1',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  }[kind]
  const icon: IconName = kind === 'error' ? 'alert' : kind === 'success' ? 'check' : 'info'
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`mb-4 flex items-start gap-3 rounded border px-4 py-3 text-sm ${style}`}>
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

export function Empty({ icon = 'info', children }: { icon?: IconName; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-carbon-3">
      <Icon name={icon} className="h-8 w-8 text-carbon-6" />
      <div>{children}</div>
    </div>
  )
}

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />
}

export function Stat({ label, value, icon, tone = 'carbon', hint }: {
  label: string; value: ReactNode; icon: IconName; tone?: 'carbon' | 'infrared' | 'bolt'; hint?: string
}) {
  const ring = { carbon: 'bg-carbon-8 text-carbon', infrared: 'bg-infrared text-white', bolt: 'bg-bolt text-white' }[tone]
  return (
    <div className="card flex items-center gap-4 p-5">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${ring}`}>
        <Icon name={icon} className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="font-heading text-4xl leading-none text-carbon">{value}</div>
        <div className="mt-1.5 whitespace-nowrap text-sm font-bold text-carbon-2">{label}</div>
        {hint && <div className="text-xs text-carbon-4">{hint}</div>}
      </div>
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string; hint?: string }[]
}) {
  return (
    <div className="grid gap-2 sm:grid-flow-col">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={`rounded border-2 px-4 py-3 text-left transition-colors ${
            value === o.value ? 'border-infrared bg-infrared/5' : 'border-carbon-7 bg-white hover:border-carbon-5'}`}>
          <div className="text-sm font-bold text-carbon">{o.label}</div>
          {o.hint && <div className="mt-0.5 text-xs text-carbon-3">{o.hint}</div>}
        </button>
      ))}
    </div>
  )
}

/** A centred confirmation box over the page. Escape or the backdrop cancels. */
export function ConfirmDialog({ open, title, children, confirmLabel, busy, onConfirm, onCancel }: {
  open: boolean; title: string; children: ReactNode; confirmLabel: string; busy?: boolean
  onConfirm: () => void; onCancel: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon/60 p-4" onClick={onCancel}>
      <div role="dialog" aria-modal="true" aria-label={title} className="card w-full max-w-lg border-t-4 border-t-infrared"
        onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-3 text-2xl text-carbon">{title}</h2>
        <div className="space-y-3 text-sm text-carbon-2">{children}</div>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" className="btn-outline" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn" onClick={onConfirm} disabled={busy}>
            {busy ? <><Spinner /> Starting…</> : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- statuses
export const DRIFT_LABEL = 'Edits not in Dev yet'
export const DRIFT_HELP = 'Someone saved this process in Boomi after the version running in Dev was built, so Dev does not have those edits yet. Build to Dev to include them.'

/** The process was saved in Boomi after Dev's version was built: Dev is behind. */
export function DriftChip({ drift }: { drift?: { saved: string; dev: string } }) {
  if (!drift) return null
  return (
    <span className="chip bg-bolt/15 text-bolt-dark"
      title={`${DRIFT_HELP} (Boomi: saved version ${drift.saved}; Dev: saved version ${drift.dev})`}>
      <Icon name="pencil" className="h-3 w-3" /> {DRIFT_LABEL}
    </span>
  )
}

export function ProcessStatusChip({ status }: { status: ProcessStatus }) {
  const style: Record<ProcessStatus, string> = {
    'in-sync': 'bg-emerald-50 text-emerald-800',
    ready: 'bg-bolt/15 text-bolt-dark',
    'dev-only': 'bg-carbon-8 text-carbon-2',
    'pd-only': 'bg-carbon-8 text-carbon-2',
    'not-deployed': 'bg-carbon-8 text-carbon-4',
  }
  return <span className={`chip ${style[status]}`}>{STATUS_LABEL[status]}</span>
}

export function runState(r: Pick<Run, 'status' | 'conclusion'>): { key: string; label: string } {
  if (r.status === 'completed') {
    const c = r.conclusion || 'cancelled'
    return { key: c, label: { success: 'Succeeded', failure: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped' }[c] ?? c }
  }
  if (r.status === 'waiting') return { key: 'waiting', label: 'Waiting for approval' }
  if (r.status === 'queued' || r.status === 'pending' || r.status === 'requested') return { key: 'running', label: 'Queued' }
  return { key: 'running', label: 'Running' }
}

export function RunStatus({ run }: { run: Pick<Run, 'status' | 'conclusion'> }) {
  const s = runState(run)
  const style: Record<string, string> = {
    success: 'bg-emerald-50 text-emerald-800',
    failure: 'bg-infrared/10 text-infrared-dark',
    waiting: 'bg-bolt/15 text-bolt-dark',
    running: 'bg-carbon-8 text-carbon-1',
  }
  return (
    <span className={`chip ${style[s.key] ?? 'bg-carbon-8 text-carbon-3'}`}>
      {s.key === 'running' && <Spinner className="h-3 w-3" />}
      {s.label}
    </span>
  )
}

export const isActive = (r: Pick<Run, 'status'>) => r.status !== 'completed'

export function EnvCard({ env, d, highlight }: { env: 'dev' | 'prod'; d?: Deployment; highlight?: boolean }) {
  return (
    <div className={`rounded-lg border-2 p-5 ${highlight ? 'border-infrared' : 'border-carbon-7'} bg-white`}>
      <div className="text-xs font-bold uppercase tracking-label text-carbon-3">{ENV_LABEL[env]}</div>
      {d ? (
        <>
          <div className="mt-1 font-heading text-4xl leading-none text-carbon">{d.version || '—'}</div>
          <div className="mt-2 text-xs text-carbon-3">
            Package <span className="mono" title={d.package_id}>{short(d.package_id)}</span> · {timeAgo(d.deployed_at)}
          </div>
          {d.deployed_by && <div className="text-xs text-carbon-3">by {d.deployed_by}</div>}
          {d.source === 'boomi' && <div className="mt-1 text-xs font-bold text-bolt-dark">Deployed directly in Boomi</div>}
        </>
      ) : (
        <div className="mt-1 font-heading text-3xl leading-none text-carbon-5">NOT DEPLOYED</div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- after a request
/** Follows the run a request started until it finishes. */
export function RunTracker({ result, what }: { result: DispatchResult; what: string }) {
  const { reload } = useData()
  const [run, setRun] = useState<RunDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!result.run_id) return
    let stop = false
    let misses = 0
    const tick = () =>
      api.run(result.run_id!)
        .then((r) => {
          if (stop) return
          setRun(r)
          setError(null)
          misses = 0
          if (isActive(r)) setTimeout(tick, 5000)
          else reload()
        })
        .catch((e: Error) => {
          if (stop) return
          // A just-started run can 404 for a few seconds, and a single read can
          // fail transiently: keep trying for about two minutes before showing it.
          misses++
          if (misses > 24) setError(e.message)
          else setTimeout(tick, 5000)
        })
    // Give GitHub a moment to make the new run readable.
    const first = setTimeout(tick, 3000)
    return () => { stop = true; clearTimeout(first) }
  }, [result.run_id, reload])

  const done = run && !isActive(run)
  const ok = done && run.conclusion === 'success'
  return (
    <div className={`card mt-6 border-l-4 ${ok ? 'border-l-emerald-600' : done ? 'border-l-infrared' : 'border-l-bolt'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-base font-bold text-carbon">{what}</span>
          {run ? <RunStatus run={run} /> : <span className="chip bg-carbon-8 text-carbon-1"><Spinner className="h-3 w-3" /> Starting</span>}
        </div>
        <a className="btn-ghost" href={result.run_url || result.actions_url} target="_blank" rel="noreferrer">
          View details <Icon name="external" className="h-4 w-4" />
        </a>
      </div>
      {run?.waiting_for_approval && (
        <Alert kind="warn">
          Waiting for approval. The approver reviews the request and approves it in GitHub under{' '}
          <b>Review deployments</b> on the{' '}
          <a className="link" href={run.html_url} target="_blank" rel="noreferrer">request page</a>.
        </Alert>
      )}
      {run && run.jobs.length > 0 && (
        <ol className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          {run.jobs.map((j, i) => (
            <li key={j.name} className="flex items-center gap-2">
              {i > 0 && <Icon name="arrow" className="h-4 w-4 text-carbon-5" />}
              <span className="rounded border border-carbon-7 px-2.5 py-1">
                {j.name.replace(/[-_]/g, ' ')} <RunStatus run={{ status: j.status, conclusion: j.conclusion }} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </div>
  )
}

/** Wraps a request button: busy state, error text, and the run it started. */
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
  return { busy, error, result, submit, reset: () => setResult(null) }
}
