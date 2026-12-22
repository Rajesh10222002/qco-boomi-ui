import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Checklist, ChecklistItem, ChecklistStatus, Diff, DiffChange, Review, SubProcessDiff, SubProcessDiffs } from '../types'
import { fmtDate } from '../lib/state'
import { CodeDiff } from './CodeDiff'
import { Icon } from './Icon'
import { Card, Empty } from './ui'

const STATUS_STYLE: Record<ChecklistStatus, { icon: 'check' | 'x' | 'eye'; color: string; label: string }> = {
  PASS: { icon: 'check', color: 'text-emerald-700', label: 'Passed' },
  FAIL: { icon: 'x', color: 'text-infrared', label: 'Failed' },
  REVIEW: { icon: 'eye', color: 'text-bolt-dark', label: 'Needs a look' },
}

/** Score + counts in one line, for summaries on other pages. */
export function ChecklistScore({ checklist }: { checklist: Checklist }) {
  const c = checklist.counts
  if (!c || !c.total) return <span className="text-sm text-carbon-3">No checklist result</span>
  const pct = Math.round((c.passed / c.total) * 100)
  return (
    <div>
      <div className="flex items-baseline gap-3">
        <span className="font-heading text-5xl leading-none text-carbon">{pct}%</span>
        <span className="text-sm text-carbon-2">{c.passed} of {c.total} checks passed</span>
      </div>
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-carbon-7">
        <div className="bg-emerald-600" style={{ width: `${(c.passed / c.total) * 100}%` }} />
        <div className="bg-bolt" style={{ width: `${(c.review / c.total) * 100}%` }} />
        <div className="bg-infrared" style={{ width: `${(c.failed / c.total) * 100}%` }} />
      </div>
      <div className="mt-2 flex gap-4 text-xs font-bold">
        <span className="text-emerald-700">{c.passed} passed</span>
        <span className="text-bolt-dark">{c.review} to look at</span>
        <span className="text-infrared">{c.failed} failed</span>
      </div>
    </div>
  )
}

