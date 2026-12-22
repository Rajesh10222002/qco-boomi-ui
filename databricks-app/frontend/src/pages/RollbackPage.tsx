import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { Icon } from '../components/Icon'
import { compareHref, deployedBefore, notesFor } from '../components/ProcessParts'
import { ProcessSelect } from '../components/ProcessSelect'
import { Alert, Card, Empty, EnvCard, PageHeader, RunTracker, Segmented, useDispatch } from '../components/ui'
import { useData } from '../lib/data'
import { ENV_LABEL, fmtDate, packagesOf, short, timeAgo, versionName } from '../lib/state'

export default function RollbackPage() {
  const [params] = useSearchParams()
  const { rows, ledger } = useData()
  const [env, setEnv] = useState<'dev' | 'prod'>(params.get('env') === 'dev' ? 'dev' : 'prod')
  const [process, setProcess] = useState(params.get('process') ?? '')
  const [pkg, setPkg] = useState(params.get('package') ?? '')
  const [confirm, setConfirm] = useState(false)
  const [limit, setLimit] = useState(15)
  const rb = useDispatch()

  const row = rows.find((r) => r.name === process)
  const live = env === 'prod' ? row?.prod : row?.dev
  const all = packagesOf(row)
  // PD: only versions that have been live there. Anything else reaches PD by
  // building to Dev and promoting, with its review and approval, never by "restore".
  const versions = env === 'prod' ? all.filter((p) => deployedBefore(ledger, row, 'prod', p.packageId)) : all
  const hiddenInPd = all.length - versions.length
  const target = versions.find((p) => p.packageId === pkg)
  const firstTime = env === 'dev' && !!target && !deployedBefore(ledger, row, env, target.packageId)

  const choose = (p: string) => { setProcess(p); setPkg('') }
  const chooseEnv = (e: 'dev' | 'prod') => { setEnv(e); setPkg('') }
  useEffect(() => { setConfirm(false) }, [process, env, pkg])

  const ok = !!process && !!target && target.packageId !== live?.package_id && confirm

  return (
    <>
      <PageHeader eyebrow="Recovery" title="Restore a version"
        subtitle="Puts an earlier version of a process back into Dev or PD. PD offers only versions that have been live in PD before. The same approval as a normal deployment applies." />

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Card>
            <div className="space-y-5">
              <div>
                <label className="label">Environment</label>
                <Segmented value={env} onChange={chooseEnv} options={[
                  { value: 'prod', label: 'PD', hint: 'Production' },
                  { value: 'dev', label: 'Dev', hint: 'Development' },
                ]} />
              </div>
              <ProcessSelect value={process} onChange={choose} />
            </div>
          </Card>

          {process && (
            <Card title={env === 'prod' ? 'Versions that have been in PD' : 'All versions'} icon="clock">
              {env === 'prod' && hiddenInPd > 0 && (
                <p className="mb-4 text-sm text-carbon-3">
                  {hiddenInPd} other version{hiddenInPd === 1 ? ' has' : 's have'} never been in PD, so {hiddenInPd === 1 ? "it isn't" : "they aren't"} listed.
                  To get a new version into PD, <Link className="link" to={`/promote?process=${encodeURIComponent(process)}`}>promote it from Dev</Link>.
                </p>
              )}
              {versions.length === 0 ? (
                <Empty icon="package">
                  {all.length === 0 ? 'No versions listed yet. Refresh the process list to load them from Boomi.'
                    : env === 'prod' ? 'Nothing has been deployed in PD for this process yet, so there is nothing to restore.'
                    : 'No versions to restore.'}
                </Empty>
              ) : (
                <div className="space-y-2">
                  {versions.slice(0, limit).map((p) => {
                    const isLive = p.packageId === live?.package_id
                    const before = deployedBefore(ledger, row, env, p.packageId)
                    const notes = notesFor(ledger, p)
                    return (
                      <label key={p.packageId}
                        className={`flex items-start gap-3 rounded border-2 px-4 py-3 ${isLive ? 'cursor-default border-carbon-7 bg-carbon-8'
                          : pkg === p.packageId ? 'cursor-pointer border-infrared bg-infrared/5' : 'cursor-pointer border-carbon-7 hover:border-carbon-5'}`}>
                        <input type="radio" name="pkg" className="mt-1 accent-infrared" disabled={isLive}
                          checked={pkg === p.packageId} onChange={() => setPkg(p.packageId)} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <b>{versionName(p)}</b>
                            {isLive && <span className="chip bg-emerald-50 text-emerald-800">Live in {ENV_LABEL[env]} now</span>}
                            {!isLive && before && <span className="chip bg-carbon-8 text-carbon-2">Was in {ENV_LABEL[env]} before</span>}
                            {!isLive && !before && <span className="chip bg-white text-carbon-4 ring-1 ring-carbon-7">Never in {ENV_LABEL[env]}</span>}
                          </span>
                          <span className="block text-xs text-carbon-3" title={fmtDate(p.createdDate)}>
                            Built {timeAgo(p.createdDate)}{p.createdBy && <> by {p.createdBy}</>} · saved version {p.componentVersion || '?'} · package <span className="mono">{short(p.packageId)}</span>
                          </span>
                          {notes && <span className="mt-1 block whitespace-pre-line text-sm text-carbon-2">{notes}</span>}
                        </span>
                        {!isLive && live && (
                          <Link className="btn-ghost shrink-0" to={compareHref(process, live.package_id, p.packageId)}>
                            <Icon name="compare" className="h-4 w-4" /> Compare
                          </Link>
                        )}
                      </label>
                    )
                  })}
                  {versions.length > limit && (
                    <button type="button" className="btn-ghost" onClick={() => setLimit(limit + 25)}>
                      Show older versions ({versions.length - limit})
                    </button>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-6 xl:col-span-2">
          {process && <EnvCard env={env} d={live} highlight />}
          <Card title="Confirm" icon="undo">
            {!target ? <p className="text-sm text-carbon-3">Choose the version to put back.</p> : (
              <>
                <p className="mb-4 text-sm text-carbon-2">
                  {ENV_LABEL[env]} goes from <b>{live?.version || 'nothing'}</b> to <b>{versionName(target)}</b>.
                </p>
                {firstTime && <Alert kind="warn">This version has never been deployed in {ENV_LABEL[env]} before.</Alert>}
              </>
            )}
            <label className="mb-4 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 accent-infrared" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} disabled={!target} />
              <span>I understand this replaces what is running in {ENV_LABEL[env]} now.</span>
            </label>
            <Alert>{rb.error}</Alert>
            <button className="btn w-full" disabled={!ok || rb.busy}
              onClick={() => rb.submit(() => api.rollback({
                environment: env, process_name: process, package_id: target!.packageId, allow_undeployed: env === 'dev' && firstTime,
              }))}>
              <Icon name="undo" className="h-4 w-4" /> {rb.busy ? 'Starting…' : 'Request restore'}
            </button>
          </Card>
        </div>
      </div>

      {rb.result && <RunTracker result={rb.result} what={`Restore ${process} in ${ENV_LABEL[env]}`} />}
    </>
  )
}
