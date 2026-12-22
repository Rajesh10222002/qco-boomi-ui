import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ProcessSelect } from '../components/ProcessSelect'
import { ReviewBlocked, ReviewView } from '../components/ReviewView'
import { Alert, Card, Empty, PageHeader, Segmented, Spinner } from '../components/ui'
import { useData } from '../lib/data'
import { useReview } from '../lib/review'
import { timeAgo } from '../lib/state'
import type { Compare } from '../types'

export default function ReviewPage() {
  const [params, setParams] = useSearchParams()
  const { rows, loading: dataLoading } = useData()
  const [process, setProcess] = useState(params.get('process') ?? '')
  const [compare, setCompare] = useState<Compare>(params.get('compare') === 'latest-vs-dev' ? 'latest-vs-dev' : 'dev-vs-pd')
  const row = rows.find((r) => r.name.toLowerCase() === process.toLowerCase())
  const rv = useReview(process, compare, row?.catalog?.componentId)
  // Dev vs PD needs something in Dev: say so up front instead of starting a run that can't compare anything.
  const notInDev = compare === 'dev-vs-pd' && !!process && !dataLoading && !row?.dev

  const choose = (p: string, c: Compare) => {
    setProcess(p)
    setCompare(c)
    setParams(p ? { process: p, compare: c } : {}, { replace: true })
  }

  return (
    <>
      <PageHeader eyebrow="Quality" title="Review & compare"
        subtitle="Runs the development checklist on a process and shows exactly what changed between two versions." />

      <Card className="mb-6">
        <div className="grid gap-5 lg:grid-cols-2">
          <ProcessSelect value={process} onChange={(p) => choose(p, compare)} />
          <div>
            <label className="label">Compare</label>
            <Segmented value={compare} onChange={(c) => choose(process, c)} options={[
              { value: 'dev-vs-pd', label: 'Dev vs PD', hint: 'What a promotion would change' },
              { value: 'latest-vs-dev', label: 'Latest saved vs Dev', hint: 'What a new build would change' },
            ]} />
          </div>
        </div>
        {process && !notInDev && (
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-carbon-7 pt-5">
            <button className="btn" onClick={rv.start} disabled={!!rv.running}>
              {rv.running ? <><Spinner /> Reviewing…</> : <><Icon name="refresh" className="h-4 w-4" /> {rv.review ? 'Run again' : 'Run review'}</>}
            </button>
            <span className="text-sm text-carbon-3">
              {rv.running ? 'This takes about a minute. Results appear here when it finishes.'
                : rv.review ? `Showing the review from ${timeAgo(rv.review.generated_at)}.` : ''}
            </span>
            {(rv.running?.html_url || rv.state?.run?.html_url) && (
              <a className="btn-ghost ml-auto" href={rv.running?.html_url || rv.state?.run?.html_url} target="_blank" rel="noreferrer">
                Details <Icon name="external" className="h-4 w-4" />
              </a>
            )}
          </div>
        )}
      </Card>

      <Alert>{rv.error}</Alert>
      {!process ? <Card><Empty icon="compare">Choose a process to review.</Empty></Card>
        : notInDev ? <ReviewBlocked process={process} reason="not-in-dev" onReviewLatest={() => choose(process, 'latest-vs-dev')} />
        : rv.loading ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
        : rv.review?.status === 'blocked'
          ? <ReviewBlocked process={process} reason={rv.review.blocked_reason} message={rv.review.message}
              onReviewLatest={() => choose(process, 'latest-vs-dev')} />
        : rv.review ? <ReviewView review={rv.review} />
        : !rv.running && <Card><Empty icon="shield">No review yet for this comparison. Click <b>Run review</b>.</Empty></Card>}
    </>
  )
}
