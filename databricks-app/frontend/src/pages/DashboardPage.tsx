import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Card, Empty, PageHeader, ProcessStatusChip, RunStatus, Spinner, Stat } from '../components/ui'
import { useData } from '../lib/data'
import { WORKFLOW_LABEL, runProcess, timeAgo } from '../lib/state'

export default function DashboardPage() {
  const { rows, runs, ledger, loading, me } = useData()
  const ready = rows.filter((r) => r.status === 'ready' || r.status === 'dev-only')
  const waiting = (runs ?? []).filter((r) => r.status === 'waiting')
  const since = Date.now() - 30 * 86400_000
  const recentDeploys = (ledger ?? []).filter((r) => new Date(r.timestamp).getTime() >= since).length
  const deployed = rows.filter((r) => r.dev || r.prod)
  const activity = (runs ?? []).filter((r) => r.workflow !== 'list-processes.yml').slice(0, 8)

  return (
    <>
      <PageHeader eyebrow="Overview" title={`Welcome${me?.name ? `, ${me.name}` : ''}`}
        subtitle="Where every Boomi process stands in Dev and PD, what's ready to go, and what's waiting on an approver."
        actions={<>
          <Link to="/build" className="btn"><Icon name="hammer" className="h-4 w-4" /> Build to Dev</Link>
          <Link to="/promote" className="btn-outline"><Icon name="zap" className="h-4 w-4" /> Promote to PD</Link>
        </>} />

      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Processes" value={loading ? '…' : rows.length} icon="layers" />
        <Stat label="Live in PD" value={loading ? '…' : rows.filter((r) => r.prod).length} icon="shield" />
        <Stat label="Ready to promote" value={loading ? '…' : ready.length} icon="zap" tone="bolt" />
        <Stat label="Awaiting approval" value={runs ? waiting.length : '…'} icon="clock" tone={waiting.length ? 'infrared' : 'carbon'} />
        <Stat label="Deployments · 30 days" value={ledger ? recentDeploys : '…'} icon="package" />
      </div>

      {waiting.length > 0 && (
        <Card title="Waiting for approval" icon="clock" className="mb-6 border-l-4 border-l-bolt">
          <ul className="divide-y divide-carbon-7">
            {waiting.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <div className="font-bold">{WORKFLOW_LABEL[r.workflow]} · {runProcess(r)}</div>
                  <div className="text-xs text-carbon-3">Requested {timeAgo(r.created_at)}</div>
                </div>
                <a className="btn-outline" href={r.html_url} target="_blank" rel="noreferrer">
                  Review &amp; approve <Icon name="external" className="h-4 w-4" />
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Release pipeline" icon="layers" className="xl:col-span-2"
          actions={<Link to="/processes" className="btn-ghost">All processes <Icon name="arrow" className="h-4 w-4" /></Link>}>
          {loading ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
            : deployed.length === 0 ? <Empty icon="package">Nothing deployed yet. Start with <Link className="link" to="/build">Build to Dev</Link>.</Empty>
            : (
              <table className="w-full">
                <thead><tr className="border-b border-carbon-7"><th className="th">Process</th><th className="th">Dev</th><th className="th">PD</th><th className="th">Status</th></tr></thead>
                <tbody className="divide-y divide-carbon-7">
                  {deployed.slice(0, 10).map((r) => (
                    <tr key={r.name} className="hover:bg-carbon-8">
                      <td className="td"><Link className="font-bold hover:text-infrared" to={`/processes/${encodeURIComponent(r.name)}`}>{r.name}</Link></td>
                      <td className="td">{r.dev?.version || '—'}</td>
                      <td className="td">{r.prod?.version || '—'}</td>
                      <td className="td"><ProcessStatusChip status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </Card>

        <Card title="Recent activity" icon="activity"
          actions={<Link to="/activity" className="btn-ghost">All <Icon name="arrow" className="h-4 w-4" /></Link>}>
          {!runs ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
            : activity.length === 0 ? <Empty>No activity yet.</Empty>
            : (
              <ul className="space-y-4">
                {activity.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <a className="block truncate text-sm font-bold hover:text-infrared" href={r.html_url} target="_blank" rel="noreferrer">
                        {WORKFLOW_LABEL[r.workflow]}
                      </a>
                      <div className="truncate text-xs text-carbon-3">{runProcess(r) || r.title} · {timeAgo(r.created_at)}</div>
                    </div>
                    <RunStatus run={r} />
                  </li>
                ))}
              </ul>
            )}
        </Card>
      </div>
    </>
  )
}
