// Sample data for `npm run dev:mock` — the UI with no backend at all.
// Never used by deployed builds.
import type {
  Catalog, Compare, Deployment, DispatchResult, LedgerRow, ReviewSummary, Me, PackageInfo, Review, ReviewState, Run,
  RunDetail, SideRow, Workflow,
} from './types'

const repo = 'https://github.com/Rajesh10222002/qco-boomi-cicd'
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()

export const me: Me = { email: 'rajesh@example.com', name: 'Rajesh', allowed: true }

const P1 = 'Database Prospect to Salesforce New Customer'
const P2 = 'Managing Salesforce Account to Database Prospect'
const P3 = 'Salesforce Account to Database Prospect'

const pkg = (packageId: string, v: string, cv: number, min: number, notes = ''): PackageInfo =>
  ({ packageId, packageVersion: v, componentVersion: String(cv), createdDate: ago(min), createdBy: 'rajesh@example.com', notes })

const P1_PACKAGES = [
  pkg('9a0e34b6-5398-4938-9cbd-61292c197b1f', 'v1.2', 9, 27, 'CI package for P1 (v1.2): Added error notification on the catch path'),
  pkg('1b2c3d4e-0000-4000-8000-000000000001', 'v1.1', 7, 3101),
  pkg('7c7c7c7c-0000-4000-8000-000000000002', 'v1.0', 4, 6100),
]
const cid = (i: number) => `c0000000-0000-4000-8000-00000000000${i}`

export const catalog: Catalog = {
  generated_at: ago(180),
  components: [
    '#Connections - II', P1, 'Integration Troubleshooting - Associate', P2, 'POC_02_Push_Carts_Bronze',
    'POC_03_Pull_From_Databricks', P3,
  ].map((name, i) => ({
    name, componentId: cid(i), latestPackageId: '',
    componentVersion: name === P1 ? '11' : '1',
    modifiedDate: ago(60), modifiedBy: 'rajesh@example.com',
    packages: name === P1 ? P1_PACKAGES : [],
    children: name === P1 ? [cid(3), cid(6)] : name === P2 ? [cid(0)] : [],
  })),
}

