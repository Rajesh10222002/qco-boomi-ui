// What each process looks like across Dev and PD, built from the ledger.
import type { CatalogEntry, Deployment, LedgerRow, Run } from '../types'

export type ProcessStatus = 'in-sync' | 'ready' | 'dev-only' | 'pd-only' | 'not-deployed'

export interface ProcessRow {
  name: string
  catalog?: CatalogEntry
  dev?: Deployment
  prod?: Deployment
  status: ProcessStatus
}

export const STATUS_LABEL: Record<ProcessStatus, string> = {
  'in-sync': 'In sync',
  ready: 'Ready to promote',
  'dev-only': 'Not in PD yet',
  'pd-only': 'PD only',
  'not-deployed': 'Not deployed',
}

export function statusOf(dev?: Deployment, prod?: Deployment): ProcessStatus {
  if (dev && prod) return dev.package_id === prod.package_id ? 'in-sync' : 'ready'
  if (dev) return 'dev-only'
  if (prod) return 'pd-only'
  return 'not-deployed'
}

export function buildRows(catalog: CatalogEntry[], current: Deployment[]): ProcessRow[] {
  const rows = new Map<string, ProcessRow>()
  const key = (n: string) => n.toLowerCase()
  for (const c of catalog) rows.set(key(c.name), { name: c.name, catalog: c, status: 'not-deployed' })
  for (const d of current) {
    const r = rows.get(key(d.process_name)) ?? { name: d.process_name, status: 'not-deployed' as ProcessStatus }
    if (d.environment === 'dev') r.dev = d
    if (d.environment === 'prod') r.prod = d
    rows.set(key(d.process_name), r)
  }
  // Boomi is the truth for what's live: a deploy done by hand in Boomi never
  // reaches the ledger, so use Boomi's record when it is newer than the ledger's.
  for (const r of rows.values()) {
    for (const env of ['dev', 'prod'] as const) {
      const live = r.catalog?.live?.[env]
      if (!live?.packageId) continue
      const rec = r[env]
      if (rec && rec.package_id === live.packageId) continue
      if (rec && new Date(rec.deployed_at).getTime() >= new Date(live.deployedDate).getTime()) continue
      r[env] = {
        process_name: r.name, component_id: r.catalog!.componentId, environment: env,
        package_id: live.packageId, version: live.packageVersion ? `v${live.packageVersion.replace(/^v/i, '')}` : '',
        deployed_at: live.deployedDate, deployed_by: live.deployedBy, run_url: '', source: 'boomi',
      }
    }
  }
  for (const r of rows.values()) r.status = statusOf(r.dev, r.prod)
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Next version label after the highest one seen for this process, e.g. v1.2 -> v1.3. */
export function nextVersion(ledger: LedgerRow[], process: string): string {
  const nums = ledger
    .filter((r) => r.process_name.toLowerCase() === process.toLowerCase())
    .map((r) => /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/i.exec(r.version.trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => [Number(m[1]), Number(m[2] ?? 0)] as const)
  if (!nums.length) return 'v1.0'
  nums.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const [major, minor] = nums[nums.length - 1]
  return `v${major}.${minor + 1}`
}

export const ACTION_LABEL: Record<string, string> = {
  'ci-deploy': 'Built & deployed to Dev',
  promote: 'Promoted to PD',
  rollback: 'Rolled back',
}

export const ENV_LABEL: Record<string, string> = { dev: 'Dev', prod: 'PD', qa: 'QA' }

export const WORKFLOW_LABEL: Record<string, string> = {
  'ci.yml': 'Build & deploy to Dev',
  'cd.yml': 'Promote to PD',
  'rollback.yml': 'Rollback',
  'review.yml': 'Review & compare',
  'deployment-history.yml': 'Boomi history lookup',
  'list-processes.yml': 'Process list refresh',
}

/** The process a run was for, from the run title the backend workflows set. */
export function runProcess(r: Run): string {
  const parts = (r.title || '').split(' · ')
  if (parts.length < 3) return ''
  const p = parts[1]
  return r.workflow === 'ci.yml' ? p.replace(/\s+\S+$/, '') : p.replace(/\s+→\s+.*$/, '')
}

export function timeAgo(iso?: string): string {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  const m = s / 60
  if (m < 60) return `${Math.floor(m)} min ago`
  const h = m / 60
  if (h < 24) return `${Math.floor(h)} h ago`
  const d = h / 24
  if (d < 30) return `${Math.floor(d)} day${Math.floor(d) === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString()
}

export const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleString() : '')
export const short = (id?: string) => (id ? id.slice(0, 8) : '')
