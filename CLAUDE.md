# Instructions for Claude Code

`qco-boomi-ui` is the Databricks App front end for the Boomi CI/CD pilot. The
backend is `Rajesh10222002/qco-boomi-cicd` (GitHub Actions workflows that
talk to Boomi). Modeled on Quanta's `qco-incorta-ui` / `qco-incorta-cicd`.
Read `README.md` for layout and setup.

## Boundaries

- **No Boomi calls here.** Anything that touches Boomi belongs in a
  qco-boomi-cicd workflow; this app only dispatches workflows and reads
  runs, issues and `deployments/*.csv` through the GitHub API.
- **No approvals here.** The `production` GitHub Environment's reviewers
  approve in GitHub. Don't add an "approve" button that calls the
  pending-deployments API.
- **The workflow_dispatch inputs are the contract.** `routers/actions.py`
  must match the inputs of ci.yml / cd.yml / rollback.yml /
  deployment-history.yml / list-processes.yml in qco-boomi-cicd. When one
  changes, change both repos together.
- `requested_by` is always the SSO user from `auth.current_user`, never a
  request-body field.
- Inputs are validated server-side (`routers/actions.py`): reject `"`
  `` ` `` `$` `\` and newlines. The backend now passes inputs to shell steps
  via `env:` (qco-boomi-cicd 90d0634), so this is defence in depth; keep it.
- Access control is the Databricks app permission (CAN_USE). `ALLOWED_USERS`
  is optional and off by default (owner's choice); don't make it required.

## Secrets

- GitHub App client id / private key live in the
  Databricks secret scope `qco-boomi-ui`, written by provision-secrets.yml
  from this repo's Actions secrets. Never commit them, never ask for them in
  plaintext, never log them.
- `GH_TOKEN` and `LOCAL_DEV_USER` are local-development only; never add them
  to `app.yaml`.

## Testing

- `cd databricks-app && python -m pytest -q tests` — GitHub is faked with
  `httpx.MockTransport`; no network or credentials needed.
- `cd databricks-app/frontend && npm run build` (type-checks too);
  `npm run dev:mock` to work on the UI with sample data.

## Not yet confirmed

- Databricks Free Edition: whether apps can reach `api.github.com`, and
  whether `databricks apps update --json '{"resources": ...}'` binds secret
  resources there the same way as on a paid workspace. `/api/diag/github`
  answers the first.
- The artifact download path (`services/github.py` `artifact_json`: 302 to
  blob storage, fetched without the auth header) and the backend's
  `review.yml` / `process-catalog` artifacts have only been tested with
  fakes, not real GitHub.

## UI rules (from the owner)

- Quanta branding. Process is always a dropdown from the catalog (free
  text only when the catalog is empty).
- No technical or test detail in the UI: no build sha, no diagnostics
  page, no extension/`EXT_SYNC` options, no test-run output. Plain
  language for run states ("Waiting for approval", not `waiting`).
- The `return_run_details` dispatch option (GitHub returns the run id
  directly). If GitHub answers 204 instead, `services/github.py` falls
  back to searching recent runs.

## Commits

Author commits as `Rajesh Natarajan <163344263+Rajesh10222002@users.noreply.github.com>`
(repo-local git config). No Claude co-author lines.
