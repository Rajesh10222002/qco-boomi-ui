import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { ErrorBanner, PageHeader, RunTracker, useDispatch } from '../components/ui'
import ProcessInput from './ProcessInput'

export default function BuildPage() {
  const [process, setProcess] = useState('')
  const [version, setVersion] = useState('')
  const [componentId, setComponentId] = useState('')
  const [comment, setComment] = useState('')
  const d = useDispatch()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    d.submit(() =>
      api.build({
        process_name: process.trim(),
        version: version.trim(),
        component_id: componentId.trim() || undefined,
        comment: comment.trim(),
      }),
    )
  }

  return (
    <>
      <PageHeader
        title="Build & Deploy to Dev"
        subtitle="Packages the Boomi process under a version label, deploys it to Dev, records it in the ledger and runs its tests (ci.yml)."
      />
      <form onSubmit={submit} className="card max-w-2xl space-y-4">
        <ProcessInput value={process} onChange={setProcess} />
        <div>
          <label className="label" htmlFor="version">Version</label>
          <input id="version" className="input" placeholder="v1.1" required pattern="[A-Za-z0-9._\-]{1,40}"
            value={version} onChange={(e) => setVersion(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">Becomes the Boomi package version. Letters, digits, . _ - only.</p>
        </div>
        <div>
          <label className="label" htmlFor="cid">Component ID <span className="font-normal text-slate-500">(optional)</span></label>
          <input id="cid" className="input mono" placeholder="only if two processes share this name"
            value={componentId} onChange={(e) => setComponentId(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="comment">Comment <span className="font-normal text-slate-500">(optional)</span></label>
          <input id="comment" className="input" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        <ErrorBanner message={d.error} />
        <button className="btn" disabled={d.busy || !process.trim() || !version.trim()}>
          {d.busy ? 'Starting…' : 'Build & deploy to Dev'}
        </button>
      </form>
      {d.result && <RunTracker result={d.result} />}
    </>
  )
}
