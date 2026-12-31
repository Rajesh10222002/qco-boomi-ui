# qco-boomi-ui

Databricks App front end for the Boomi CI/CD pilot. It triggers the
workflows in [qco-boomi-cicd](https://github.com/Rajesh10222002/qco-boomi-cicd)
and shows their results. It never calls Boomi: the backend workflows do all
packaging, deploying, approval gating, and ledger updates.

Same split and the same patterns as Quanta's `qco-incorta-ui` /
`qco-incorta-cicd`: FastAPI + React app on Databricks Apps, Databricks SSO
for identity, and a GitHub App (no PAT) to dispatch workflows.

## What it does

Quanta-branded (Infrared/Bolt/Carbon, Alternate Gothic + Proxima Nova).
Processes are picked from a dropdown fed by the backend's `process-catalog`
artifact (`list-processes.yml`, daily + "Refresh list").

| Page | Calls | Backend workflow |
|---|---|---|
| Dashboard | current, ledger, runs | reads `deployments/*.csv` and recent runs |
| Processes / process detail | `GET /api/processes`, `POST /api/processes/refresh`, `POST /api/processes/auto-refresh`, `GET /api/reviews/history` | `list-processes.yml` (`process-catalog` artifact: versions, sub-processes, "changed since Dev" drift) |
| Build to Dev | `POST /api/build` (with release notes) | `ci.yml` |
| Review & Compare | `POST /api/reviews` (`dev-vs-pd`, `saved-vs-dev`, or `custom` with `from_package_id`/`to_package_id`), `GET /api/reviews/latest`, `GET /api/reviews/{run_id}` | `review.yml` (`review` artifact: checklist, structural diff, side-by-side code) |
| Promote to PD | `POST /api/promote` | `cd.yml` (waits for the `production` reviewer in GitHub) |
| Restore | `POST /api/rollback`, `POST /api/history` | `rollback.yml`, `deployment-history.yml` (any catalog version) |
| Activity | ledger, `GET /api/runs` | all of the above |

The process list comes from a GitHub Actions run (1-3 minutes), so it is kept current
*ahead of time*: while the app runs, a background check every 10 minutes
(`services/refresher.py`) starts a refresh when the list is over 45 minutes old, and
does so as soon as the app starts. qco-boomi-cicd also refreshes it right after every
build, promotion and restore. So people open an already-fresh list; the header just
shows "Updated 12 min ago" (or "Updating from Boomi…"). The browser also keeps the last
data it saw and shows it immediately while the new data loads, so the app opens
populated. A banner appears only if the list is over 3 hours old (updating is failing).
**Update now** is still there for right after a change in Boomi.
Each process page lists its past reviews from the backend's `deployments/reviews.csv`.

`GET /api/diag/github` still exists for troubleshooting, but no page shows it.

Every dispatch sends the signed-in user's email as `requested_by`, which is
what the backend's ledger and tracking issue record. Runs themselves show
the GitHub App (`<app-name>[bot]`) as the actor. Approvals are not rebuilt
here: reviewers approve in GitHub (**Review deployments** on the run page).

Access is the app's Databricks permissions: only workspace users with
`CAN_USE` on the app can open it. (Optionally, an `ALLOWED_USERS` env var in
`app.yaml` narrows that further to specific emails.)

## Layout

```
databricks-app/
  app.yaml               Databricks Apps runtime config (env + secret resources)
  main.py                FastAPI app, error mapping, serves frontend/dist
  config.py              settings from env vars
  auth.py                X-Forwarded-Email identity (+ optional ALLOWED_USERS)
  services/github_app.py GitHub App JWT -> ~1h installation token, cached
  services/github.py     dispatch workflows, read runs and ledger CSVs
  routers/               /health, /api/me, /api/diag, /api/build ... /api/runs,
                         catalog.py: /api/processes, /api/reviews
  tests/                 pytest, GitHub faked (no network)
  frontend/              Vite + React + TypeScript + Tailwind
.github/workflows/
  deploy-databricks-app.yml  build SPA, import, create/update the app, deploy
  provision-secrets.yml      write the GitHub App creds to a secret scope
  start-databricks-app.yml   weekdays: start 09:45 IST, stop 18:00 IST (+ on demand); starts the compute if off, then the app
  .github/scripts/ensure-app-compute.sh   shared by the start and deploy workflows: start compute, wait, retry, report why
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
   - Variable: `DATABRICKS_HOST` (workspace URL only, e.g.
     `https://dbc-xxxx.cloud.databricks.com`).
4. Run **Provision Databricks Secrets**, then **Deploy Databricks App**
   (Actions tab). Open the printed URL; `/api/diag/github` on it says
   whether the app can reach GitHub.
5. In qco-boomi-cicd, run **List Boomi Processes** once (or click
   **Refresh list** in the app) so the process dropdown has data.
6. In Databricks, give other users `CAN_USE` on the app (Compute → Apps →
   qco-boomi-ui → Permissions).

**Free Edition caveats (unverified):** outbound internet from apps may be
restricted. If `/api/diag/github` shows a connection error to `api.github.com`,
that's the blocker, not a code bug. Free Edition also limits app count and
stops idle apps; the first request after idling is slow.

## Local development

Backend (port 8000):

```bash
cd databricks-app
python -m venv .venv && .venv\Scripts\activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
set LOCAL_DEV_USER=you@example.com                   # bash: export ...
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
