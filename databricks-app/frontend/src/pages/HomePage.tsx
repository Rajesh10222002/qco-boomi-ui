import { Link } from 'react-router-dom'
import { api } from '../api'
import { Empty, ErrorBanner, PageHeader, StatusPill, fmt, isActive, short, useAsync } from '../components/ui'
import type { Deployment } from '../types'

export default function HomePage() {
  const current = useAsync(() => api.current())
  const runs = useAsync(() => api.runs(undefined, 10), [], 15000)

  // One row per process, Dev and PD side by side.
  const byProcess = new Map<string, { dev?: Deployment; prod?: Deployment }>()
  for (const d of current.data ?? []) {
    const row = byProcess.get(d.process_name) ?? {}
    if (d.environment === 'dev' || d.environment === 'prod') row[d.environment] = d
    byProcess.set(d.process_name, row)
  }

  const cell = (d?: Deployment) =>
    d ? (
      <div>
        <div className="font-medium">{d.version || '—'}</div>
        <div className="mono text-slate-500" title={d.package_id}>
          {short(d.package_id)} · {fmt(d.deployed_at)}
        </div>
      </div>
    ) : (
      <span className="text-slate-400">not deployed</span>
    )

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="What's live in Dev and PD according to the deployment ledger in qco-boomi-cicd, and the latest workflow runs."
        actions={
          <div className="flex gap-2">
            <Link to="/build" className="btn">Build to Dev</Link>
            <Link to="/promote" className="btn-secondary">Promote to PD</Link>
          </div>
        }
      />

      <section className="card mb-6">
        <h2 className="mb-3 font-semibold text-navy">Current deployments</h2>
        <ErrorBanner message={current.error} />
        {current.data && byProcess.size === 0 && (
          <Empty>Nothing recorded yet. The ledger fills in after the first Build &amp; Deploy to Dev.</Empty>
        )}
        {byProcess.size > 0 && (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Process</th>
                <th className="th">Dev</th>
                <th className="th">PD</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {[...byProcess.entries()].map(([name, row]) => {
                const pending = row.dev && row.dev.package_id !== row.prod?.package_id
                return (
                  <tr key={name} className="border-b border-slate-100 last:border-0">
                    <td className="td font-medium">{name}</td>
                    <td className="td">{cell(row.dev)}</td>
                    <td className="td">{cell(row.prod)}</td>
                    <td className="td text-right">
                      {pending && (
                        <Link className="text-sm text-sky-700 underline" to={`/promote?process=${encodeURIComponent(name)}`}>
                          Promote
                        </Link>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-navy">Recent runs</h2>
          <Link to="/runs" className="text-sm text-sky-700 underline">All runs</Link>
        </div>
        <ErrorBanner message={runs.error} />
        {runs.data?.length === 0 && <Empty>No runs yet.</Empty>}
        <ul className="divide-y divide-slate-100">
          {(runs.data ?? []).map((r) => (
            <li key={r.id} className="flex items-center justify-between py-2 text-sm">
              <a href={r.html_url} target="_blank" rel="noreferrer" className="hover:underline">
                <span className="font-medium">{r.name}</span> <span className="text-slate-500">#{r.run_number}</span>
              </a>
              <span className="flex items-center gap-3 text-slate-500">
                {fmt(r.created_at)}
                <StatusPill run={r} />
                {isActive(r) && <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
