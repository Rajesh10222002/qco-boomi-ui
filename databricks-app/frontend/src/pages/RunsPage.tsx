import { useState } from 'react'
import { api } from '../api'
import { Empty, ErrorBanner, PageHeader, StatusPill, fmt, useAsync } from '../components/ui'
import type { Workflow } from '../types'

const FILTERS: { value: Workflow | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'ci.yml', label: 'Build & Deploy to Dev' },
  { value: 'cd.yml', label: 'Promote' },
  { value: 'rollback.yml', label: 'Rollback' },
  { value: 'deployment-history.yml', label: 'Deployment History' },
  { value: 'list-processes.yml', label: 'List Processes' },
]

export default function RunsPage() {
  const [wf, setWf] = useState<Workflow | ''>('')
  const runs = useAsync(() => api.runs(wf || undefined, 50), [wf], 15000)

  return (
    <>
      <PageHeader
        title="Runs"
        subtitle="Workflow runs in qco-boomi-cicd started from this app or the Actions tab. Refreshes every 15 seconds."
        actions={
          <select className="input w-56" value={wf} onChange={(e) => setWf(e.target.value as Workflow | '')}>
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
        }
      />
      <section className="card">
        <ErrorBanner message={runs.error} />
        {runs.data?.length === 0 && <Empty>No runs.</Empty>}
        {!!runs.data?.length && (
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Workflow</th>
                <th className="th">Status</th>
                <th className="th">Started</th>
                <th className="th">Triggered by</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {runs.data.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 last:border-0">
                  <td className="td">
                    <div className="font-medium">{r.name} <span className="text-slate-500">#{r.run_number}</span></div>
                    {r.title !== r.name && <div className="text-xs text-slate-500">{r.title}</div>}
                  </td>
                  <td className="td"><StatusPill run={r} /></td>
                  <td className="td">{fmt(r.created_at)}</td>
                  <td className="td">{r.actor}</td>
                  <td className="td text-right">
                    <a className="text-sm text-sky-700 underline" href={r.html_url} target="_blank" rel="noreferrer">GitHub</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
