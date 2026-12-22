import { Link, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { SubProcessTree, VersionsCard } from '../components/ProcessParts'
import { ChecklistScore } from '../components/ReviewView'
import { Alert, Card, DriftChip, Empty, EnvCard, PageHeader, ProcessStatusChip, Spinner } from '../components/ui'
import { useData } from '../lib/data'
import { useReview } from '../lib/review'
import { ACTION_LABEL, ENV_LABEL, fmtDate, short, timeAgo } from '../lib/state'

export default function ProcessDetailPage() {
  const name = decodeURIComponent(useParams().name ?? '')
  const { rows, ledger, loading } = useData()
  const row = rows.find((r) => r.name.toLowerCase() === name.toLowerCase())
  const history = (ledger ?? []).filter((r) => r.process_name.toLowerCase() === name.toLowerCase())
  const rv = useReview(name, 'dev-vs-pd', row?.catalog?.componentId)
  const q = `?process=${encodeURIComponent(name)}`

  return (
    <>
      <div className="mb-3"><Link to="/processes" className="btn-ghost px-0">‹ All processes</Link></div>
      <PageHeader eyebrow="Process" title={name}
        subtitle={row && <span className="flex flex-wrap gap-2"><ProcessStatusChip status={row.status} /><DriftChip drift={row.drift} /></span>}
        actions={<>
          <Link className="btn" to={`/build${q}`}><Icon name="hammer" className="h-4 w-4" /> Build to Dev</Link>
          <Link className="btn-outline" to={`/promote${q}`}><Icon name="zap" className="h-4 w-4" /> Promote</Link>
          <Link className="btn-outline" to={`/rollback${q}`}><Icon name="undo" className="h-4 w-4" /> Rollback</Link>
        </>} />

      {loading ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div> : (
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <EnvCard env="dev" d={row?.dev} />
              <EnvCard env="prod" d={row?.prod} highlight />
            </div>

            {row?.drift && (
              <Alert kind="warn">
                This process was changed in Boomi after the version in Dev was built
                {row.catalog?.modifiedDate && <> (last saved {timeAgo(row.catalog.modifiedDate)}{row.catalog.modifiedBy && <> by {row.catalog.modifiedBy}</>})</>}.{' '}
                <Link className="link" to={`/review${q}&compare=latest-vs-dev`}>See what changed</Link> or{' '}
                <Link className="link" to={`/build${q}`}>build a new version</Link>.
              </Alert>
            )}

            {row && <VersionsCard row={row} />}

            <Card title="History" icon="clock">
              {history.length === 0 ? <Empty>No deployments recorded for this process yet.</Empty> : (
                <ol className="relative ml-2 border-l-2 border-carbon-7">
                  {history.map((h) => (
                    <li key={`${h.timestamp}-${h.environment}-${h.package_id}`} className="relative mb-5 pl-6">
                      <span className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full ${h.environment === 'prod' ? 'bg-infrared' : 'bg-carbon-4'}`} />
                      <div className="text-sm">
                        <b>{h.version || '—'}</b> · {ACTION_LABEL[h.action] ?? h.action}{' '}
                        <span className="chip bg-carbon-8 text-carbon-2">{ENV_LABEL[h.environment] ?? h.environment}</span>
                      </div>
                      <div className="text-xs text-carbon-3" title={fmtDate(h.timestamp)}>
                        {timeAgo(h.timestamp)} · {h.requested_by || 'unknown'} · package <span className="mono">{short(h.package_id)}</span>
                        {h.run_url && <> · <a className="link" href={h.run_url} target="_blank" rel="noreferrer">details</a></>}
                      </div>
                      {h.comment && <div className="mt-1 whitespace-pre-line text-sm text-carbon-2">{h.comment}</div>}
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>

          <div className="space-y-6">
            <Card title="Latest review" icon="shield"
              actions={<Link className="btn-ghost" to={`/review${q}`}>Open <Icon name="arrow" className="h-4 w-4" /></Link>}>
              {!row?.dev ? <Empty icon="shield">Available once this process is in Dev.</Empty>
                : rv.loading ? <div className="py-6 text-center"><Spinner /></div>
                : rv.review && rv.review.status !== 'blocked' ? (
                  <div className="space-y-5">
                    <ChecklistScore checklist={rv.review.checklist} />
                    <div className="text-sm text-carbon-2">
                      <b>{rv.review.diff.changes?.length ?? 0}</b> differences between PD and Dev
                    </div>
                    <div className="text-xs text-carbon-3">Checked {timeAgo(rv.review.generated_at)}</div>
                  </div>
                ) : <Empty icon="shield">Not reviewed yet. <Link className="link" to={`/review${q}`}>Run a review</Link>.</Empty>}
            </Card>

            <Card title="Sub-processes" icon="layers">
              {row ? <SubProcessTree row={row} /> : <Empty>Not in the process list.</Empty>}
            </Card>

            <Card title="PD environment values" icon="shield">
              <p className="mb-3 text-sm text-carbon-2">See which connection and property values a promotion would set in PD.</p>
              <Link className="btn-outline" to={`/extensions${q}`}>Check PD values <Icon name="arrow" className="h-4 w-4" /></Link>
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
