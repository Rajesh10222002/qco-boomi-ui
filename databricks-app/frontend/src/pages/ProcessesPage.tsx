import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Card, Empty, PageHeader, ProcessStatusChip, Spinner } from '../components/ui'
import { api } from '../api'
import { useData } from '../lib/data'
import { STATUS_LABEL, timeAgo, type ProcessStatus } from '../lib/state'

export default function ProcessesPage() {
  const { rows, loading, catalog } = useData()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'all' | ProcessStatus>('all')
  const [refresh, setRefresh] = useState<'idle' | 'busy' | 'started'>('idle')

  const list = rows.filter((r) =>
    (status === 'all' || r.status === status) && r.name.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <>
      <PageHeader eyebrow="Boomi" title="Processes"
        subtitle={<>Every process in the Boomi account and the version running in each environment.
          {catalog?.generated_at && <> List updated {timeAgo(catalog.generated_at)}.</>}</>}
        actions={
          <button className="btn-outline" disabled={refresh !== 'idle'}
            onClick={() => { setRefresh('busy'); api.refreshProcesses().then(() => setRefresh('started'), () => setRefresh('idle')) }}>
            <Icon name="refresh" className="h-4 w-4" />
            {refresh === 'started' ? 'Refreshing, back in a minute' : refresh === 'busy' ? 'Requesting…' : 'Refresh from Boomi'}
          </button>
        } />

      <Card>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="relative min-w-64 flex-1">
            <Icon name="search" className="absolute left-3 top-3 h-4 w-4 text-carbon-4" />
            <input className="input pl-9" placeholder="Search processes" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">All statuses</option>
            {(Object.keys(STATUS_LABEL) as ProcessStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>

        {loading ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
          : list.length === 0 ? <Empty icon="search">{rows.length ? 'No process matches.' : 'No processes yet. Click Refresh from Boomi.'}</Empty>
          : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-carbon-7">
                  <th className="th">Process</th><th className="th">Dev</th><th className="th">PD</th><th className="th">Status</th><th className="th" />
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-7">
                {list.map((r) => (
                  <tr key={r.name} className="hover:bg-carbon-8">
                    <td className="td">
                      <Link className="font-bold hover:text-infrared" to={`/processes/${encodeURIComponent(r.name)}`}>{r.name}</Link>
                    </td>
                    <td className="td">{r.dev ? <><b>{r.dev.version || '—'}</b> <span className="text-xs text-carbon-3">{timeAgo(r.dev.deployed_at)}</span></> : <span className="text-carbon-5">—</span>}</td>
                    <td className="td">{r.prod ? <><b>{r.prod.version || '—'}</b> <span className="text-xs text-carbon-3">{timeAgo(r.prod.deployed_at)}</span></> : <span className="text-carbon-5">—</span>}</td>
                    <td className="td"><ProcessStatusChip status={r.status} /></td>
                    <td className="td text-right">
                      <Link className="btn-ghost" to={`/processes/${encodeURIComponent(r.name)}`}>Open <Icon name="arrow" className="h-4 w-4" /></Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </Card>
    </>
  )
}
