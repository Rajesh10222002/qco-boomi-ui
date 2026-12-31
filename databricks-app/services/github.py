"""The only things this app does with GitHub: dispatch the backend repo's
workflows and read back their runs, the deployment ledger, and the JSON
artifacts some workflows upload (process catalog, review results).

Boomi is never called from here — the backend workflows do that.
"""

from __future__ import annotations

import csv
import io
import json
import time
import zipfile
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import httpx

from config import Settings
from services.github_app import API, get_token

# Workflows the UI may dispatch or list, by file name in qco-boomi-cicd.
WORKFLOWS = {
    "ci.yml": "Build & Deploy to Dev",
    "cd.yml": "CD - Promote",
    "rollback.yml": "Rollback",
    "deployment-history.yml": "Deployment History",
    "list-processes.yml": "List Boomi Processes",
    "review.yml": "Review Process",
}

_MAX_ARTIFACT_BYTES = 20 * 1024 * 1024

_TIMEOUT = 20.0


class GitHubError(RuntimeError):
    def __init__(self, status: int, detail: str) -> None:
        super().__init__(detail)
        self.status = status
        self.detail = detail


def _transform_run(run: dict[str, Any]) -> dict[str, Any]:
    path = run.get("path") or ""
    return {
        "id": run.get("id"),
        "run_number": run.get("run_number"),
        "workflow": path.rsplit("/", 1)[-1],
        "name": run.get("name"),
        "title": run.get("display_title"),
        "status": run.get("status"),
        "conclusion": run.get("conclusion"),
        "actor": (run.get("actor") or {}).get("login"),
        "created_at": run.get("created_at"),
        "updated_at": run.get("updated_at"),
        "html_url": run.get("html_url"),
    }


