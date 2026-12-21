// Sample data for `npm run dev:mock` — lets the UI be worked on with no
// backend, Databricks, or GitHub access. Not used by deployed builds.
import type { Deployment, DispatchResult, GitHubDiag, LedgerRow, Me, Run, RunDetail, Workflow } from './types'

const repo = 'https://github.com/Rajesh10222002/qco-boomi-cicd'
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()

export const me: Me = { email: 'you@example.com', name: 'You (mock)', allowed: true }

export const runs: Run[] = [
  { id: 1005, run_number: 12, workflow: 'cd.yml', name: 'CD - Promote', title: 'CD - Promote',
    status: 'waiting', conclusion: null, actor: 'qco-boomi-ui[bot]', created_at: ago(4), updated_at: ago(3),
    html_url: `${repo}/actions/runs/1005` },
  { id: 1004, run_number: 9, workflow: 'ci.yml', name: 'Build & Deploy to Dev', title: 'Build & Deploy to Dev',
    status: 'completed', conclusion: 'success', actor: 'qco-boomi-ui[bot]', created_at: ago(30), updated_at: ago(26),
    html_url: `${repo}/actions/runs/1004` },
  { id: 1003, run_number: 8, workflow: 'ci.yml', name: 'Build & Deploy to Dev', title: 'Build & Deploy to Dev',
    status: 'completed', conclusion: 'failure', actor: 'Rajesh10222002', created_at: ago(90), updated_at: ago(88),
    html_url: `${repo}/actions/runs/1003` },
  { id: 1002, run_number: 3, workflow: 'list-processes.yml', name: 'List Boomi Processes', title: 'List Boomi Processes',
    status: 'completed', conclusion: 'success', actor: 'Rajesh10222002', created_at: ago(200), updated_at: ago(199),
    html_url: `${repo}/actions/runs/1002` },
]

export const runDetail = (id: number): RunDetail => {
  const r = runs.find((x) => x.id === id) ?? { ...runs[1], id, status: 'in_progress', conclusion: null }
  return {
    ...r,
    waiting_for_approval: r.status === 'waiting',
    jobs: [
      { name: 'prepare', status: 'completed', conclusion: 'success', html_url: r.html_url },
      { name: r.workflow === 'cd.yml' ? 'deploy-production' : 'build-and-deploy', status: r.status,
        conclusion: r.conclusion, html_url: r.html_url },
    ],
  }
}

export const current: Deployment[] = [
  { process_name: 'Database Prospect to Salesforce New Customer', component_id: 'ccb6d7c8-0ef4-42db-a308-b47cf04a30a7',
    environment: 'dev', package_id: '9a0e34b6-5398-4938-9cbd-61292c197b1f', version: 'v1.1', deployed_at: ago(26),
    deployed_by: 'you@example.com', run_url: `${repo}/actions/runs/1004` },
  { process_name: 'Database Prospect to Salesforce New Customer', component_id: 'ccb6d7c8-0ef4-42db-a308-b47cf04a30a7',
    environment: 'prod', package_id: '1b2c3d4e-0000-4000-8000-000000000001', version: 'v1.0', deployed_at: ago(3000),
    deployed_by: 'you@example.com', run_url: `${repo}/actions/runs/990` },
  { process_name: 'Managing Salesforce Account to Database Prospect', component_id: '2b0c6742-81a3-4bed-ba6f-76fcdb376615',
    environment: 'dev', package_id: 'b6b72113-de62-4ba3-9371-842a6ef78a60', version: 'v0.3', deployed_at: ago(5000),
    deployed_by: 'you@example.com', run_url: `${repo}/actions/runs/980` },
]

export const ledger: LedgerRow[] = current.map((d) => ({
  timestamp: d.deployed_at, process_name: d.process_name, component_id: d.component_id, environment: d.environment,
  package_id: d.package_id, version: d.version, action: d.environment === 'dev' ? 'ci-deploy' : 'promote',
  requested_by: d.deployed_by, run_url: d.run_url, comment: '', status: 'success',
}))

export const dispatched = (workflow: Workflow): DispatchResult => ({
  workflow, run_id: 1005, run_url: `${repo}/actions/runs/1005`, actions_url: `${repo}/actions/workflows/${workflow}`,
})

export const diag: GitHubDiag = {
  repo: 'Rajesh10222002/qco-boomi-cicd', ref: 'main', credentials: 'github-app', ok: true, error: null,
  repo_info: { full_name: 'Rajesh10222002/qco-boomi-cicd', private: true, default_branch: 'main',
    workflows: ['cd.yml', 'ci.yml', 'deployment-history.yml', 'extension-probe.yml', 'list-processes.yml', 'rollback.yml'] },
}
