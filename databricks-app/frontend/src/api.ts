import * as mocks from './mocks'
import type {
  Catalog, Compare, Deployment, DispatchResult, ExtensionPlanState, LedgerRow, Me, ReviewState, Run, RunDetail, Workflow,
} from './types'

// `npm run dev:mock` sets this; deployed builds always use the real API.
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'The app could not be reached. Check your connection and try again.')
  }
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    let detail = data?.detail ?? text ?? res.statusText
    if (Array.isArray(detail)) detail = detail.map((d: any) => d.msg).join('; ')
    throw new ApiError(res.status, String(detail || `Request failed (${res.status}).`))
  }
  return data as T
}

const later = <T,>(v: T, ms = 350) => new Promise<T>((r) => setTimeout(() => r(v), ms))

export const api = {
  me: (): Promise<Me> => (USE_MOCKS ? later(mocks.me) : call('GET', '/api/me')),

  processes: (fresh = false): Promise<Catalog> =>
    USE_MOCKS ? later(mocks.catalog) : call('GET', `/api/processes${fresh ? '?fresh=true' : ''}`),
  refreshProcesses: (): Promise<DispatchResult> =>
    USE_MOCKS ? later(mocks.dispatched('list-processes.yml')) : call('POST', '/api/processes/refresh'),

  current: (): Promise<Deployment[]> =>
    USE_MOCKS ? later(mocks.current) : call<{ rows: Deployment[] }>('GET', '/api/deployments/current').then((r) => r.rows),
  ledger: (): Promise<LedgerRow[]> =>
    USE_MOCKS ? later(mocks.ledger) : call<{ rows: LedgerRow[] }>('GET', '/api/deployments/ledger?limit=500').then((r) => r.rows),

  runs: (workflow?: Workflow, limit = 30): Promise<Run[]> =>
    USE_MOCKS
      ? later(mocks.runs.filter((r) => !workflow || r.workflow === workflow))
      : call<{ runs: Run[] }>('GET', `/api/runs?limit=${limit}${workflow ? `&workflow=${workflow}` : ''}`).then((r) => r.runs),
  run: (id: number): Promise<RunDetail> => (USE_MOCKS ? later(mocks.runDetail(id)) : call('GET', `/api/runs/${id}`)),

  build: (b: { process_name: string; version: string; comment?: string }): Promise<DispatchResult> =>
    USE_MOCKS ? later(mocks.dispatched('ci.yml')) : call('POST', '/api/build', b),
  promote: (b: { process_name: string }): Promise<DispatchResult> =>
    USE_MOCKS ? later(mocks.dispatched('cd.yml')) : call('POST', '/api/promote', b),
  rollback: (b: { environment: 'dev' | 'prod'; process_name: string; package_id: string; allow_undeployed: boolean }): Promise<DispatchResult> =>
    USE_MOCKS ? later(mocks.dispatched('rollback.yml')) : call('POST', '/api/rollback', b),
  history: (b: { environment: 'dev' | 'prod'; process_name: string }): Promise<DispatchResult> =>
    USE_MOCKS ? later(mocks.dispatched('deployment-history.yml')) : call('POST', '/api/history', b),

  startReview: (b: {
    process_name: string; compare: Compare; component_id?: string; from_package_id?: string; to_package_id?: string
  }): Promise<DispatchResult> =>
    USE_MOCKS ? later(mocks.dispatched('review.yml')) : call('POST', '/api/reviews', b),
  latestReview: (process_name: string, compare: Compare): Promise<ReviewState> =>
    USE_MOCKS
      ? later(mocks.reviewState(process_name, compare))
      : call('GET', `/api/reviews/latest?process_name=${encodeURIComponent(process_name)}&compare=${compare}`),
  review: (runId: number): Promise<ReviewState> =>
    USE_MOCKS ? later(mocks.reviewState('', 'dev-vs-pd')) : call('GET', `/api/reviews/${runId}`),

  startExtensionPlan: (b: { process_name: string; component_id?: string }): Promise<DispatchResult> =>
    USE_MOCKS ? later(mocks.dispatched('extensions-plan.yml')) : call('POST', '/api/extensions/plan', b),
  latestExtensionPlan: (process_name: string): Promise<ExtensionPlanState> =>
    USE_MOCKS ? later(mocks.extensionPlanState(process_name))
      : call('GET', `/api/extensions/latest?process_name=${encodeURIComponent(process_name)}`),
  extensionPlan: (runId: number): Promise<ExtensionPlanState> =>
    USE_MOCKS ? later(mocks.extensionPlanState('')) : call('GET', `/api/extensions/${runId}`),
}