class GitHub:
    def __init__(self, settings: Settings, http: httpx.Client | None = None,
                 token_fn: Callable[[Settings, httpx.Client], str] = get_token,
                 sleep: Callable[[float], None] = time.sleep) -> None:
        self.s = settings
        self.http = http or httpx.Client(timeout=_TIMEOUT)
        self._token_fn = token_fn
        self._sleep = sleep

    # ------------------------------------------------------------------ plumbing
    def _request(self, method: str, path: str, *, accept: str = "application/vnd.github+json", **kw) -> httpx.Response:
        headers = {
            "Authorization": f"Bearer {self._token_fn(self.s, self.http)}",
            "Accept": accept,
            "X-GitHub-Api-Version": "2022-11-28",
        }
        r = self.http.request(method, f"{API}{path}", headers=headers, **kw)
        if r.status_code >= 400:
            try:
                msg = r.json().get("message") or r.text
            except ValueError:
                msg = r.text
            raise GitHubError(r.status_code, f"GitHub {method} {path} failed (HTTP {r.status_code}): {msg[:300]}")
        return r

    @property
    def _repo(self) -> str:
        return f"/repos/{self.s.repo_full_name}"

    def actions_url(self, workflow: str) -> str:
        return f"https://github.com/{self.s.repo_full_name}/actions/workflows/{workflow}"

    # ------------------------------------------------------------------ dispatch
    def dispatch(self, workflow: str, inputs: dict[str, str]) -> dict[str, Any]:
        """Start a workflow run. Returns its id/url when GitHub (or a short
        search of recent runs) can identify it; id is None otherwise."""
        if workflow not in WORKFLOWS:
            raise ValueError(f"unknown workflow {workflow}")
        started = datetime.now(timezone.utc) - timedelta(seconds=5)
        r = self._request(
            "POST",
            f"{self._repo}/actions/workflows/{workflow}/dispatches",
            json={"ref": self.s.github_ref, "inputs": inputs, "return_run_details": True},
        )
        run_id = run_url = None
        if r.status_code == 200 and r.content:
            body = r.json()
            run_id = body.get("workflow_run_id")
            run_url = body.get("html_url")
        if run_id is None:
            run_id, run_url = self._find_new_run(workflow, started)
        return {"workflow": workflow, "run_id": run_id, "run_url": run_url, "actions_url": self.actions_url(workflow)}

    def _find_new_run(self, workflow: str, since: datetime) -> tuple:
        """Older API behaviour (204, no run id): look for the run we just
        started. Best effort — two dispatches within seconds can't be told
        apart, so the caller still gets the workflow's Actions page."""
        for _ in range(5):
            self._sleep(2)
            runs = self.list_runs(workflow, per_page=5, created_after=since)
            if runs:
                return runs[0]["id"], runs[0]["html_url"]
        return None, None

    # ------------------------------------------------------------------ read
    def list_runs(self, workflow: str | None = None, per_page: int = 20,
                  created_after: datetime | None = None, event: str | None = "workflow_dispatch") -> list[dict[str, Any]]:
        """Recent runs. event=None includes runs started by a schedule or another workflow."""
        params: dict[str, Any] = {"per_page": max(1, min(per_page, 100))}
        if event:
            params["event"] = event
        if created_after:
            params["created"] = ">=" + created_after.strftime("%Y-%m-%dT%H:%M:%SZ")
        path = f"{self._repo}/actions/workflows/{workflow}/runs" if workflow else f"{self._repo}/actions/runs"
        runs = self._request("GET", path, params=params).json().get("workflow_runs", [])
        out = [_transform_run(r) for r in runs]
        return [r for r in out if r["workflow"] in WORKFLOWS]

    def get_run(self, run_id: int) -> dict[str, Any]:
        run = _transform_run(self._request("GET", f"{self._repo}/actions/runs/{run_id}").json())
        jobs = self._request("GET", f"{self._repo}/actions/runs/{run_id}/jobs").json().get("jobs", [])
        run["jobs"] = [
            {"name": j.get("name"), "status": j.get("status"), "conclusion": j.get("conclusion"),
             "html_url": j.get("html_url")}
            for j in jobs
        ]
        # A run waiting on the production Environment's reviewers.
        run["waiting_for_approval"] = run["status"] == "waiting"
        return run

    def read_csv(self, path: str) -> list[dict[str, str]]:
        """A CSV from the backend repo's default ref, e.g. deployments/current.csv."""
        try:
            r = self._request("GET", f"{self._repo}/contents/{path}", accept="application/vnd.github.raw+json",
                              params={"ref": self.s.github_ref})
        except GitHubError as e:
            if e.status == 404:
                return []
            raise
        return list(csv.DictReader(io.StringIO(r.text)))

    def repo_info(self) -> dict[str, Any]:
        repo = self._request("GET", self._repo).json()
        wfs = self._request("GET", f"{self._repo}/actions/workflows").json().get("workflows", [])
        return {
            "full_name": repo.get("full_name"),
            "private": repo.get("private"),
            "default_branch": repo.get("default_branch"),
            "workflows": sorted(w.get("path", "").rsplit("/", 1)[-1] for w in wfs),
        }

    # ------------------------------------------------------------------ artifacts
    def latest_artifact(self, name: str) -> dict[str, Any] | None:
        """Newest unexpired artifact with this name across the repo."""
        arts = self._request("GET", f"{self._repo}/actions/artifacts",
                             params={"name": name, "per_page": 10}).json().get("artifacts", [])
        arts = [a for a in arts if not a.get("expired")]
        arts.sort(key=lambda a: a.get("created_at") or "", reverse=True)
        return arts[0] if arts else None

    def run_artifact(self, run_id: int, name: str) -> dict[str, Any] | None:
        arts = self._request("GET", f"{self._repo}/actions/runs/{run_id}/artifacts",
                             params={"name": name}).json().get("artifacts", [])
        arts = [a for a in arts if not a.get("expired")]
        return arts[0] if arts else None

    def artifact_json(self, artifact: dict[str, Any], filename: str) -> Any:
        """Download an artifact zip and parse one JSON file from it.

        GitHub answers the download with a redirect to its blob storage; that
        hop is fetched separately so the GitHub token is never sent there."""
        r = self._request("GET", f"{self._repo}/actions/artifacts/{artifact['id']}/zip",
                          follow_redirects=False)
        if r.status_code in (301, 302, 303, 307, 308):
            r = self.http.get(r.headers["location"], timeout=60.0)
            if r.status_code >= 400:
                raise GitHubError(r.status_code, f"Downloading artifact '{artifact.get('name')}' failed (HTTP {r.status_code}).")
        if len(r.content) > _MAX_ARTIFACT_BYTES:
            raise GitHubError(502, f"Artifact '{artifact.get('name')}' is unexpectedly large.")
        with zipfile.ZipFile(io.BytesIO(r.content)) as z:
            member = next((n for n in z.namelist() if n.rsplit("/", 1)[-1] == filename), None)
            if member is None:
                raise GitHubError(502, f"Artifact '{artifact.get('name')}' has no {filename}.")
            return json.loads(z.read(member).decode("utf-8"))
