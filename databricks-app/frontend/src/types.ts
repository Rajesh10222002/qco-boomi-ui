// Shapes returned by the FastAPI backend (databricks-app/routers).

export type Workflow =
  | 'ci.yml'
  | 'cd.yml'
  | 'rollback.yml'
  | 'deployment-history.yml'
  | 'list-processes.yml'
  | 'review.yml'
  | 'extensions-plan.yml'

export interface Run {
  id: number
  run_number: number
  workflow: Workflow
  name: string
  title: string
  status: string // queued | in_progress | waiting | requested | pending | completed
  conclusion: string | null // success | failure | cancelled | skipped | null
  actor: string
  created_at: string
  updated_at: string
  html_url: string
}

export interface Job {
  name: string
  status: string
  conclusion: string | null
  html_url: string
}

export interface RunDetail extends Run {
  jobs: Job[]
  waiting_for_approval: boolean
}

export interface Deployment {
  process_name: string
  component_id: string
  environment: string
  package_id: string
  version: string
  deployed_at: string
  deployed_by: string
  run_url: string
  /** 'boomi' when this came from Boomi itself (e.g. a deploy done by hand in Boomi), not the CI/CD record. */
  source?: 'ledger' | 'boomi'
}

export interface LedgerRow {
  timestamp: string
  process_name: string
  component_id: string
  environment: string
  package_id: string
  version: string
  action: string
  requested_by: string
  run_url: string
  comment: string
  status: string
}

export interface DispatchResult {
  workflow: Workflow
  run_id: number | null
  run_url: string | null
  actions_url: string
}

export interface Me {
  email: string
  name: string
  allowed: boolean
}

export interface CatalogEntry {
  name: string
  componentId: string
  latestPackageId: string
  /** The process as saved in Boomi now (Boomi's component version number). */
  componentVersion?: string
  modifiedDate?: string
  modifiedBy?: string
  /** Every built version, newest first. */
  packages?: PackageInfo[]
  /** componentIds of the processes this one calls directly. */
  children?: string[]
  /** What Boomi says is active in each environment, as of the catalog's generated_at. */
  live?: Partial<Record<'dev' | 'prod', LiveDeployment | null>>
}

export interface PackageInfo {
  packageId: string
  packageVersion: string
  componentVersion: string
  createdDate: string
  createdBy: string
  notes: string
}

export interface LiveDeployment {
  packageId: string
  packageVersion: string
  deployedDate: string
  deployedBy: string
  componentVersion?: string
}

export interface Catalog {
  components: CatalogEntry[]
  generated_at: string | null
}

export type ChecklistStatus = 'PASS' | 'FAIL' | 'REVIEW'

export interface ChecklistItem {
  subject: string
  section: string
  item: string
  status: ChecklistStatus
  evidence: string
}

export interface Checklist {
  title?: string
  counts?: { passed: number; failed: number; review: number; total: number }
  results?: ChecklistItem[]
  how?: Record<string, { type: string; how: string }>
  error?: string
}

export interface DiffChange {
  kind: 'added' | 'removed' | 'changed'
  path: string
  detail: string
  text: string
}

/** [kind, leftNo, leftText, rightNo, rightText]; kind '=' same, '-' left only, '+' right only, '~' changed.
 *  ['…', count] stands for a run of unchanged lines that was left out. */
export type SideRow = [string, number | null, string | null, number | null, string | null] | ['…', number]

export interface SideBySide {
  rows: SideRow[]
  from_lines: number
  to_lines: number
  collapsed: boolean
}

export interface Diff {
  available?: boolean
  mode?: 'structural' | 'raw'
  from_label?: string
  to_label?: string
  changes?: DiffChange[]
  side_by_side?: SideBySide | null
  reason?: string
  error?: string
}

export type Compare = 'dev-vs-pd' | 'latest-vs-dev' | 'custom'

export interface Review {
  /** 'blocked' = nothing to review (e.g. not in Dev yet); `message` says why. Missing on older reviews. */
  status?: 'ok' | 'blocked'
  blocked_reason?: 'not-in-dev' | 'not-found' | 'ambiguous' | 'lookup-failed' | 'no-version' | ''
  from_package_id?: string
  to_package_id?: string
  message?: string
  process_name: string
  component_id: string
  compare: Compare
  requested_by: string
  run_url: string
  generated_at: string
  dev: { package_id: string; version: string }
  pd: { package_id: string; description: string }
  checklist: Checklist
  diff: Diff
}

export interface ReviewState {
  run: Run | null
  review: Review | null
}

export interface ExtensionItem {
  name: string
  match: string
  note: string
  set: string[]
  missing_secret: string[]
  unknown: string[]
}

export interface ExtensionPlan {
  enabled: boolean
  error?: boolean
  message?: string
  process_name: string
  environment: string
  policy?: 'stop' | 'warn'
  stopped?: boolean
  to_set?: number
  missing_secrets?: number
  store_rows?: number
  store_rows_for_process?: number
  sections?: { type: string; title: string; items: ExtensionItem[] }[]
}

export interface ExtensionPlanState {
  run: Run | null
  plan: ExtensionPlan | null
}
