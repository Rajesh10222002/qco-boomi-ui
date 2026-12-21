import * as mocks from './mocks'
import type { Deployment, DispatchResult, GitHubDiag, LedgerRow, Me, Run, RunDetail, Workflow } from './types'

// `npm run dev:mock` sets this; deployed builds always talk to the real API.
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    let detail = data?.detail ?? text ?? res.statusText
    if (Array.isArray(detail)) {
      // FastAPI validation errors
      detail = detail.map((d: any) => `${(d.loc || []).slice(1).join('.')}: ${d.msg}`).join('; ')
    }
    throw new ApiError(res.status, String(detail || `HTTP ${res.status}`))
  }
  return data as T
}

const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 300))

export const api = {
  me: (): Promise<Me> => (USE_MOCKS ? delay(mocks.me) : call('GET', '/api/me')),

  runs: (workflow?: Workflow, limit = 20): Promise<Run[]> =>
    USE_MOCKS
      ? delay(mocks.runs.filter((r) => !workflow || r.workflow === workflow))
      : call<{ runs: Run[] }>('GET', `/api/runs?limit=${limit}${workflow ? `&workflow=${workflow}` : ''}`).then(
          (r) => r.runs,
        ),

  run: (id: number): Promise<RunDetail> => (USE_MOCKS ? delay(mocks.runDetail(id)) : call('GET', `/api/runs/${id}`)),

  current: (): Promise<Deployment[]> =>
    USE_MOCKS ? delay(mocks.current) : call<{ rows: Deployment[] }>('GET', '/api/deployments/current').then((r) => r.rows),

  ledger: (process_name?: string, environment?: string): Promise<LedgerRow[]> => {
    if (USE_MOCKS)
      return delay(
        mocks.ledger.filter(
          (r) =>
            (!process_name || r.process_name.toLowerCase() === process_name.toLowerCase()) &&
            (!environment || r.environment === environment),
        ),
      )
    const q = new URLSearchParams()
    if (process_name) q.set('process_name', process_name)
    if (environment) q.set('environment', environment)
    return call<{ rows: LedgerRow[] }>('GET', `/api/deployments/ledger?${q}`).then((r) => r.rows)
  },

  build: (b: { process_name: string; version: string; component_id?: string; comment?: string }): Promise<DispatchResult> =>
    USE_MOCKS ? delay(mocks.dispatched('ci.yml')) : call('POST', '/api/build', b),

  promote: (b: { process_name: string; extensions_mode: 'dry-run' | 'apply' }): Promise<DispatchResult> =>
    USE_MOCKS ? delay(mocks.dispatched('cd.yml')) : call('POST', '/api/promote', b),

  rollback: (b: {
    environment: 'dev' | 'prod'
    process_name: string
    package_id: string
    allow_undeployed: boolean
  }): Promise<DispatchResult> => (USE_MOCKS ? delay(mocks.dispatched('rollback.yml')) : call('POST', '/api/rollback', b)),

  history: (b: { environment: 'dev' | 'prod'; process_name: string }): Promise<DispatchResult> =>
    USE_MOCKS ? delay(mocks.dispatched('deployment-history.yml')) : call('POST', '/api/history', b),

  listProcesses: (): Promise<DispatchResult> =>
    USE_MOCKS ? delay(mocks.dispatched('list-processes.yml')) : call('POST', '/api/list-processes'),

  diagGithub: (): Promise<GitHubDiag> => (USE_MOCKS ? delay(mocks.diag) : call('GET', '/api/diag/github')),
}
