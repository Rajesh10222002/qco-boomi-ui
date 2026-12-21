import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Card, Empty, PageHeader, RunStatus, Spinner } from '../components/ui'
import { useData } from '../lib/data'
import { ACTION_LABEL, ENV_LABEL, WORKFLOW_LABEL, fmtDate, runProcess, short, timeAgo } from '../lib/state'
import type { LedgerRow } from '../types'

function toCsv(rows: LedgerRow[]) {
  const cols: (keyof LedgerRow)[] = ['timestamp', 'process_name', 'environment', 'version', 'action', 'package_id', 'requested_by', 'comment', 'run_url']
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(String(r[c] ?? ''))).join(','))].join('\n')
}

export default function ActivityPage() {
  const { ledger, runs, reloadRuns } = useData()
  const [tab, setTab] = useState<'deployments' | 'requests'>('deployments')
  const [env, setEnv] = useState('all')
  const [q, setQ] = useState('')

  const deployments = (ledger ?? []).filter((r) =>
    (env === 'all' || r.environment === env) && r.process_name.toLowerCase().includes(q.trim().toLowerCase()))
  const requests = (runs ?? []).filter((r) => r.workflow !== 'list-processes.yml')

  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(deployments)], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'boomi-deployments.csv' })
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <PageHeader eyebrow="Audit" title="Activity" subtitle="Every deployment, and every request made from this app." />

      <div className="mb-4 flex gap-1 border-b-2 border-carbon-7">
        {(['deployments', 'requests'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)}
            className={`-mb-0.5 border-b-2 px-5 py-2.5 text-sm font-bold uppercase tracking-brand ${tab === t ? 'border-infrared text-carbon' : 'border-transparent text-carbon-3 hover:text-carbon'}`}>
            {t === 'deployments' ? 'Deployments' : 'Requests'}
          </button>
        ))}
      </div>

      {tab === 'deployments' ? (
        <Card>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-64 flex-1">
              <Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-carbon-4" />
              <input className="input pl-9" placeholder="Filter by process" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="input w-auto" value={env} onChange={(e) => setEnv(e.target.value)}>
              <option value="all">All environments</option>
              <option value="dev">Dev</option>
              <option value="prod">PD</option>
            </select>
            <button className="btn-outline" onClick={download} disabled={!deployments.length}>
              <Icon name="download" className="h-4 w-4" /> Export CSV
            </button>
          </div>
          {!ledger ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
            : deployments.length === 0 ? <Empty>No deployments.</Empty>
            : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead><tr className="border-b border-carbon-7">
                    <th className="th">When</th><th className="th">Process</th><th className="th">Env</th><th className="th">Version</th>
                    <th className="th">Action</th><th className="th">By</th><th className="th" />
                  </tr></thead>
                  <tbody className="divide-y divide-carbon-7">
                    {deployments.map((r) => (
                      <tr key={`${r.timestamp}-${r.environment}-${r.package_id}`} className="hover:bg-carbon-8">
                        <td className="td whitespace-nowrap" title={fmtDate(r.timestamp)}>{timeAgo(r.timestamp)}</td>
                        <td className="td"><Link className="font-bold hover:text-infrared" to={`/processes/${encodeURIComponent(r.process_name)}`}>{r.process_name}</Link>
                          {r.comment && <div className="text-xs text-carbon-3">“{r.comment}”</div>}</td>
                        <td className="td"><span className="chip bg-carbon-8 text-carbon-2">{ENV_LABEL[r.environment] ?? r.environment}</span></td>
                        <td className="td"><b>{r.version || '—'}</b> <span className="mono text-carbon-4">{short(r.package_id)}</span></td>
                        <td className="td">{ACTION_LABEL[r.action] ?? r.action}</td>
                        <td className="td text-carbon-2">{r.requested_by}</td>
                        <td className="td">{r.run_url && <a className="btn-ghost" href={r.run_url} target="_blank" rel="noreferrer"><Icon name="external" className="h-4 w-4" /></a>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Card>
      ) : (
        <Card actions={<button className="btn-ghost" onClick={reloadRuns}><Icon name="refresh" className="h-4 w-4" /> Refresh</button>} title="Requests" icon="activity">
          {!runs ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
            : requests.length === 0 ? <Empty>No requests yet.</Empty>
            : (
              <table className="w-full">
                <thead><tr className="border-b border-carbon-7">
                  <th className="th">When</th><th className="th">Request</th><th className="th">Process</th><th className="th">Status</th><th className="th" />
                </tr></thead>
                <tbody className="divide-y divide-carbon-7">
                  {requests.map((r) => (
                    <tr key={r.id} className="hover:bg-carbon-8">
                      <td className="td whitespace-nowrap" title={fmtDate(r.created_at)}>{timeAgo(r.created_at)}</td>
                      <td className="td font-bold">{WORKFLOW_LABEL[r.workflow] ?? r.name}</td>
                      <td className="td">{runProcess(r) || '—'}</td>
                      <td className="td"><RunStatus run={r} /></td>
                      <td className="td text-right">
                        <a className="btn-ghost" href={r.html_url} target="_blank" rel="noreferrer">
                          {r.status === 'waiting' ? 'Approve' : 'Details'} <Icon name="external" className="h-4 w-4" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </Card>
      )}
    </>
  )
}
