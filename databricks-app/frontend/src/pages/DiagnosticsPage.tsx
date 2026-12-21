import type { ReactNode } from 'react'
import { api } from '../api'
import { ErrorBanner, PageHeader, RunTracker, useAsync, useDispatch } from '../components/ui'

const REQUIRED = ['ci.yml', 'cd.yml', 'rollback.yml', 'deployment-history.yml', 'list-processes.yml']

export default function DiagnosticsPage() {
  const diag = useAsync(() => api.diagGithub())
  const list = useDispatch()
  const d = diag.data
  const missing = d?.repo_info ? REQUIRED.filter((w) => !d.repo_info!.workflows.includes(w)) : []

  const row = (label: string, value: ReactNode) => (
    <div className="grid grid-cols-3 gap-4 border-b border-slate-100 py-2 text-sm last:border-0">
      <div className="text-slate-500">{label}</div>
      <div className="col-span-2">{value}</div>
    </div>
  )

  return (
    <>
      <PageHeader
        title="Diagnostics"
        subtitle="Checks that this app can reach GitHub and the backend repo. On Databricks Free Edition this is the first thing to confirm, since outbound internet access from apps may be restricted."
        actions={<button className="btn-secondary" onClick={() => diag.reload()}>Re-check</button>}
      />
      <section className="card mb-6">
        <h2 className="mb-2 font-semibold text-navy">GitHub connection</h2>
        <ErrorBanner message={diag.error} />
        {diag.loading && !d && <p className="text-sm text-slate-500">Checking…</p>}
        {d && (
          <>
            {row('Result', d.ok
              ? <span className="font-medium text-emerald-700">Connected</span>
              : <span className="font-medium text-red-700">Failed</span>)}
            {row('Backend repo', <span className="mono">{d.repo} @ {d.ref}</span>)}
            {row('Credentials', d.credentials === 'github-app' ? 'GitHub App' : d.credentials === 'pat' ? 'Personal access token (local dev)' : 'None configured')}
            {d.error && row('Error', <span className="mono text-red-700">{d.error}</span>)}
            {d.repo_info && row('Workflows found', <span className="mono">{d.repo_info.workflows.join(', ')}</span>)}
            {missing.length > 0 && row('Missing', <span className="mono text-red-700">{missing.join(', ')}</span>)}
          </>
        )}
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold text-navy">Boomi connection</h2>
        <p className="mb-3 text-sm text-slate-600">
          Runs <b>List Boomi Processes</b> in the backend repo. A green run means its Boomi secrets work; the process list is in the run's summary.
        </p>
        <ErrorBanner message={list.error} />
        <button className="btn" disabled={list.busy} onClick={() => list.submit(() => api.listProcesses())}>
          {list.busy ? 'Starting…' : 'Run List Boomi Processes'}
        </button>
        {list.result && <RunTracker result={list.result} />}
      </section>
    </>
  )
}
