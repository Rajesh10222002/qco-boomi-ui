import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { Icon } from '../components/Icon'
import { ProcessSelect } from '../components/ProcessSelect'
import { Alert, Card, Empty, EnvCard, PageHeader, RunTracker, Segmented, useDispatch } from '../components/ui'
import { useData } from '../lib/data'
import { ACTION_LABEL, ENV_LABEL, fmtDate, short, timeAgo } from '../lib/state'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function RollbackPage() {
  const [params] = useSearchParams()
  const { rows, ledger } = useData()
  const [env, setEnv] = useState<'dev' | 'prod'>('prod')
  const [process, setProcess] = useState(params.get('process') ?? '')
  const [pkg, setPkg] = useState('')
  const [other, setOther] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const rb = useDispatch()
  const hist = useDispatch()

  const row = rows.find((r) => r.name === process)
  const live = env === 'prod' ? row?.prod : row?.dev
  const earlier = useMemo(() => {
    const seen = new Set<string>()
    return (ledger ?? [])
      .filter((r) => r.process_name === process && r.environment === env && r.package_id !== live?.package_id)
      .filter((r) => !seen.has(r.package_id) && !!seen.add(r.package_id))
  }, [ledger, process, env, live])

  useEffect(() => { setPkg(''); setConfirm(false); setOther(false) }, [process, env])

  const target = earlier.find((r) => r.package_id === pkg)
  const ok = !!process && UUID.test(pkg.trim()) && confirm

  return (
    <>
      <PageHeader eyebrow="Recovery" title="Rollback"
        subtitle="Puts an earlier version of a process back into Dev or PD. The version is checked against Boomi's deployment history first, and the same approval applies." />

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Card>
            <div className="space-y-5">
              <div>
                <label className="label">Environment</label>
                <Segmented value={env} onChange={setEnv} options={[
                  { value: 'prod', label: 'PD', hint: 'Production' },
                  { value: 'dev', label: 'Dev', hint: 'Development' },
                ]} />
              </div>
              <ProcessSelect value={process} onChange={setProcess} />
            </div>
          </Card>

          {process && (
            <Card title={`Earlier versions in ${ENV_LABEL[env]}`} icon="clock"
              actions={<button type="button" className="btn-ghost" disabled={hist.busy}
                onClick={() => hist.submit(() => api.history({ environment: env, process_name: process }))}>
                <Icon name="search" className="h-4 w-4" /> Look up in Boomi
              </button>}>
              {hist.result && (
                <Alert kind="info">
                  Looking up the full history in Boomi. It opens as a table on the{' '}
                  <a className="link" href={hist.result.run_url || hist.result.actions_url} target="_blank" rel="noreferrer">details page</a>{' '}
                  in about a minute. Copy the package id you want into “Another version” below.
                </Alert>
              )}
              <Alert>{hist.error}</Alert>
              {earlier.length === 0 && !other && <Empty>No earlier versions recorded here.</Empty>}
              <div className="space-y-2">
                {earlier.map((r) => (
                  <label key={r.package_id}
                    className={`flex cursor-pointer items-start gap-3 rounded border-2 px-4 py-3 ${pkg === r.package_id ? 'border-infrared bg-infrared/5' : 'border-carbon-7 hover:border-carbon-5'}`}>
                    <input type="radio" name="pkg" className="mt-1 accent-infrared" checked={pkg === r.package_id}
                      onChange={() => { setPkg(r.package_id); setOther(false) }} />
                    <span>
                      <span className="block font-bold">{r.version || '—'} <span className="font-normal text-carbon-3">· {ACTION_LABEL[r.action] ?? r.action}</span></span>
                      <span className="block text-xs text-carbon-3" title={fmtDate(r.timestamp)}>
                        {timeAgo(r.timestamp)} · {r.requested_by} · package <span className="mono">{short(r.package_id)}</span>
                      </span>
                    </span>
                  </label>
                ))}
                <label className={`flex cursor-pointer items-start gap-3 rounded border-2 px-4 py-3 ${other ? 'border-infrared bg-infrared/5' : 'border-carbon-7'}`}>
                  <input type="radio" name="pkg" className="mt-1 accent-infrared" checked={other} onChange={() => { setOther(true); setPkg('') }} />
                  <span className="flex-1">
                    <span className="block font-bold">Another version</span>
                    {other && (
                      <input className="input mono mt-2" value={pkg} onChange={(e) => setPkg(e.target.value)} placeholder="Package id from the Boomi lookup" />
                    )}
                    {other && pkg && !UUID.test(pkg.trim()) && <span className="mt-1 block text-xs text-infrared">That isn't a package id.</span>}
                  </span>
                </label>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6 xl:col-span-2">
          {process && <EnvCard env={env} d={live} highlight />}
          <Card title="Confirm" icon="undo">
            {!pkg ? <p className="text-sm text-carbon-3">Choose the version to go back to.</p> : (
              <p className="mb-4 text-sm text-carbon-2">
                {ENV_LABEL[env]} goes from <b>{live?.version || 'its current version'}</b> back to{' '}
                <b>{target?.version || <span className="mono">{short(pkg)}</span>}</b>.
              </p>
            )}
            <label className="mb-4 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 accent-infrared" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} disabled={!pkg} />
              <span>I understand this replaces what is running in {ENV_LABEL[env]} now.</span>
            </label>
            <Alert>{rb.error}</Alert>
            <button className="btn w-full" disabled={!ok || rb.busy}
              onClick={() => rb.submit(() => api.rollback({ environment: env, process_name: process, package_id: pkg.trim(), allow_undeployed: false }))}>
              <Icon name="undo" className="h-4 w-4" /> {rb.busy ? 'Starting…' : 'Request rollback'}
            </button>
          </Card>
        </div>
      </div>

      {rb.result && <RunTracker result={rb.result} what={`Roll back ${process} in ${ENV_LABEL[env]}`} />}
    </>
  )
}
