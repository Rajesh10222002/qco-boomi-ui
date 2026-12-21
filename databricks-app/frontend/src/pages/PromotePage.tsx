import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { ErrorBanner, PageHeader, RunTracker, fmt, short, useAsync, useDispatch } from '../components/ui'
import ProcessInput from './ProcessInput'

export default function PromotePage() {
  const [params] = useSearchParams()
  const [process, setProcess] = useState(params.get('process') ?? '')
  const [mode, setMode] = useState<'dry-run' | 'apply'>('dry-run')
  const d = useDispatch()
  const current = useAsync(() => api.current())

  const name = process.trim().toLowerCase()
  const find = (env: string) => current.data?.find((x) => x.process_name.toLowerCase() === name && x.environment === env)
  const dev = find('dev')
  const prod = find('prod')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    d.submit(() => api.promote({ process_name: process.trim(), extensions_mode: mode }))
  }

  return (
    <>
      <PageHeader
        title="Promote to PD"
        subtitle="Deploys the package currently in Dev to PD (cd.yml). The run opens a tracking issue with a before/after diff, then waits for the production reviewer to approve in GitHub."
      />
      <form onSubmit={submit} className="card max-w-2xl space-y-4">
        <ProcessInput value={process} onChange={setProcess} />

        {name && current.data && (
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[['Dev (will be promoted)', dev], ['PD (now)', prod]].map(([label, x]: any) => (
              <div key={label} className="rounded-md border border-slate-200 p-3">
                <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
                {x ? (
                  <>
                    <div className="font-medium">{x.version || '—'}</div>
                    <div className="mono text-slate-500" title={x.package_id}>{short(x.package_id)} · {fmt(x.deployed_at)}</div>
                  </>
                ) : (
                  <div className="text-slate-400">nothing in the ledger</div>
                )}
              </div>
            ))}
          </div>
        )}
        {name && current.data && !dev && (
          <p className="text-xs text-slate-500">
            No Dev row in the ledger. The workflow will fall back to what Boomi says is deployed in Dev, and fail if there's nothing.
          </p>
        )}

        <fieldset>
          <legend className="label">Environment extensions</legend>
          <div className="flex gap-4 text-sm">
            {(['dry-run', 'apply'] as const).map((m) => (
              <label key={m} className="flex items-center gap-2">
                <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />
                {m === 'dry-run' ? 'Dry run (show what would be set)' : 'Apply'}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">Only used when the backend repo variable EXT_SYNC is true.</p>
        </fieldset>

        <ErrorBanner message={d.error} />
        <button className="btn" disabled={d.busy || !process.trim()}>{d.busy ? 'Starting…' : 'Request promotion to PD'}</button>
      </form>
      {d.result && <RunTracker result={d.result} />}
    </>
  )
}
