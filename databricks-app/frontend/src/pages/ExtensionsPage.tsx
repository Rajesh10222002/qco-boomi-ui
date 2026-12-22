import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ProcessSelect } from '../components/ProcessSelect'
import { Alert, Card, Empty, PageHeader, Spinner, Stat } from '../components/ui'
import { useData } from '../lib/data'
import { useExtensionPlan } from '../lib/extensions'
import { timeAgo } from '../lib/state'
import type { ExtensionItem, ExtensionPlan } from '../types'

export default function ExtensionsPage() {
  const [params, setParams] = useSearchParams()
  const { rows } = useData()
  const [process, setProcess] = useState(params.get('process') ?? '')
  const row = rows.find((r) => r.name.toLowerCase() === process.toLowerCase())
  const ex = useExtensionPlan(process, row?.catalog?.componentId)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!ex.running) return
    const t = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(t)
  }, [ex.running])
  const slow = !!ex.running && ex.running.status === 'queued' && ex.startedAt > 0 && now - ex.startedAt > 90_000

  const choose = (p: string) => { setProcess(p); setParams(p ? { process: p } : {}, { replace: true }) }
  const finishedAt = ex.state?.run?.updated_at

  return (
    <>
      <PageHeader eyebrow="Before you promote" title="PD environment values"
        subtitle="Shows which connection and property values a promotion would set in PD, and whether any secret is missing. Values themselves are never shown." />

      <Card className="mb-6">
        <ProcessSelect value={process} onChange={choose} />
        {process && (
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-carbon-7 pt-5">
            <button className="btn" onClick={ex.start} disabled={!!ex.running}>
              {ex.running ? <><Spinner /> Checking…</> : <><Icon name="refresh" className="h-4 w-4" /> {ex.plan ? 'Check again' : 'Check PD values'}</>}
            </button>
            <span className="text-sm text-carbon-3">
              {slow ? 'Still waiting for the machine that reads the value store to pick this up.'
                : ex.running ? 'This takes about a minute.'
                : ex.plan && finishedAt ? `Checked ${timeAgo(finishedAt)}.` : ''}
            </span>
            {(ex.running?.html_url || ex.state?.run?.html_url) && (
              <a className="btn-ghost ml-auto" href={ex.running?.html_url || ex.state?.run?.html_url} target="_blank" rel="noreferrer">
                Details <Icon name="external" className="h-4 w-4" />
              </a>
            )}
          </div>
        )}
      </Card>

      <Alert>{ex.error}</Alert>
      {!process ? <Card><Empty icon="shield">Choose a process.</Empty></Card>
        : ex.loading ? <div className="py-10 text-center"><Spinner className="h-6 w-6" /></div>
        : ex.plan ? <PlanView plan={ex.plan} />
        : !ex.running && <Card><Empty icon="shield">Not checked yet. Click <b>Check PD values</b>.</Empty></Card>}
    </>
  )
}

function PlanView({ plan }: { plan: ExtensionPlan }) {
  if (!plan.enabled) {
    return <Card><Empty icon="info">{plan.message || 'Environment values are not managed by the pipeline.'}</Empty></Card>
  }
  if (plan.error) return <Alert>{plan.message || 'The check could not be completed.'}</Alert>
  const sections = (plan.sections ?? []).filter((s) => s.items.length > 0)
  return (
    <div className="space-y-6">
      {plan.stopped ? (
        <Alert>A secret PD needs is missing from the value store, so a promotion would stop before deploying. Add it, then check again.</Alert>
      ) : (plan.missing_secrets ?? 0) > 0 ? (
        <Alert kind="warn">Some secrets are missing; those keep the values already set in PD.</Alert>
      ) : (
        <Alert kind="success">Everything a promotion needs is in the value store.</Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Values to set" value={plan.to_set ?? 0} icon="check" />
        <Stat label="Missing secrets" value={plan.missing_secrets ?? 0} icon="alert" tone={(plan.missing_secrets ?? 0) > 0 ? 'infrared' : 'carbon'} />
        <Stat label="Stored entries used" value={`${plan.store_rows_for_process ?? 0}`} icon="layers" hint={`of ${plan.store_rows ?? 0} in the store`} />
      </div>
      {sections.length === 0 ? (
        <Card><Empty icon="info">This process uses no environment values the store has entries for.</Empty></Card>
      ) : sections.map((s) => (
        <Card key={s.type} title={s.title} icon="shield">
          <table className="w-full">
            <thead>
              <tr className="border-b border-carbon-7">
                <th className="th">Item</th><th className="th">Will be set</th><th className="th">Missing secret</th><th className="th">Not found</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-7">
              {s.items.map((i) => <ItemRow key={i.name} item={i} />)}
            </tbody>
          </table>
        </Card>
      ))}
    </div>
  )
}

function Chips({ names, tone }: { names: string[]; tone: string }) {
  if (!names.length) return <span className="text-carbon-5">—</span>
  return <span className="flex flex-wrap gap-1.5">{names.map((n) => <span key={n} className={`chip ${tone}`}>{n}</span>)}</span>
}

function ItemRow({ item }: { item: ExtensionItem }) {
  return (
    <tr>
      <td className="td">
        <div className="font-bold">{item.name}</div>
        {item.note && <div className="text-xs text-carbon-3">{item.note}</div>}
      </td>
      <td className="td"><Chips names={item.set} tone="bg-emerald-50 text-emerald-800" /></td>
      <td className="td"><Chips names={item.missing_secret} tone="bg-infrared/10 text-infrared-dark" /></td>
      <td className="td"><Chips names={item.unknown} tone="bg-carbon-8 text-carbon-3" /></td>
    </tr>
  )
}
