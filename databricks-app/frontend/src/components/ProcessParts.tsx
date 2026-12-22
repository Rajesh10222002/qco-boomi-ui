// Pieces of the process page: every version (restore / compare) and the
// sub-processes a process calls, and its past reviews.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useData } from '../lib/data'
import { ENV_LABEL, fmtDate, packagesOf, short, timeAgo, versionName, type ProcessRow } from '../lib/state'
import type { LedgerRow, PackageInfo, ReviewSummary } from '../types'
import { Icon } from './Icon'
import { Card, ConfirmDialog, DriftChip, Empty, RunTracker, Spinner, useDispatch } from './ui'

type Env = 'dev' | 'prod'

/** Was this package ever deployed in env? Boomi's own deployment history (which
 *  includes deploys done by hand in Boomi), what's live now, or this pipeline's records. */
export function deployedBefore(ledger: LedgerRow[] | null, row: ProcessRow | undefined, env: Env, packageId: string) {
  if (row?.[env]?.package_id === packageId) return true
  if (row?.catalog?.deployed?.[env]?.includes(packageId)) return true
  return (ledger ?? []).some((r) => r.package_id === packageId && r.environment === env && r.status === 'success')
}

/** Release notes recorded for a package (from the build), else Boomi's package notes. */
export function notesFor(ledger: LedgerRow[] | null, p: PackageInfo) {
  const fromBuild = (ledger ?? []).find((r) => r.package_id === p.packageId && r.comment)?.comment
  if (fromBuild) return fromBuild
  return p.notes?.startsWith('CI package for') ? p.notes.replace(/^CI package for .*? \([^)]*\):?\s*/, '') : p.notes
}

export function compareHref(process: string, from: string, to = '') {
  const q = new URLSearchParams({ process, compare: 'custom', from, ...(to ? { to } : {}) })
  return `/review?${q.toString()}`
}

