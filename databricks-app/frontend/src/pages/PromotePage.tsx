import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { Icon } from '../components/Icon'
import { ProcessSelect } from '../components/ProcessSelect'
import { ChecklistScore } from '../components/ReviewView'
import { Alert, Card, Empty, EnvCard, PageHeader, RunTracker, Spinner, useDispatch } from '../components/ui'
import { useData } from '../lib/data'
import { useReview } from '../lib/review'
import { timeAgo } from '../lib/state'

export default function PromotePage() {
  const [params] = useSearchParams()
  const { rows } = useData()
  const [process, setProcess] = useState(params.get('process') ?? '')
  const d = useDispatch()
  const row = rows.find((r) => r.name === process)
  const rv = useReview(process, 'dev-vs-pd', row?.catalog?.componentId)
  const reviewBlocked = rv.review?.status === 'blocked'
  const same = !!row?.dev && row.dev.package_id === row.prod?.package_id
  const failed = rv.review?.checklist.counts?.failed ?? 0
  const q = `?process=${encodeURIComponent(process)}`

  return (
    <>
      <PageHeader eyebrow="Step 2" title="Promote to PD"
        subtitle="Takes the exact package running in Dev and deploys it to PD, after an approver signs off." />

      <Card className="mb-6">
        <ProcessSelect value={process} onChange={setProcess} label="Process to promote" />
      </Card>

      {process && (
        <>
          <div className="mb-6 grid items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
            <EnvCard env="dev" d={row?.dev} />
            <Icon name="arrow" className="mx-auto h-8 w-8 rotate-90 text-infrared md:rotate-0" />
            <EnvCard env="prod" d={row?.prod} highlight />
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card title="Before you promote" icon="shield"
              actions={<Link className="btn-ghost" to={`/review${q}`}>Full review <Icon name="arrow" className="h-4 w-4" /></Link>}>
              {!row?.dev ? (
                <Empty icon="shield">The checklist and comparison become available once this process is in Dev.</Empty>
              ) : rv.loading ? <div className="py-6 text-center"><Spinner /></div>
                : rv.review && reviewBlocked ? (
                  <Empty icon="shield">
                    {rv.review.message}{' '}
                    <button type="button" className="link" onClick={rv.start} disabled={!!rv.running}>
                      {rv.running ? 'Reviewing…' : 'Run it again'}
                    </button>
                  </Empty>
                )
                : rv.review ? (
                  <div className="space-y-4">
                    <ChecklistScore checklist={rv.review.checklist} />
                    <div className="text-sm text-carbon-2">
                      <b>{rv.review.diff.changes?.length ?? 0}</b> differences between PD and Dev · checked {timeAgo(rv.review.generated_at)}
                    </div>
                    {failed > 0 && <Alert kind="warn">{failed} checklist item{failed === 1 ? '' : 's'} failed. Check them before you ask for approval.</Alert>}
                  </div>
                ) : (
                  <Empty icon="shield">
                    No review yet.{' '}
                    <button type="button" className="link" onClick={rv.start} disabled={!!rv.running}>
                      {rv.running ? 'Reviewing…' : 'Run one now'}
                    </button>
                  </Empty>
                )}
            </Card>

            <Card title="Request promotion" icon="zap">
              {!row?.dev ? (
                <Alert kind="info">This process isn't in Dev yet. <Link className="link" to={`/build${q}`}>Build it to Dev</Link> first.</Alert>
              ) : same ? (
                <Alert kind="success">PD already runs the same package as Dev ({row.dev.version}). Nothing to promote.</Alert>
              ) : (
                <p className="mb-4 text-sm text-carbon-2">
                  PD moves from <b>{row.prod?.version || 'nothing'}</b> to <b>{row.dev.version}</b>. A change record is opened
                  and the approver gets a request to sign off before anything is deployed.
                </p>
              )}
              <Alert>{d.error}</Alert>
              <button className="btn" disabled={d.busy || !row?.dev || same}
                onClick={() => d.submit(() => api.promote({ process_name: process }))}>
                <Icon name="zap" className="h-4 w-4" /> {d.busy ? 'Starting…' : 'Request promotion to PD'}
              </button>
              <p className="mt-4 text-sm text-carbon-3">
                <Link className="link" to={`/extensions${q}`}>Check the PD environment values</Link> this promotion would set.
              </p>
            </Card>
          </div>
        </>
      )}

      {d.result && <RunTracker result={d.result} what={`Promote ${process} to PD`} />}
    </>
  )
}
