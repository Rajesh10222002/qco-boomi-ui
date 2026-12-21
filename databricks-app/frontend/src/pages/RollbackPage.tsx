import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { Empty, ErrorBanner, PageHeader, RunTracker, fmt, useAsync, useDispatch } from '../components/ui'
import ProcessInput from './ProcessInput'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function RollbackPage() {
  const [env, setEnv] = useState<'dev' | 'prod'>('prod')
  const [process, setProcess] = useState('')
  const [packageId, setPackageId] = useState('')
  const [allowUndeployed, setAllowUndeployed] = useState(false)
  const rb = useDispatch()
  const hist = useDispatch()

  const name = process.trim()
  const ledger = useAsync(() => (name ? api.ledger(name, env) : Promise.resolve([])), [name, env])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    rb.submit(() =>
      api.rollback({ environment: env, process_name: name, package_id: packageId.trim(), allow_undeployed: allowUndeployed }),
    )
  }

  return (
    <>
      <PageHeader
        title="Rollback"
        subtitle="Redeploys an earlier package of a process (rollback.yml). The workflow checks the package against Boomi's deployment history before deploying, behind the same environment approval."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={submit} className="card space-y-4">
          <div>
            <label className="label" htmlFor="env">Environment</label>
            <select id="env" className="input" value={env} onChange={(e) => setEnv(e.target.value as 'dev' | 'prod')}>
              <option value="prod">PD</option>
              <option value="dev">Dev</option>
            </select>
          </div>
          <ProcessInput value={process} onChange={setProcess} />
          <div>
            <label className="label" htmlFor="pkg">Package ID to roll back to</label>
            <input id="pkg" className="input mono" required value={packageId} onChange={(e) => setPackageId(e.target.value)}
              placeholder="pick one on the right, or paste from Deployment History" />
            {packageId && !UUID.test(packageId.trim()) && <p className="mt-1 text-xs text-red-700">Not a package id.</p>}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={allowUndeployed} onChange={(e) => setAllowUndeployed(e.target.checked)} />
            <span>
              Allow a package Boomi has no deployment record of in this environment
              <span className="block text-xs text-slate-500">Override — only when you know the package is right.</span>
            </span>
          </label>
          <ErrorBanner message={rb.error} />
          <button className="btn" disabled={rb.busy || !name || !UUID.test(packageId.trim())}>
            {rb.busy ? 'Starting…' : 'Request rollback'}
          </button>
        </form>

        <section className="card">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-navy">Previous deployments (ledger)</h2>
            <button type="button" className="btn-secondary" disabled={!name || hist.busy}
              onClick={() => hist.submit(() => api.history({ environment: env, process_name: name }))}>
              Full history from Boomi
            </button>
          </div>
          <ErrorBanner message={ledger.error || hist.error} />
          {!name && <Empty>Enter a process name.</Empty>}
          {name && ledger.data?.length === 0 && <Empty>No ledger rows for this process in {env === 'prod' ? 'PD' : 'Dev'}.</Empty>}
          <ul className="divide-y divide-slate-100">
            {(ledger.data ?? []).map((r) => (
              <li key={`${r.timestamp}-${r.package_id}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <div className="font-medium">{r.version || '—'} <span className="text-xs text-slate-500">{r.action}</span></div>
                  <div className="mono text-slate-500">{r.package_id}</div>
                  <div className="text-xs text-slate-500">{fmt(r.timestamp)} · {r.requested_by}</div>
                </div>
                <button type="button" className="btn-secondary" onClick={() => setPackageId(r.package_id)}>Use</button>
              </li>
            ))}
          </ul>
          {hist.result && (
            <p className="mt-3 text-sm text-slate-600">
              History run started — the table is in its job summary:{' '}
              <a className="text-sky-700 underline" href={hist.result.run_url || hist.result.actions_url} target="_blank" rel="noreferrer">
                open in GitHub
              </a>
            </p>
          )}
        </section>
      </div>
      {rb.result && <RunTracker result={rb.result} />}
    </>
  )
}
