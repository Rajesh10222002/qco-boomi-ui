// Shapes returned by the FastAPI backend (databricks-app/routers).

export type Workflow =
  | 'ci.yml'
  | 'cd.yml'
  | 'rollback.yml'
  | 'deployment-history.yml'
  | 'list-processes.yml'

export interface Run {
  id: number
  run_number: number
  workflow: Workflow
  name: string
  title: string
  status: 'queued' | 'in_progress' | 'waiting' | 'requested' | 'pending' | 'completed' | string
  conclusion: 'success' | 'failure' | 'cancelled' | 'skipped' | 'action_required' | null | string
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

export interface GitHubDiag {
  repo: string
  ref: string
  credentials: 'github-app' | 'pat' | 'none'
  ok: boolean
  error: string | null
  repo_info: { full_name: string; private: boolean; default_branch: string; workflows: string[] } | null
}