/** Every built version of a process, with one-click restore into Dev or PD. */
export function VersionsCard({ row }: { row: ProcessRow }) {
  const { ledger } = useData()
  const pkgs = packagesOf(row)
  const [ask, setAsk] = useState<{ env: Env; p: PackageInfo } | null>(null)
  const [done, setDone] = useState<{ env: Env; p: PackageInfo } | null>(null)
  const d = useDispatch()
  const [limit, setLimit] = useState(10)

  const confirm = async () => {
    if (!ask) return
    const { env, p } = ask
    await d.submit(() => api.rollback({
      environment: env, process_name: row.name, package_id: p.packageId,
      allow_undeployed: env === 'dev' && !deployedBefore(ledger, row, env, p.packageId),
    }))
    setDone(ask)
    setAsk(null)
  }

  const live = ask ? row[ask.env] : undefined
  const firstTime = ask ? !deployedBefore(ledger, row, ask.env, ask.p.packageId) : false

  return (
    <Card title="Versions" icon="package">
      {pkgs.length === 0 ? (
        <Empty icon="package">No versions listed yet. Refresh the process list to load them from Boomi.</Empty>
      ) : (
        <ul className="divide-y divide-carbon-7">
          {pkgs.slice(0, limit).map((p) => {
            const inDev = row.dev?.package_id === p.packageId
            const inPd = row.prod?.package_id === p.packageId
            const notes = notesFor(ledger, p)
            const against = row.dev && !inDev ? row.dev.package_id : ''
            // Only versions that have been live in PD can go back there; others are promoted from Dev.
            const wasInPd = deployedBefore(ledger, row, 'prod', p.packageId)
            return (
              <li key={p.packageId} className="flex flex-wrap items-start gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-carbon">{versionName(p)}</b>
                    {inDev && <span className="chip bg-carbon-8 text-carbon-1">In Dev</span>}
                    {inPd && <span className="chip bg-infrared/10 text-infrared-dark">In PD</span>}
                  </div>
                  <div className="text-xs text-carbon-3" title={fmtDate(p.createdDate)}>
                    Built {timeAgo(p.createdDate)}{p.createdBy && <> by {p.createdBy}</>} · saved version {p.componentVersion || '?'}
                  </div>
                  {notes && <div className="mt-1 whitespace-pre-line text-sm text-carbon-2">{notes}</div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link className="btn-ghost" to={compareHref(row.name, p.packageId, against)}>
                    <Icon name="compare" className="h-4 w-4" /> Compare
                  </Link>
                  <button type="button" className="btn-outline px-3 py-1.5 text-xs" disabled={inDev || d.busy}
                    onClick={() => setAsk({ env: 'dev', p })}>Restore in Dev</button>
                  {wasInPd && (
                    <button type="button" className="btn-outline px-3 py-1.5 text-xs" disabled={inPd || d.busy}
                      onClick={() => setAsk({ env: 'prod', p })}>Restore in PD</button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {pkgs.length > limit && (
        <button type="button" className="btn-ghost mt-2" onClick={() => setLimit(limit + 20)}>
          Show older versions ({pkgs.length - limit})
        </button>
      )}

      <ConfirmDialog open={!!ask} busy={d.busy} title={ask ? `Restore ${versionName(ask.p)} in ${ENV_LABEL[ask.env]}?` : ''}
        confirmLabel="Request restore" onConfirm={confirm} onCancel={() => setAsk(null)}>
        {ask && (
          <>
            <p>
              {ENV_LABEL[ask.env]} goes from <b>{live?.version || 'nothing'}</b> back to <b>{versionName(ask.p)}</b>{' '}
              (package <span className="mono">{short(ask.p.packageId)}</span>).
            </p>
            {firstTime && (
              <p className="rounded border border-bolt/40 bg-bolt/10 px-3 py-2 text-carbon">
                This version has never been deployed in {ENV_LABEL[ask.env]} before.
              </p>
            )}
            <p>A change record is opened and the same approval as a normal deployment applies.</p>
          </>
        )}
      </ConfirmDialog>
      {d.error && <p className="mt-3 text-sm text-infrared">{d.error}</p>}
      {d.result && done && <RunTracker result={d.result} what={`Restore ${row.name} ${versionName(done.p)} in ${ENV_LABEL[done.env]}`} />}
    </Card>
  )
}

/** The processes this one calls (any depth), and what's deployed of each. */
export function SubProcessTree({ row }: { row: ProcessRow }) {
  const { rows } = useData()
  const byId = new Map(rows.filter((r) => r.catalog).map((r) => [r.catalog!.componentId, r]))
  const top = row.catalog?.children
  if (top === undefined) {
    return <Empty icon="layers">Refresh the process list to load the sub-processes from Boomi.</Empty>
  }
  if (top.length === 0) return <Empty icon="layers">This process doesn't call any sub-processes.</Empty>

  const node = (cid: string, depth: number, path: Set<string>) => {
    const r = byId.get(cid)
    const loop = path.has(cid)
    const kids = r?.catalog?.children ?? []
    const next = new Set(path).add(cid)
    return (
      <li key={`${cid}-${depth}`} className="relative pl-6">
        <span className="absolute left-0 top-3 h-px w-4 bg-carbon-6" />
        <div className="flex flex-wrap items-center gap-2 py-1.5">
          {r ? <Link className="font-bold hover:text-infrared" to={`/processes/${encodeURIComponent(r.name)}`}>{r.name}</Link>
            : <span className="font-bold text-carbon-3">Process {short(cid)}</span>}
          <EnvBadge label="Dev" v={r?.dev?.version} />
          <EnvBadge label="PD" v={r?.prod?.version} />
          <DriftChip drift={r?.drift} />
          {loop && <span className="text-xs text-carbon-4">(calls back into a process above)</span>}
        </div>
        {!loop && depth < 8 && kids.length > 0 && (
          <ul className="ml-2 border-l border-carbon-6">{kids.map((k) => node(k, depth + 1, next))}</ul>
        )}
      </li>
    )
  }
  return (
    <ul className="ml-1 border-l border-carbon-6">{top.map((c) => node(c, 1, new Set([row.catalog!.componentId])))}</ul>
  )
}

function EnvBadge({ label, v }: { label: string; v?: string }) {
  return v
    ? <span className="chip bg-carbon-8 text-carbon-1">{label} {v}</span>
    : <span className="chip bg-white text-carbon-4 ring-1 ring-carbon-7">Not in {label}</span>
}

const COMPARE_LABEL: Record<string, string> = {
  'dev-vs-pd': 'Dev vs PD', 'latest-vs-dev': 'Latest saved vs Dev', custom: 'Two versions',
}
const BLOCKED_LABEL: Record<string, string> = {
  'not-in-dev': 'Not in Dev yet', 'not-found': 'Process not found', ambiguous: 'Name used by more than one process',
  'lookup-failed': "Boomi couldn't be reached", 'no-version': 'No version chosen',
}

/** Every past review of this process, kept in the backend repo (deployments/reviews.csv). */
export function ReviewHistory({ process }: { process: string }) {
  const [rows, setRows] = useState<ReviewSummary[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [limit, setLimit] = useState(5)
  useEffect(() => {
    setRows(null)
    api.reviewHistory(process).then(setRows, (e: Error) => setErr(e.message))
  }, [process])
  if (err) return <Empty icon="alert">{err}</Empty>
  if (!rows) return <div className="py-6 text-center"><Spinner /></div>
  if (rows.length === 0) return <Empty icon="shield">No reviews recorded yet.</Empty>
  return (
    <>
      <ul className="space-y-3">
        {rows.slice(0, limit).map((r) => {
          const total = Number(r.checklist_total || 0)
          const changes = ['changes_added', 'changes_changed', 'changes_removed']
            .reduce((n, k) => n + Number((r as unknown as Record<string, string>)[k] || 0), 0)
          const subs = Number(r.sub_processes_changed || 0)
          return (
            <li key={`${r.timestamp}-${r.run_url}`} className="rounded border border-carbon-7 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b>{COMPARE_LABEL[r.compare] ?? r.compare}</b>
                {r.status === 'blocked'
                  ? <span className="chip bg-carbon-8 text-carbon-2">{BLOCKED_LABEL[r.blocked_reason ?? ''] ?? 'Not run'}</span>
                  : total > 0 && (
                    <span className={`chip ${Number(r.checklist_failed) ? 'bg-infrared/10 text-infrared' : 'bg-emerald-50 text-emerald-700'}`}>
                      {r.checklist_passed}/{total} checks passed
                    </span>
                  )}
              </div>
              {r.status !== 'blocked' && (
                <div className="mt-1 text-xs text-carbon-2">
                  {r.from_label && r.to_label && <>{r.from_label} → {r.to_label} · </>}
                  {r.changes_added !== '' && r.changes_added !== undefined
                    ? <>{changes} difference{changes === 1 ? '' : 's'}</> : 'no comparison'}
                  {subs > 0 && <> · {subs} sub-process{subs === 1 ? '' : 'es'} changed</>}
                </div>
              )}
              <div className="mt-1 text-xs text-carbon-3" title={fmtDate(r.timestamp)}>
                {timeAgo(r.timestamp)}{r.requested_by && <> · {r.requested_by}</>}
                {r.run_url && <> · <a className="link" href={r.run_url} target="_blank" rel="noreferrer">details</a></>}
              </div>
            </li>
          )
        })}
      </ul>
      {rows.length > limit && (
        <button type="button" className="btn-ghost mt-2" onClick={() => setLimit(limit + 10)}>Show more ({rows.length - limit} left)</button>
      )}
    </>
  )
}
