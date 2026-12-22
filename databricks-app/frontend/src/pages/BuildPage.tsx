import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { Icon } from '../components/Icon'
import { ProcessSelect } from '../components/ProcessSelect'
import { Alert, Card, EnvCard, PageHeader, RunTracker, useDispatch } from '../components/ui'
import { useData } from '../lib/data'
import { nextVersion } from '../lib/state'
import type { LedgerRow } from '../types'

const VERSION = /^[A-Za-z0-9._-]{1,40}$/
const TEXT = /^[^`$\\\r]*$/

export default function BuildPage() {
  const [params] = useSearchParams()
  const { rows, ledger } = useData()
  const [process, setProcess] = useState(params.get('process') ?? '')
  const [version, setVersion] = useState('')
  const [comment, setComment] = useState('')
  const d = useDispatch()

  const row = rows.find((r) => r.name === process)
  // Include what's live in Dev, which may have been deployed by hand in Boomi (not in the ledger).
  const seen = [...(ledger ?? []), ...(row?.dev ? [row.dev as unknown as LedgerRow] : [])]
  const suggested = process ? nextVersion(seen, process) : ''
  useEffect(() => { setVersion(suggested) }, [suggested])

  const versionOk = VERSION.test(version.trim())
  const commentOk = TEXT.test(comment)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    d.submit(() => api.build({ process_name: process.trim(), version: version.trim(), comment: comment.trim() }))
  }

  return (
    <>
      <PageHeader eyebrow="Step 1" title="Build & deploy to Dev"
        subtitle="Packages the latest saved version of a process in Boomi, gives it a version label and deploys it to Dev." />

      <div className="grid gap-6 xl:grid-cols-5">
        <form onSubmit={submit} className="card space-y-5 xl:col-span-3">
          <ProcessSelect value={process} onChange={setProcess} />
          <div>
            <label className="label" htmlFor="ver">Version</label>
            <input id="ver" className="input" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="v1.0" />
            {version && !versionOk
              ? <p className="mt-1.5 text-xs text-infrared">Letters, numbers, dots, dashes and underscores only.</p>
              : <p className="hint">{row?.dev?.version ? <>Dev is on <b>{row.dev.version}</b>. Suggested next: <b>{suggested}</b>.</> : 'Suggested from previous versions of this process.'}</p>}
          </div>
          <div>
            <label className="label" htmlFor="cmt">Release notes <span className="font-normal text-carbon-3">(optional)</span></label>
            <textarea id="cmt" rows={4} maxLength={1000} className="input" value={comment} onChange={(e) => setComment(e.target.value)}
              placeholder={'What changed in this version, e.g.\n- Added error notification on the catch path\n- Upsert instead of insert for prospects'} />
            {!commentOk ? <p className="mt-1.5 text-xs text-infrared">Backticks, $ and backslashes aren't allowed.</p>
              : <p className="hint">Shown on the change record, in the history and on this version in Boomi. Carried over when it's promoted to PD.</p>}
          </div>
          <Alert>{d.error}</Alert>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn" disabled={d.busy || !process.trim() || !versionOk || !commentOk}>
              <Icon name="hammer" className="h-4 w-4" /> {d.busy ? 'Starting…' : 'Build & deploy to Dev'}
            </button>
            {process && (
              <Link className="btn-ghost" to={`/review?process=${encodeURIComponent(process)}&compare=latest-vs-dev`}>
                <Icon name="eye" className="h-4 w-4" /> Preview changes first
              </Link>
            )}
          </div>
        </form>

        <div className="space-y-4 xl:col-span-2">
          {row?.drift && (
            <Alert kind="info">
              Saved in Boomi since Dev's version was built, so this build includes new changes.{' '}
              <Link className="link" to={`/review?process=${encodeURIComponent(process)}&compare=latest-vs-dev`}>See them</Link>.
            </Alert>
          )}
          {process ? <EnvCard env="dev" d={row?.dev} /> : (
            <Card><p className="text-sm text-carbon-3">Choose a process to see what's in Dev now.</p></Card>
          )}
          <Card title="What happens" icon="info">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-carbon-2">
              <li>A change record is opened showing Dev's current version and the new one.</li>
              <li>If Dev needs approval, an approver signs off.</li>
              <li>The process is packaged as <b>{version || 'the new version'}</b> and deployed to Dev.</li>
              <li>The deployment is recorded in the history.</li>
            </ol>
          </Card>
        </div>
      </div>

      {d.result && <RunTracker result={d.result} what={`Build ${process} ${version}`} />}
    </>
  )
}