export const current: Deployment[] = [
  { process_name: P1, component_id: 'c1', environment: 'dev', package_id: '9a0e34b6-5398-4938-9cbd-61292c197b1f',
    version: 'v1.2', deployed_at: ago(26), deployed_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/1004` },
  { process_name: P1, component_id: 'c1', environment: 'prod', package_id: '1b2c3d4e-0000-4000-8000-000000000001',
    version: 'v1.1', deployed_at: ago(3000), deployed_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/990` },
  { process_name: P2, component_id: 'c2', environment: 'dev', package_id: 'b6b72113-de62-4ba3-9371-842a6ef78a60',
    version: 'v0.3', deployed_at: ago(5000), deployed_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/980` },
  { process_name: P2, component_id: 'c2', environment: 'prod', package_id: 'b6b72113-de62-4ba3-9371-842a6ef78a60',
    version: 'v0.3', deployed_at: ago(4000), deployed_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/985` },
  { process_name: P3, component_id: 'c3', environment: 'dev', package_id: '6a81d924-b2d2-45b5-b0d1-cdfbd088eb19',
    version: 'v1.0', deployed_at: ago(600), deployed_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/1001` },
]

export const ledger: LedgerRow[] = [
  { timestamp: ago(26), process_name: P1, component_id: 'c1', environment: 'dev', package_id: current[0].package_id,
    version: 'v1.2', action: 'ci-deploy', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/1004`, comment: '', status: 'success' },
  { timestamp: ago(600), process_name: P3, component_id: 'c3', environment: 'dev', package_id: current[4].package_id,
    version: 'v1.0', action: 'ci-deploy', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/1001`, comment: '', status: 'success' },
  { timestamp: ago(3000), process_name: P1, component_id: 'c1', environment: 'prod', package_id: current[1].package_id,
    version: 'v1.1', action: 'promote', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/990`, comment: '', status: 'success' },
  { timestamp: ago(3100), process_name: P1, component_id: 'c1', environment: 'dev', package_id: current[1].package_id,
    version: 'v1.1', action: 'ci-deploy', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/988`, comment: '', status: 'success' },
  { timestamp: ago(4000), process_name: P2, component_id: 'c2', environment: 'prod', package_id: current[3].package_id,
    version: 'v0.3', action: 'promote', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/985`, comment: '', status: 'success' },
  { timestamp: ago(6000), process_name: P1, component_id: 'c1', environment: 'prod', package_id: '7c7c7c7c-0000-4000-8000-000000000002',
    version: 'v1.0', action: 'promote', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/950`, comment: '', status: 'success' },
]

const run = (id: number, workflow: Workflow, name: string, title: string, status: string, conclusion: string | null, min: number): Run => ({
  id, run_number: id - 990, workflow, name, title, status, conclusion, actor: 'qco-boomi-ui[bot]',
  created_at: ago(min), updated_at: ago(min - 1), html_url: `${repo}/actions/runs/${id}`,
})

export const runs: Run[] = [
  run(1006, 'cd.yml', 'CD - Promote', `Promote to PD · ${P1} · by rajesh@example.com`, 'waiting', null, 4),
  run(1005, 'review.yml', 'Review Process', `Review · ${P1} · dev-vs-pd · by rajesh@example.com`, 'completed', 'success', 9),
  run(1004, 'ci.yml', 'Build & Deploy to Dev', `Build & Deploy to Dev · ${P1} v1.2 · by rajesh@example.com`, 'completed', 'success', 30),
  run(1003, 'ci.yml', 'Build & Deploy to Dev', `Build & Deploy to Dev · ${P3} v0.9 · by rajesh@example.com`, 'completed', 'failure', 700),
  run(1002, 'list-processes.yml', 'List Boomi Processes', 'List Boomi Processes (process)', 'completed', 'success', 180),
]

export const runDetail = (id: number): RunDetail => {
  const r = runs.find((x) => x.id === id) ?? { ...runs[0], id, status: 'in_progress', conclusion: null }
  return {
    ...r,
    waiting_for_approval: r.status === 'waiting',
    jobs: [
      { name: 'prepare', status: 'completed', conclusion: 'success', html_url: r.html_url },
      { name: r.workflow === 'cd.yml' ? 'deploy-production' : 'build-and-deploy', status: r.status, conclusion: r.conclusion, html_url: r.html_url },
    ],
  }
}

export const dispatched = (workflow: Workflow): DispatchResult => ({
  workflow, run_id: 1006, run_url: `${repo}/actions/runs/1006`, actions_url: `${repo}/actions/workflows/${workflow}`,
})

const review = (process_name: string, compare: Compare): Review => ({
  process_name: process_name || P1, component_id: 'c1', compare, requested_by: 'rajesh@example.com',
  run_url: `${repo}/actions/runs/1005`, generated_at: ago(9),
  dev: { package_id: current[0].package_id, version: 'v1.2' },
  pd: { package_id: current[1].package_id, description: 'v1.1 — deployed 2 days ago' },
  checklist: {
    title: `${process_name || P1} (package ${current[0].package_id})`,
    counts: { passed: 9, failed: 2, review: 1, total: 12 },
    results: [
      ['Structure & Naming', 'Process name follows naming convention', 'FAIL', 'Name does not match PR_LOAD_<Domain>_<Object>_<Direction>_<Target>'],
      ['Structure & Naming', 'All shapes are labelled clearly', 'PASS', '14 of 14 shapes have a label or a named component'],
      ['Structure & Naming', 'Sub-processes used appropriately', 'PASS', '2 sub-process calls'],
      ['Structure & Naming', 'Process description populated', 'PASS', 'Description is 120 characters'],
      ['Structure & Naming', 'No test data or test-only shapes', 'PASS', 'No test markers found'],
      ['Connectors & Connections', 'Credentials stored in connection extensions', 'PASS', 'No literal credentials in the process'],
      ['Data Handling & Mapping', 'Scripting in maps is minimal and commented', 'REVIEW', '1 map script of 22 lines: check comments'],
      ['Data Handling & Mapping', 'Dynamic properties used correctly', 'PASS', '4 dynamic properties'],
      ['Error Handling', 'Try/Catch handles all error types', 'PASS', 'Try/Catch with catchAll=true'],
      ['Error Handling', 'Error notifications configured', 'FAIL', 'No mail / Slack / Teams connector on the error path'],
      ['Error Handling', 'Failed documents written to a dead-letter path', 'PASS', 'Database connector on the catch path'],
      ['Error Handling', 'Retry logic for transient failures', 'PASS', 'retryCount=3 on the HTTP connector'],
    ].map(([section, item, status, evidence]) => ({ subject: `Parent process: ${process_name || P1}`, section, item, status: status as any, evidence })),
  },
  diff: {
    side_by_side: { rows: sampleRows(), from_lines: 40, to_lines: 41, collapsed: false },
    sub_processes: {
      available: true, changed: 2, truncated: false,
      items: [
        { component_id: 'sub-1', name: 'SP_Salesforce_Lookup', depth: 1, parent: '', from_version: '3', to_version: '5', status: 'changed', reason: '',
          changes: [
            { kind: 'changed', path: "process -> shapes -> shape 'shape3'", detail: "attribute 'userlabel' changed from 'Get account' to 'Get account by id'", text: '' },
            { kind: 'added', path: "process -> shapes -> shape 'shape8'", detail: "added (shapetype='decision', userlabel='Found?')", text: '' },
          ],
          side_by_side: { rows: sampleRows(), from_lines: 40, to_lines: 41, collapsed: true } },
        { component_id: 'sub-2', name: 'SP_Common_Logging', depth: 2, parent: 'SP_Salesforce_Lookup', from_version: '2', to_version: '2', status: 'unchanged', reason: '', changes: [], side_by_side: null },
        { component_id: 'sub-3', name: 'SP_Error_Notify', depth: 1, parent: '', from_version: null, to_version: '1', status: 'added', reason: '', changes: [], side_by_side: null },
        { component_id: 'sub-4', name: 'SP_Legacy_Map', depth: 1, parent: '', from_version: '4', to_version: null, status: 'unknown', reason: "couldn't tell which version this package used", changes: [], side_by_side: null },
      ],
    },
    available: true, mode: 'structural', from_label: 'v1.1 (saved version 7)', to_label: 'v1.2 (saved version 9)',
    changes: [
      { kind: 'added', path: "process -> shapes -> shape 'shape12'", detail: "added (shapetype='connectoraction', userlabel='Notify on error')", text: '' },
      { kind: 'changed', path: "process -> shapes -> shape 'shape4' -> configuration -> map", detail: "attribute 'mapId' changed from 'a1f…' to 'b72…'", text: '' },
      { kind: 'changed', path: "process -> shapes -> shape 'shape7'", detail: "attribute 'userlabel' changed from 'Insert prospect' to 'Upsert prospect'", text: '' },
      { kind: 'removed', path: "process -> shapes -> shape 'shape9'", detail: "removed (shapetype='message', userlabel='debug output')", text: '' },
      { kind: 'changed', path: "process -> shapes -> shape 'shape2' -> dragpoints -> dragpoint 'shape2.dragpoint1'", detail: "attribute 'toShape' changed from 'shape9' to 'shape12'", text: '' },
    ],
  },
})

export const reviewState = (process_name: string, compare: Compare): ReviewState => ({
  run: runs[1],
  review: review(process_name, compare),
})

function sampleRows(): SideRow[] {
  const rows: SideRow[] = []
  const same = (l: number, r: number, t: string) => rows.push(['=', l, t, r, t])
  same(1, 1, '<?xml version="1.0" ?>')
  same(2, 2, '<Component name="Database Prospect to Salesforce New Customer" type="process">')
  for (let i = 3; i < 18; i++) same(i, i, `  <shape name="shape${i}" shapetype="map" x="${i * 40}" y="120"/>`)
  rows.push(['~', 18, '  <shape name="shape7" userlabel="Insert prospect" shapetype="connectoraction"/>', 18, '  <shape name="shape7" userlabel="Upsert prospect" shapetype="connectoraction"/>'])
  rows.push(['-', 19, '  <shape name="shape9" userlabel="debug output" shapetype="message"/>', null, null])
  rows.push(['+', null, null, 19, '  <shape name="shape12" userlabel="Notify on error" shapetype="connectoraction"/>'])
  rows.push(['+', null, null, 20, '  <dragpoint name="shape2.dragpoint1" toShape="shape12"/>'])
  for (let i = 20; i < 40; i++) same(i, i + 1, `  <shape name="shape${i + 10}" shapetype="branch" x="${i * 40}" y="300"/>`)
  same(40, 41, '</Component>')
  return rows
}

export const reviewHistory = (process_name: string): ReviewSummary[] => [
  { timestamp: ago(9), process_name, compare: 'dev-vs-pd', status: 'ok', from_label: 'v1.1 (saved version 7)', to_label: 'v1.2 (saved version 9)',
    checklist_passed: '9', checklist_failed: '2', checklist_review: '1', checklist_total: '12',
    changes_added: '1', changes_changed: '3', changes_removed: '1', sub_processes_changed: '2', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/1005` },
  { timestamp: ago(1500), process_name, compare: 'custom', status: 'ok', from_label: 'v1.0 (saved version 5)', to_label: 'v1.1 (saved version 7)',
    checklist_passed: '10', checklist_failed: '1', checklist_review: '1', checklist_total: '12',
    changes_added: '0', changes_changed: '2', changes_removed: '0', sub_processes_changed: '0', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/995` },
  { timestamp: ago(4000), process_name, compare: 'dev-vs-pd', status: 'blocked', blocked_reason: 'not-in-dev', requested_by: 'rajesh@example.com', run_url: `${repo}/actions/runs/970` },
]