export function ChecklistPanel({ checklist }: { checklist: Checklist }) {
  const [show, setShow] = useState<'all' | ChecklistStatus>('all')
  const [open, setOpen] = useState<string | null>(null)
  const groups = useMemo(() => {
    const g = new Map<string, Map<string, ChecklistItem[]>>()
    for (const r of checklist.results ?? []) {
      if (show !== 'all' && r.status !== show) continue
      const s = g.get(r.subject) ?? new Map<string, ChecklistItem[]>()
      s.set(r.section, [...(s.get(r.section) ?? []), r])
      g.set(r.subject, s)
    }
    return g
  }, [checklist, show])

  if (checklist.error) return <Card title="Checklist" icon="shield"><Empty icon="alert">{checklist.error}</Empty></Card>

  const c = checklist.counts
  return (
    <Card title="Checklist" icon="shield">
      <ChecklistScore checklist={checklist} />
      <div className="mt-5 flex flex-wrap gap-2">
        {([['all', `All (${c?.total ?? 0})`], ['FAIL', `Failed (${c?.failed ?? 0})`], ['REVIEW', `To look at (${c?.review ?? 0})`], ['PASS', `Passed (${c?.passed ?? 0})`]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setShow(k)}
            className={`rounded-full border px-3 py-1 text-xs font-bold ${show === k ? 'border-carbon bg-carbon text-white' : 'border-carbon-6 text-carbon-2 hover:border-carbon'}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="mt-5 space-y-6">
        {groups.size === 0 && <Empty icon="check">Nothing in this filter.</Empty>}
        {[...groups].map(([subject, sections]) => (
          <div key={subject}>
            {groups.size > 1 && <div className="mb-2 text-sm font-bold text-carbon">{subject}</div>}
            {[...sections].map(([section, items]) => (
              <div key={section} className="mb-4">
                <div className="mb-1 text-xs font-bold uppercase tracking-brand text-carbon-3">{section}</div>
                <ul className="divide-y divide-carbon-7 rounded border border-carbon-7">
                  {items.map((r) => {
                    const s = STATUS_STYLE[r.status]
                    const key = `${subject}/${r.item}`
                    const how = checklist.how?.[r.item]
                    return (
                      <li key={key} className="px-4 py-3">
                        <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => setOpen(open === key ? null : key)}>
                          <Icon name={s.icon} className={`mt-0.5 h-5 w-5 shrink-0 ${s.color}`} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-bold text-carbon">{r.item}</span>
                            <span className="block text-sm text-carbon-2">{r.evidence}</span>
                          </span>
                          <span className={`shrink-0 text-xs font-bold ${s.color}`}>{s.label}</span>
                        </button>
                        {open === key && how && (
                          <div className="ml-8 mt-2 rounded bg-carbon-8 px-3 py-2 text-xs text-carbon-2">
                            <b>How this is checked:</b> {how.how}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Card>
  )
}

const KIND = {
  added: { icon: 'plus', bar: 'border-l-emerald-600', text: 'text-emerald-700', label: 'Added' },
  removed: { icon: 'minus', bar: 'border-l-infrared', text: 'text-infrared', label: 'Removed' },
  changed: { icon: 'pencil', bar: 'border-l-bolt', text: 'text-bolt-dark', label: 'Changed' },
} as const

/** "process -> shapes -> shape 'shape7'" reads better as "shape 'shape7'" with the path beneath. */
function where(path: string) {
  const parts = path.split(' -> ').filter((p) => !/^(object|process|shapes)(\[\d+\])?$/.test(p))
  return { head: parts[parts.length - 1] || path, trail: parts.slice(0, -1).join(' › ') }
}

/** Added / changed / removed counters (they filter) and the change list. */
function ChangeList({ changes, raw }: { changes: DiffChange[]; raw?: boolean }) {
  const [show, setShow] = useState<'all' | DiffChange['kind']>('all')
  const [limit, setLimit] = useState(25)
  const counts = { added: 0, removed: 0, changed: 0 }
  for (const ch of changes) counts[ch.kind]++
  const list = changes.filter((c) => show === 'all' || c.kind === show)
  return (
    <>
      <div className="mb-4 grid grid-cols-3 gap-3">
        {(['added', 'changed', 'removed'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setShow(show === k ? 'all' : k)}
            className={`rounded border-2 px-4 py-3 text-left ${show === k ? 'border-carbon' : 'border-carbon-7'}`}>
            <div className={`font-heading text-3xl leading-none ${KIND[k].text}`}>{counts[k]}</div>
            <div className="text-xs font-bold uppercase tracking-brand text-carbon-3">{KIND[k].label}</div>
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {list.slice(0, limit).map((c, i) => {
          const k = KIND[c.kind]
          const w = where(c.path)
          return (
            <li key={i} className={`rounded border border-carbon-7 border-l-4 ${k.bar} bg-white px-4 py-3`}>
              {raw ? (
                <pre className="mono whitespace-pre-wrap break-all">{c.text}</pre>
              ) : (
                <div className="flex items-start gap-3">
                  <Icon name={k.icon} className={`mt-0.5 h-4 w-4 shrink-0 ${k.text}`} />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-carbon">{w.head}</div>
                    {w.trail && <div className="text-xs text-carbon-4">{w.trail}</div>}
                    <div className="mt-1 break-words text-sm text-carbon-2">{c.detail}</div>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {list.length > limit && (
        <button type="button" className="btn-ghost mt-3" onClick={() => setLimit(limit + 50)}>
          Show more ({list.length - limit} left)
        </button>
      )}
    </>
  )
}

export function DiffPanel({ diff, fromName, toName }: { diff: Diff; fromName: string; toName: string }) {
  const changes = diff.changes ?? []
  const subsChanged = diff.sub_processes?.available ? diff.sub_processes.changed ?? 0 : 0

  return (
    <Card title="What changed" icon="compare">
      <div className="mb-5 flex flex-wrap items-center gap-3 text-sm">
        <span className="rounded bg-carbon-8 px-3 py-1.5"><b>{fromName}</b> <span className="text-carbon-3">{diff.from_label}</span></span>
        <Icon name="arrow" className="h-4 w-4 text-carbon-4" />
        <span className="rounded bg-carbon-8 px-3 py-1.5"><b>{toName}</b> <span className="text-carbon-3">{diff.to_label}</span></span>
      </div>

      {diff.error || diff.available === false ? (
        <Empty icon="info">{diff.error || diff.reason || 'A comparison is not available for this process.'}</Empty>
      ) : changes.length === 0 ? (
        <Empty icon="check">
          No differences in this process itself.
          {subsChanged > 0 && <> But <b>{subsChanged} sub-process{subsChanged === 1 ? '' : 'es'}</b> changed: see <b>Sub-process changes</b> below.</>}
        </Empty>
      ) : (
        <ChangeList changes={changes} raw={diff.mode === 'raw'} />
      )}
      {changes.length > 0 && subsChanged > 0 && (
        <p className="mt-4 text-sm text-carbon-2">
          Plus <b>{subsChanged} sub-process{subsChanged === 1 ? '' : 'es'}</b> changed: see <b>Sub-process changes</b> below.
        </p>
      )}
    </Card>
  )
}

const SUB_STATUS: Record<SubProcessDiff['status'], { label: string; cls: string }> = {
  changed: { label: 'Changed', cls: 'bg-bolt/15 text-bolt-dark' },
  added: { label: 'Newly called', cls: 'bg-emerald-50 text-emerald-700' },
  removed: { label: 'No longer called', cls: 'bg-infrared/10 text-infrared' },
  unchanged: { label: 'Same', cls: 'bg-carbon-8 text-carbon-3' },
  unknown: { label: "Couldn't compare", cls: 'bg-carbon-8 text-carbon-2' },
}

const ver = (v: string | null) => (v ? `saved version ${v}` : '—')

/** Every process the compared versions call (any depth), each compared at the version that side used. */
export function SubProcessPanel({ subs, fromName, toName }: { subs: SubProcessDiffs; fromName: string; toName: string }) {
  const items = subs.items ?? []
  const [onlyChanged, setOnlyChanged] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  if (!subs.available || items.length === 0) return null
  const changed = subs.changed ?? 0
  const shown = items.filter((i) => !onlyChanged || i.status !== 'unchanged')
  return (
    <Card title="Sub-process changes" icon="layers">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-carbon-2">
          This process calls <b>{items.length}</b> sub-process{items.length === 1 ? '' : 'es'}
          {subs.truncated && ' (only the first ones are shown)'}.{' '}
          {changed ? <><b>{changed}</b> differ between {fromName} and {toName}.</> : <>None differ between {fromName} and {toName}.</>}
        </p>
        <label className="flex items-center gap-2 text-sm text-carbon-2">
          <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
          Hide the ones that are the same
        </label>
      </div>
      {shown.length === 0 ? <Empty icon="check">All sub-processes are the same in both versions.</Empty> : (
        <ul className="divide-y divide-carbon-7 rounded border border-carbon-7">
          {shown.map((i) => {
            const st = SUB_STATUS[i.status]
            const isOpen = open === i.component_id
            const canOpen = i.status === 'changed'
            return (
              <li key={i.component_id}>
                <button type="button" disabled={!canOpen} onClick={() => setOpen(isOpen ? null : i.component_id)}
                  className={`flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left ${canOpen ? 'hover:bg-carbon-8' : 'cursor-default'}`}
                  style={{ paddingLeft: `${1 + (i.depth - 1) * 1.5}rem` }}>
                  {canOpen && <Icon name="arrow" className={`h-4 w-4 text-carbon-4 transition ${isOpen ? 'rotate-90' : ''}`} />}
                  <span className="font-bold text-carbon">{i.name || i.component_id}</span>
                  {i.depth > 1 && i.parent && <span className="text-xs text-carbon-4">called by {i.parent}</span>}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${st.cls}`}>{st.label}</span>
                  <span className="ml-auto text-xs text-carbon-3">
                    {fromName}: {ver(i.from_version)} → {toName}: {ver(i.to_version)}
                    {i.status === 'changed' && <> · {i.changes.length} change{i.changes.length === 1 ? '' : 's'}</>}
                  </span>
                </button>
                {i.reason && <div className="px-4 pb-3 text-xs text-carbon-3" style={{ paddingLeft: `${1 + (i.depth - 1) * 1.5}rem` }}>{i.reason}</div>}
                {isOpen && (
                  <div className="space-y-4 border-t border-carbon-7 bg-carbon-8/40 p-4">
                    <ChangeList changes={i.changes} />
                    {i.side_by_side && (
                      <CodeDiff sbs={i.side_by_side}
                        fromName={`${fromName} · ${ver(i.from_version)}`} toName={`${toName} · ${ver(i.to_version)}`} />
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/** "Nothing to review yet" panel: shown before a review is started (process
 *  not in Dev) and when a finished review comes back blocked. */
export function ReviewBlocked({ process, reason, message, onReviewLatest }: {
  process: string
  reason?: Review['blocked_reason']
  message?: string
  /** On the Review page: switch the comparison in place rather than navigating. */
  onReviewLatest?: () => void
}) {
  const notInDev = reason === 'not-in-dev'
  const q = `?process=${encodeURIComponent(process)}`
  return (
    <Card>
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-bolt/15 text-bolt-dark">
          <Icon name={notInDev ? 'package' : 'info'} className="h-7 w-7" />
        </div>
        <div>
          <h3 className="font-heading text-2xl uppercase tracking-brand text-carbon">
            {notInDev ? 'Deploy to Dev first' : 'Nothing to review'}
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-sm text-carbon-2">
            {message || (notInDev
              ? `${process} isn't deployed in Dev yet, so there is nothing to compare with PD.`
              : 'This process could not be reviewed.')}
          </p>
        </div>
        {notInDev ? (
          <div className="flex flex-wrap justify-center gap-3">
            <Link className="btn" to={`/build${q}`}><Icon name="hammer" className="h-4 w-4" /> Build &amp; deploy to Dev</Link>
            {onReviewLatest
              ? <button type="button" className="btn-outline" onClick={onReviewLatest}>Review the latest saved version instead</button>
              : <Link className="btn-outline" to={`/review${q}&compare=latest-vs-dev`}>Review the latest saved version instead</Link>}
          </div>
        ) : null}
        {notInDev && (
          <p className="text-xs text-carbon-3">Deployed it in Boomi just now? Use <b>Refresh list</b> on the process picker.</p>
        )}
      </div>
    </Card>
  )
}

export function ReviewView({ review }: { review: Review }) {
  if (review.status === 'blocked') {
    return <ReviewBlocked process={review.process_name} reason={review.blocked_reason} message={review.message} />
  }
  const names = review.compare === 'dev-vs-pd' ? { from: 'PD', to: 'Dev' }
    : review.compare === 'custom' ? { from: 'From', to: 'To' }
    : { from: 'Dev', to: 'Latest saved' }
  const sbs = review.diff.side_by_side
  const label = (side: 'from' | 'to') => {
    const l = side === 'from' ? review.diff.from_label : review.diff.to_label
    return `${names[side]}${l ? ` · ${l}` : ''}`
  }
  return (
    <div className="space-y-6">
      <div className="text-sm text-carbon-3">
        Checked {fmtDate(review.generated_at)}{review.requested_by && <> · requested by {review.requested_by}</>}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChecklistPanel checklist={review.checklist} />
        <DiffPanel diff={review.diff} fromName={names.from} toName={names.to} />
      </div>
      {sbs && !review.diff.error && review.diff.available !== false && (
        <Card title="Code side by side" icon="compare">
          <CodeDiff sbs={sbs} fromName={label('from')} toName={label('to')} />
        </Card>
      )}
      {review.diff.sub_processes && !review.diff.error && review.diff.available !== false && (
        <SubProcessPanel subs={review.diff.sub_processes} fromName={names.from} toName={names.to} />
      )}
    </div>
  )
}
