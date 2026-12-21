# qco-boomi-ui

Databricks App front end for the Boomi CI/CD pilot. It triggers the
workflows in [qco-boomi-cicd](https://github.com/Rajesh10222002/qco-boomi-cicd)
and shows their results. It never calls Boomi: the backend workflows do all
packaging, deploying, approval gating, and ledger updates.

Same split and the same patterns as Quanta's `qco-incorta-ui` /
`qco-incorta-cicd`: FastAPI + React app on Databricks Apps, Databricks SSO
for identity, and a GitHub App (no PAT) to dispatch workflows.

## What it does

| Page | Calls | Backend workflow |
|---|---|---|
| Overview | `GET /api/deployments/current`, `GET /api/runs` | reads `deployments/current.csv` and recent runs |
| Build & Deploy to Dev | `POST /api/build` | `ci.yml` |
| Promote to PD | `POST /api/promote` | `cd.yml` (waits for the `production` reviewer in GitHub) |
| Rollback | `POST /api/rollback`, `POST /api/history`, `GET /api/deployments/ledger` | `rollback.yml`, `deployment-history.yml` |
| Runs | `GET /api/runs`, `GET /api/runs/{id}` | all of the above |
| Diagnostics | `GET /api/diag/github`, `POST /api/list-processes` | `list-processes.yml` |

Every dispatch sends the signed-in user's email as `requested_by`, which is
what the backend's ledger and tracking issue record. Runs themselves show
the GitHub App (`<app-name>[bot]`) as the actor. Approvals are not rebuilt
here: reviewers approve in GitHub (**Review deployments** on the run page).

Access is the app's Databricks `CAN_USE` permission plus an
`ALLOWED_USERS` list (fails closed: empty list = nobody).

## Layout

```
databricks-app/
  app.yaml               Databricks Apps runtime config (env + secret resources)
  main.py                FastAPI app, error mapping, serves frontend/dist
  config.py              settings from env vars
  auth.py                X-Forwarded-Email identity + ALLOWED_USERS gate
  services/github_app.py GitHub App JWT -> ~1h installation token, cached
  services/github.py     dispatch workflows, read runs and ledger CSVs
  routers/               /health, /api/me, /api/diag, /api/build ... /api/runs
  tests/                 pytest, GitHub faked (no network)
  frontend/              Vite + React + TypeScript + Tailwind
.github/workflows/
  deploy-databricks-app.yml  build SPA, import, create/update the app, deploy
  provision-secrets.yml      write GitHub App creds + allowed users to a secret scope
  test.yml                   pytest + frontend build on every push / PR
```

## One-time setup

1. **GitHub App** (GitHub → Settings → Developer settings → GitHub Apps → New):
   - Name e.g. `qco-boomi-ui`; Homepage URL: this repo's URL.
   - Webhook: **uncheck Active**.
   - Repository permissions: **Actions: Read and write**, **Contents: Read**,
     **Issues: Read**, **Deployments: Read** (Metadata: Read is automatic).
   - "Only on this account". Create it, note the **Client ID**, then
     **Generate a private key** (downloads a `.pem`).
   - **Install App** → only select `qco-boomi-cicd`.
2. **Databricks Free Edition** workspace: note its URL; create a personal
   access token (Settings → Developer → Access tokens).
3. **This repo's settings** (Secrets and variables → Actions):
   - Secrets: `DATABRICKS_TOKEN`, `GH_APP_CLIENT_ID`, `GH_APP_PRIVATE_KEY`
     (paste the whole `.pem` file contents).
   - Variables: `DATABRICKS_HOST` (workspace URL), `ALLOWED_USERS`
     (comma-separated emails, as Databricks shows them).
4. Run **Provision Databricks Secrets**, then **Deploy Databricks App**
   (Actions tab). Open the printed URL → **Diagnostics**: "Connected" means
   the app can reach GitHub.
5. In Databricks, give other users `CAN_USE` on the app (Compute → Apps →
   qco-boomi-ui → Permissions) and add them to `ALLOWED_USERS` (then rerun
   step 4's provisioning).

**Free Edition caveats (unverified):** outbound internet from apps may be
restricted. If Diagnostics shows a connection error to `api.github.com`,
that's the blocker, not a code bug. Free Edition also limits app count and
stops idle apps; the first request after idling is slow.

## Local development

Backend (port 8000):

```bash
cd databricks-app
python -m venv .venv && .venv\Scripts\activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
set LOCAL_DEV_USER=you@example.com                   # bash: export ...
set ALLOWED_USERS=you@example.com
set GH_TOKEN=<fine-grained PAT on qco-boomi-cicd: Actions RW, Contents R>   # optional
uvicorn main:app --reload --port 8000
python -m pytest -q tests
```

Frontend (port 3000):

```bash
cd databricks-app/frontend
npm install
npm run dev:mock     # sample data, no backend needed
npm run dev          # proxies /api to :8000
```

`LOCAL_DEV_USER` and `GH_TOKEN` are for local use only; never put them in
`app.yaml`.
