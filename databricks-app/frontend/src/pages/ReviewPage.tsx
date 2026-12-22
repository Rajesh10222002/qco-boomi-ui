import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ProcessSelect } from '../components/ProcessSelect'
import { ReviewBlocked, ReviewView } from '../components/ReviewView'
import { Alert, Card, Empty, PageHeader, Segmented, Spinner } from '../components/ui'
import { useData } from '../lib/data'
import { useReview } from '../lib/review'
import { packagesOf, timeAgo, versionName, type ProcessRow } from '../lib/state'
import type { Compare } from '../types'

const asCompare = (v: string | null): Compare => (v === 'latest-vs-dev' || v === 'custom' ? v : 'dev-vs-pd')

/** Default pair for "Pick two versions": PD's (or the previous) version -> Dev's (or the newest). */
function defaultPair(row?: ProcessRow) {
  const pkgs = packagesOf(row)
  const to = row?.dev?.package_id ?? pkgs[0]?.packageId ?? ''
  const from = (row?.prod && row.prod.package_id !== to ? row.prod.package_id : pkgs.find((p) => p.packageId !== to)?.packageId) ?? ''
  return { from, to }
}

export default function ReviewPage() {
  const [params, setParams] = useSearchParams()
  const { rows, loading: dataLoading } = useData()
  const [process, setProcess] = useState(params.get('process') ?? '')
  const [compare, setCompare] = useState<Compare>(asCompare(params.get('compare')))
  const [from, setFrom] = useState(params.get('from') ?? '')
  const [to, setTo] = useState(params.get('to') ?? '')
  const row = rows.find((r) => r.name.toLowerCase() === process.toLowerCase())
  const pkgs = packagesOf(row)
  const pairReady = compare !== 'custom' || !!from
  const rv = useReview(process, compare, row?.catalog?.componentId, compare === 'custom' ? { from, to } : undefined)
  // Dev vs PD needs something in Dev: say so up front instead of starting a run that can't compare anything.
  const notInDev = compare === 'dev-vs-pd' && !!process && !dataLoading && !row?.dev

  // Pick sensible versions when switching to "Pick two versions" without any chosen yet.
  useEffect(() => {
    if (compare === 'custom' && !from && pkgs.length) {
      const d = defaultPair(row)
      setFrom(d.from)
      setTo(d.to)
    }
  }, [compare, from, pkgs.length, row])

  const sync = (p: string, c: Compare, f: string, t: string) =>
    setParams(p ? { process: p, compare: c, ...(c === 'custom' && f ? { from: f } : {}), ...(c === 'custom' && t ? { to: t } : {}) } : {},
      { replace: true })
  const choose = (p: string, c: Compare) => {
    const reset = p !== process
    setProcess(p)
    setCompare(c)
    if (reset) { setFrom(''); setTo('') }
    sync(p, c, reset ? '' : from, reset ? '' : to)
  }
  const pick = (f: string, t: string) => { setFrom(f); setTo(t); sync(process, compare, f, t) }

  return (
    <>
      <PageHeader eyebrow="Quality" title="Review & compare"
        subtitle="Runs the development checklist on a process and shows exactly what changed between two versions, as a summary and as code side by side." />

      <Card className="mb-6">
        <div className="grid gap-5 lg:grid-cols-2">
          <ProcessSelect value={process} onChange={(p) => choose(p, compare)} />
          <div>
            <label className="label">Compare</label>
            <Segmented value={compare} onChange={(c) => choose(process, c)} options={[
              { value: 'dev-vs-pd', label: 'Dev vs PD', hint: 'What a promotion would change' },
              { value: 'latest-vs-dev', label: 'Latest saved vs Dev', hint: 'What a new build would change' },
              { value: 'custom', label: 'Pick two versions', hint: 'Any version against any other' },
            ]} />
          </div>
        </div>

        {process && compare === 'custom' && (
          <div className="mt-5 grid gap-5 border-t border-carbon-7 pt-5 lg:grid-cols-[1fr_auto_1fr] lg:items-end">
            <div>
              <label className="label" htmlFor="from">From</label>
              <select id="from" className="input" value={from} onChange={(e) => pick(e.target.value, to)}>
                <option value="">Choose a version…</option>
                {pkgs.map((p) => <option key={p.packageId} value={p.packageId}>{optionLabel(p, row)}</option>)}
              </select>
            </div>
            <button type="button" className="btn-ghost mb-1 justify-center" title="Swap" disabled={!to}
              onClick={() => pick(to, from)}>
              <Icon name="compare" className="h-4 w-4" /> Swap
            </button>
            <div>
              <label className="label" htmlFor="to">To</label>
              <select id="to" className="input" value={to} onChange={(e) => pick(from, e.target.value)}>
                <option value="">Latest saved version (not built yet)</option>
                {pkgs.map((p) => <option key={p.packageId} value={p.packageId}>{optionLabel(p, row)}</option>)}
              </select>
            </div>
            {pkgs.length === 0 && (
              <p className="text-sm text-carbon-3 lg:col-span-3">No versions listed yet. Refresh the process list to load them from Boomi.</p>
            )}
          </div>
        )}

        {process && !notInDev && pairReady && (
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-carbon-7 pt-5">
            <button className="btn" onClick={rv.start} disabled={!!rv.running || (compare === 'custom' && from === to)}>
              {rv.running ? <><Spinner /> Reviewing…</> : <><Icon name="refresh" className="h-4 w-4" /> {rv.review ? 'Run again' : 'Run review'}</>}
            </button>
            <span className="text-sm text-carbon-3">
              {compare === 'custom' && from === to ? 'Choose two different versions.'
                : rv.running ? 'This takes about a minute. Results appear here when it finishes.'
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
        : !pairReady ? <Card><Empty icon="compare">Choose the two versions to compare.</Empty></Card>
        : rv.loading ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
        : rv.review?.status === 'blocked'
          ? <ReviewBlocked process={process} reason={rv.review.blocked_reason} message={rv.review.message}
              onReviewLatest={() => choose(process, 'latest-vs-dev')} />
        : rv.review ? <ReviewView review={rv.review} />
        : !rv.running && <Card><Empty icon="shield">No review yet for this comparison. Click <b>Run review</b>.</Empty></Card>}
    </>
  )
}

function optionLabel(p: { packageId: string; packageVersion: string; createdDate: string }, row?: ProcessRow) {
  const where = [row?.dev?.package_id === p.packageId && 'in Dev', row?.prod?.package_id === p.packageId && 'in PD'].filter(Boolean)
  return `${versionName(p)}${where.length ? ` (${where.join(', ')})` : ''} · built ${timeAgo(p.createdDate)}`
}
