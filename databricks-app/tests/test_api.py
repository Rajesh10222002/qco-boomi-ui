"""API tests with GitHub faked out — no network, no credentials."""

from __future__ import annotations

import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import deps  # noqa: E402
from config import get_settings  # noqa: E402
from main import app  # noqa: E402
from services.github import GitHub  # noqa: E402

USER = {"X-Forwarded-Email": "Rajesh@Example.com"}
RUN = {"id": 42, "run_number": 7, "path": ".github/workflows/ci.yml", "name": "Build & Deploy to Dev",
       "display_title": "Build", "status": "queued", "conclusion": None, "actor": {"login": "app[bot]"},
       "created_at": "2026-12-21T10:00:00Z", "updated_at": "2026-12-21T10:00:00Z",
       "html_url": "https://github.com/o/r/actions/runs/42"}
CURRENT = "process_name,component_id,environment,package_id,version,deployed_at,deployed_by,run_url\nB,c,prod,p2,v2,t,u,x\nA,c,dev,p1,v1,t,u,x\n"


class FakeGitHub:
    """Records requests; answers like api.github.com."""

    def __init__(self, dispatch_status=200):
        self.calls = []
        self.dispatch_status = dispatch_status

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request)
        p = request.url.path
        if p.endswith("/dispatches"):
            if self.dispatch_status == 204:
                return httpx.Response(204)
            return httpx.Response(200, json={"workflow_run_id": 42, "html_url": RUN["html_url"]})
        if p.endswith("/runs"):
            return httpx.Response(200, json={"workflow_runs": [RUN]})
        if p.endswith("/contents/deployments/current.csv"):
            return httpx.Response(200, text=CURRENT)
        if p.endswith("/contents/deployments/ledger.csv"):
            return httpx.Response(404, json={"message": "Not Found"})
        return httpx.Response(404, json={"message": "Not Found"})


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("ALLOWED_USERS", "rajesh@example.com, other@example.com")
    monkeypatch.setenv("GITHUB_OWNER", "o")
    monkeypatch.setenv("GITHUB_REPO", "r")
    monkeypatch.delenv("LOCAL_DEV_USER", raising=False)
    monkeypatch.setenv("DISABLE_BACKGROUND_REFRESH", "1")
    # GitHub Actions runners set GITHUB_REF (refs/heads/main), which config reads too.
    monkeypatch.delenv("GITHUB_REF", raising=False)


def make_client(fake: FakeGitHub) -> TestClient:
    http = httpx.Client(transport=httpx.MockTransport(fake.handler))
    app.dependency_overrides[deps.get_github] = lambda: GitHub(
        get_settings(), http=http, token_fn=lambda s, h: "t0ken", sleep=lambda _: None)
    return TestClient(app)


@pytest.fixture(autouse=True)
def _reset():
    yield
    app.dependency_overrides.clear()


def dispatch_body(fake):
    import json
    req = next(c for c in fake.calls if c.url.path.endswith("/dispatches"))
    return req.url.path, json.loads(req.content)


def test_health_needs_no_auth():
    assert TestClient(app).get("/health").json() == {"status": "ok"}


def test_no_sso_header_is_401(env):
    assert make_client(FakeGitHub()).get("/api/runs").status_code == 401


def test_user_not_allowed_is_403(env):
    r = make_client(FakeGitHub()).get("/api/runs", headers={"X-Forwarded-Email": "stranger@example.com"})
    assert r.status_code == 403


def test_no_allowlist_lets_any_sso_user_in_but_not_anonymous(env, monkeypatch):
    monkeypatch.delenv("ALLOWED_USERS", raising=False)
    c = make_client(FakeGitHub())
    r = c.get("/api/runs", headers={"X-Forwarded-Email": "anyone@example.com"})
    assert r.status_code == 200
    assert c.get("/api/me", headers={"X-Forwarded-Email": "anyone@example.com"}).json()["allowed"] is True
    assert c.get("/api/runs").status_code == 401


def test_build_dispatches_ci_with_sso_user_as_requested_by(env):
    fake = FakeGitHub()
    r = make_client(fake).post("/api/build", headers=USER, json={
        "process_name": " Salesforce Account to Database Prospect ", "version": "v1.0",
        "requested_by": "someone-else"})
    assert r.status_code == 200, r.text
    assert r.json()["run_id"] == 42
    path, body = dispatch_body(fake)
    assert path == "/repos/o/r/actions/workflows/ci.yml/dispatches"
    assert body["ref"] == "main"
    assert body["inputs"] == {"process_name": "Salesforce Account to Database Prospect", "version": "v1.0",
                              "component_id": "", "comment": "", "requested_by": "rajesh@example.com"}
    assert fake.calls[0].headers["Authorization"] == "Bearer t0ken"


def test_dispatch_without_run_details_finds_run(env):
    fake = FakeGitHub(dispatch_status=204)
    r = make_client(fake).post("/api/promote", headers=USER, json={"process_name": "A"})
    assert r.status_code == 200, r.text
    assert r.json()["run_id"] == 42
    assert dispatch_body(fake)[1]["inputs"] == {"process_name": "A", "requested_by": "rajesh@example.com"}


@pytest.mark.parametrize("name", ['a"; rm -rf /', "x`id`", "$(whoami)", "a\nb", ""])
def test_shell_breaking_process_names_rejected(env, name):
    fake = FakeGitHub()
    assert make_client(fake).post("/api/promote", headers=USER, json={"process_name": name}).status_code == 422
    assert not fake.calls


def test_rollback_validates_package_id_and_env(env):
    c = make_client(FakeGitHub())
    ok = {"environment": "prod", "process_name": "A", "package_id": "3077F051-9936-498A-BCF1-E9D0309DFD2F"}
    assert c.post("/api/rollback", headers=USER, json=ok).status_code == 200
    assert c.post("/api/rollback", headers=USER, json={**ok, "package_id": "nope"}).status_code == 422
    assert c.post("/api/rollback", headers=USER, json={**ok, "environment": "qa"}).status_code == 422


def test_current_deployments_sorted_and_missing_ledger_is_empty(env):
    c = make_client(FakeGitHub())
    rows = c.get("/api/deployments/current", headers=USER).json()["rows"]
    assert [r["process_name"] for r in rows] == ["A", "B"]
    assert c.get("/api/deployments/ledger", headers=USER).json() == {"rows": []}


def test_runs_rejects_unknown_workflow(env):
    assert make_client(FakeGitHub()).get("/api/runs?workflow=evil.yml", headers=USER).status_code == 400


def test_missing_credentials_is_503(env, monkeypatch):
    for k in ("GH_APP_CLIENT_ID", "GH_APP_PRIVATE_KEY", "GH_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    http = httpx.Client(transport=httpx.MockTransport(FakeGitHub().handler))
    app.dependency_overrides[deps.get_github] = lambda: GitHub(get_settings(), http=http)
    r = TestClient(app).get("/api/runs", headers=USER)
    assert r.status_code == 503
    assert "No GitHub credentials" in r.json()["detail"]


def test_app_jwt_flow_with_real_key(env, monkeypatch):
    """Mint a token through the GitHub App flow against a fake GitHub."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    import jwt as pyjwt
    from services import github_app

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                            serialization.NoEncryption()).decode()
    monkeypatch.setenv("GH_APP_CLIENT_ID", "Iv23test")
    monkeypatch.setenv("GH_APP_PRIVATE_KEY", pem.replace("\n", "\\n"))  # single-line secret form
    seen = []

    def handler(req: httpx.Request):
        seen.append(req.url.path)
        claims = pyjwt.decode(req.headers["Authorization"].split()[1], key.public_key(), algorithms=["RS256"])
        assert claims["iss"] == "Iv23test"
        if req.url.path == "/repos/o/r/installation":
            return httpx.Response(200, json={"id": 99})
        return httpx.Response(201, json={"token": "ghs_x", "expires_at": "2099-01-01T00:00:00Z"})

    github_app._cache = github_app._AppTokenCache()
    http = httpx.Client(transport=httpx.MockTransport(handler))
    s = get_settings()
    assert github_app.get_token(s, http) == "ghs_x"
    assert github_app.get_token(s, http) == "ghs_x"  # cached
    assert seen == ["/repos/o/r/installation", "/app/installations/99/access_tokens"]


def _rsa_pem(fmt):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return key, key.private_bytes(serialization.Encoding.PEM, fmt, serialization.NoEncryption()).decode()


@pytest.mark.parametrize("mangle", [
    lambda p: p,                                   # as downloaded
    lambda p: p.replace("\n", "\r\n"),             # Windows line endings
    lambda p: p.replace("\n", "\\n"),              # literal \n (single-line secret)
    lambda p: p.replace("\n", " "),                # newlines turned into spaces
    lambda p: "  " + p.replace("\n", "") + "  ",   # no line breaks at all
    lambda p: '"' + p + '"',                       # pasted with quotes
])
@pytest.mark.parametrize("fmt", ["pkcs1", "pkcs8"])
def test_mangled_private_keys_still_sign(monkeypatch, mangle, fmt):
    """GitHub downloads PKCS#1 ('BEGIN RSA PRIVATE KEY'); both forms must work."""
    from cryptography.hazmat.primitives import serialization
    import jwt as pyjwt
    from services import github_app

    f = serialization.PrivateFormat.TraditionalOpenSSL if fmt == "pkcs1" else serialization.PrivateFormat.PKCS8
    key, pem = _rsa_pem(f)
    monkeypatch.setenv("GH_APP_CLIENT_ID", "Iv23test")
    monkeypatch.setenv("GH_APP_PRIVATE_KEY", mangle(pem))
    token = github_app._app_jwt(get_settings())
    assert pyjwt.decode(token, key.public_key(), algorithms=["RS256"])["iss"] == "Iv23test"


@pytest.mark.parametrize("value, hint", [
    ("SHA256:abc123fingerprint=", "no '-----BEGIN"),
    ("Iv23liABCDEF", "no '-----BEGIN"),
    ("-----BEGIN RSA PRIVATE KEY-----\nnot-base64!!\n-----END RSA PRIVATE KEY-----", "PEM block 'RSA PRIVATE KEY'"),
])
def test_bad_private_key_error_says_what_was_received(monkeypatch, value, hint):
    from services import github_app
    monkeypatch.setenv("GH_APP_CLIENT_ID", "Iv23test")
    monkeypatch.setenv("GH_APP_PRIVATE_KEY", value)
    with pytest.raises(github_app.GitHubAuthError) as e:
        github_app._app_jwt(get_settings())
    assert hint in str(e.value)
    assert "abc123" not in str(e.value) and "not-base64" not in str(e.value)  # never echo key material


# ---------------------------------------------------------------- artifacts (catalog + reviews)
def _zip(filename, obj):
    import io as _io, json as _json, zipfile as _zf
    buf = _io.BytesIO()
    with _zf.ZipFile(buf, "w") as z:
        z.writestr(filename, _json.dumps(obj))
    return buf.getvalue()


class ArtifactGitHub(FakeGitHub):
    CATALOG = {"generated_at": "2026-12-21T02:17:00+00:00",
               "components": [{"name": "Proc A", "componentId": "c1", "latestPackageId": ""}]}
    REVIEW = {"process_name": "Proc A", "compare": "dev-vs-pd",
              "checklist": {"counts": {"passed": 10, "failed": 1, "review": 1, "total": 12}, "results": []},
              "diff": {"available": True, "changes": [{"kind": "added", "path": "p", "detail": "added", "text": "p: added"}]}}
    REVIEW_RUN = {**RUN, "id": 77, "path": ".github/workflows/review.yml", "status": "completed",
                  "conclusion": "success", "display_title": "Review · Proc A · dev-vs-pd · by rajesh@example.com"}

    def handler(self, request):
        self.calls.append(request)
        p = request.url.path
        if request.url.host == "blob.example.net":
            body = _zip("process_catalog.json", self.CATALOG) if "catalog" in p else _zip("review.json", self.REVIEW)
            return httpx.Response(200, content=body)
        if p == "/repos/o/r/actions/artifacts":
            return httpx.Response(200, json={"artifacts": [
                {"id": 5, "name": "process-catalog", "expired": True, "created_at": "2026-12-22"},
                {"id": 6, "name": "process-catalog", "expired": False, "created_at": "2026-12-21"}]})
        if p == "/repos/o/r/actions/runs/77/artifacts":
            return httpx.Response(200, json={"artifacts": [{"id": 9, "name": "review", "expired": False}]})
        if p == "/repos/o/r/actions/artifacts/6/zip":
            return httpx.Response(302, headers={"location": "https://blob.example.net/catalog.zip"})
        if p == "/repos/o/r/actions/artifacts/9/zip":
            return httpx.Response(302, headers={"location": "https://blob.example.net/review.zip"})
        if p == "/repos/o/r/actions/workflows/review.yml/runs":
            return httpx.Response(200, json={"workflow_runs": [self.REVIEW_RUN]})
        if p == "/repos/o/r/actions/runs/77":
            return httpx.Response(200, json=self.REVIEW_RUN)
        if p == "/repos/o/r/actions/runs/77/jobs":
            return httpx.Response(200, json={"jobs": []})
        return super().handler(request)


def test_process_catalog_from_latest_unexpired_artifact_without_leaking_token(env):
    from routers import catalog
    catalog._catalog_cache.update(at=0.0, value=None)
    fake = ArtifactGitHub()
    r = make_client(fake).get("/api/processes", headers=USER)
    assert r.status_code == 200, r.text
    assert r.json() == {"components": ArtifactGitHub.CATALOG["components"], "generated_at": "2026-12-21T02:17:00+00:00"}
    blob = [c for c in fake.calls if c.url.host == "blob.example.net"]
    assert len(blob) == 1 and "authorization" not in blob[0].headers


def test_no_catalog_yet_is_empty_list(env, monkeypatch):
    from routers import catalog
    catalog._catalog_cache.update(at=0.0, value=None)
    fake = ArtifactGitHub()
    monkeypatch.setattr(fake, "handler", lambda req: httpx.Response(200, json={"artifacts": []}))
    assert make_client(fake).get("/api/processes", headers=USER).json() == {"components": [], "generated_at": None}


def test_start_review_dispatches_with_sso_user(env):
    fake = FakeGitHub()
    r = make_client(fake).post("/api/reviews", headers=USER, json={"process_name": "Proc A", "compare": "latest-vs-dev"})
    assert r.status_code == 200, r.text
    path, body = dispatch_body(fake)
    assert path.endswith("/review.yml/dispatches")
    assert body["inputs"] == {"process_name": "Proc A", "compare": "latest-vs-dev", "requested_by": "rajesh@example.com"}


def test_start_review_passes_component_id(env):
    fake = FakeGitHub()
    r = make_client(fake).post("/api/reviews", headers=USER,
                               json={"process_name": "Proc A", "component_id": "0ab8f3bf-55bf-4cea-9042-79c057ced756"})
    assert r.status_code == 200, r.text
    assert dispatch_body(fake)[1]["inputs"]["component_id"] == "0ab8f3bf-55bf-4cea-9042-79c057ced756"
    bad = make_client(FakeGitHub()).post("/api/reviews", headers=USER,
                                         json={"process_name": "Proc A", "component_id": "x; rm -rf /"})
    assert bad.status_code == 422


def test_latest_review_matches_title_and_returns_artifact(env):
    c = make_client(ArtifactGitHub())
    r = c.get("/api/reviews/latest?process_name=proc a&compare=dev-vs-pd", headers=USER).json()
    assert r["run"]["id"] == 77 and r["review"]["checklist"]["counts"]["failed"] == 1
    assert c.get("/api/reviews/latest?process_name=Other&compare=dev-vs-pd", headers=USER).json() == {"run": None, "review": None}
    assert c.get("/api/reviews/77", headers=USER).json()["review"]["diff"]["changes"][0]["kind"] == "added"


def test_custom_review_passes_both_versions_and_needs_from(env):
    a, b = "0ab8f3bf-55bf-4cea-9042-79c057ced756", "9A5AA3C8-7538-4FCA-834E-222EBDCF263F"
    fake = FakeGitHub()
    r = make_client(fake).post("/api/reviews", headers=USER,
                               json={"process_name": "Proc A", "compare": "custom", "from_package_id": a, "to_package_id": b})
    assert r.status_code == 200, r.text
    inputs = dispatch_body(fake)[1]["inputs"]
    assert inputs["compare"] == "custom" and inputs["from_package_id"] == a and inputs["to_package_id"] == b.lower()
    # "to" may be left out (= latest saved version); "from" may not.
    fake2 = FakeGitHub()
    assert make_client(fake2).post("/api/reviews", headers=USER,
                                   json={"process_name": "Proc A", "compare": "custom", "from_package_id": a}).status_code == 200
    assert dispatch_body(fake2)[1]["inputs"]["to_package_id"] == ""
    fake3 = FakeGitHub()
    assert make_client(fake3).post("/api/reviews", headers=USER, json={"process_name": "Proc A", "compare": "custom"}).status_code == 422
    assert not fake3.calls
    assert make_client(FakeGitHub()).post("/api/reviews", headers=USER, json={
        "process_name": "Proc A", "compare": "custom", "from_package_id": "not-a-package"}).status_code == 422


def test_build_release_notes_allow_line_breaks_but_not_shell_characters(env):
    fake = FakeGitHub()
    r = make_client(fake).post("/api/build", headers=USER, json={
        "process_name": "Proc A", "version": "v1.2", "comment": 'Line one\n- "Upsert" instead of insert'})
    assert r.status_code == 200, r.text
    assert dispatch_body(fake)[1]["inputs"]["comment"] == 'Line one\n- "Upsert" instead of insert'
    for bad in ("costs $5", "use `x`", "a\\b"):
        assert make_client(FakeGitHub()).post("/api/build", headers=USER, json={
            "process_name": "Proc A", "version": "v1.2", "comment": bad}).status_code == 422


class AutoGitHub(FakeGitHub):
    """list-processes.yml runs are whatever the test sets; reviews.csv has two processes."""

    def __init__(self, lp_runs=()):
        super().__init__()
        self.lp_runs = list(lp_runs)

    def handler(self, request):
        p = request.url.path
        if p == "/repos/o/r/actions/workflows/list-processes.yml/runs" and request.method == "GET":
            self.calls.append(request)
            return httpx.Response(200, json={"workflow_runs": self.lp_runs})
        if p.endswith("/contents/deployments/reviews.csv"):
            self.calls.append(request)
            return httpx.Response(200, text=(
                "timestamp,process_name,compare,status,checklist_passed,checklist_total,run_url\n"
                "2026-12-20T10:00:00+00:00,Proc A,dev-vs-pd,ok,9,12,u1\n"
                "2026-12-21T10:00:00+00:00,Other,dev-vs-pd,ok,1,12,u2\n"
                "2026-12-22T10:00:00+00:00,proc a,custom,ok,10,12,u3\n"))
        return super().handler(request)


def _set_catalog(generated_at, components=None):
    import time
    from routers import catalog
    catalog._catalog_cache.update(at=time.time(), value={
        "components": components if components is not None else [{"name": "A", "packages": []}],
        "generated_at": generated_at})
    catalog._last_auto["at"] = 0.0


def _ago(seconds):
    from datetime import datetime, timedelta, timezone
    return (datetime.now(timezone.utc) - timedelta(seconds=seconds)).isoformat(timespec="seconds")


def test_auto_refresh_skips_a_fresh_list(env):
    _set_catalog(_ago(600))
    fake = AutoGitHub()
    assert make_client(fake).post("/api/processes/auto-refresh", headers=USER).json() == {"started": False, "reason": "fresh"}
    assert not any(c.url.path.endswith("/dispatches") for c in fake.calls)


def test_auto_refresh_starts_once_for_a_stale_list(env):
    _set_catalog(_ago(2 * 3600))
    fake = AutoGitHub()
    c = make_client(fake)
    r = c.post("/api/processes/auto-refresh", headers=USER).json()
    assert r["started"] is True and r["run_id"] == 42
    assert dispatch_body(fake)[0].endswith("/list-processes.yml/dispatches")
    # A second visitor right after doesn't start another run.
    _set_catalog(_ago(2 * 3600))
    from routers import catalog
    catalog._last_auto["at"] = __import__("time").time()
    assert c.post("/api/processes/auto-refresh", headers=USER).json()["reason"] == "recently-started"


def test_auto_refresh_waits_for_a_running_refresh_and_old_format_counts_as_stale(env):
    _set_catalog(_ago(60), components=[{"name": "A"}])  # old format: no "packages"
    running = {**RUN, "path": ".github/workflows/list-processes.yml", "status": "in_progress", "created_at": _ago(3600)}
    fake = AutoGitHub([running])
    assert make_client(fake).post("/api/processes/auto-refresh", headers=USER).json() == {"started": False, "reason": "running"}
    assert not any(c.url.path.endswith("/dispatches") for c in fake.calls)


def test_review_history_for_one_process_newest_first(env):
    rows = make_client(AutoGitHub()).get("/api/reviews/history?process_name=Proc A", headers=USER).json()
    assert [r["run_url"] for r in rows] == ["u3", "u1"]


def test_restore_in_pd_only_takes_a_version_that_was_live_there(env):
    body = {"environment": "prod", "process_name": "A", "package_id": "1b2c3d4e-0000-0000-0000-000000000000"}
    fake = FakeGitHub()
    c = make_client(fake)
    r = c.post("/api/rollback", headers=USER, json={**body, "allow_undeployed": True})
    assert r.status_code == 422 and "promote it from Dev" in r.text
    assert not any(x.url.path.endswith("/dispatches") for x in fake.calls)
    assert c.post("/api/rollback", headers=USER, json=body).status_code == 200
    # Dev may still take a version it never ran.
    assert c.post("/api/rollback", headers=USER, json={**body, "environment": "dev", "allow_undeployed": True}).status_code == 200


def test_background_keep_fresh_starts_a_refresh_for_a_stale_list_and_sees_any_trigger(env):
    from routers import catalog
    _set_catalog(_ago(60))                      # cached copy looks fresh...
    fake = AutoGitHub()                         # ...but keep_fresh re-reads the artifact (the 2026-12-21 one: stale)
    gh = GitHub(get_settings(), http=httpx.Client(transport=httpx.MockTransport(ArtifactAuto(fake).handler)),
                token_fn=lambda s, h: "t0ken", sleep=lambda _: None)
    assert catalog.keep_fresh(gh)["started"] is True
    # A refresh that a finished build started (event=workflow_run) counts as "already running".
    catalog._last_auto["at"] = 0.0
    running = {**RUN, "path": ".github/workflows/list-processes.yml", "status": "in_progress",
               "event": "workflow_run", "created_at": _ago(3600)}
    fake2 = AutoGitHub([running])
    gh2 = GitHub(get_settings(), http=httpx.Client(transport=httpx.MockTransport(ArtifactAuto(fake2).handler)),
                 token_fn=lambda s, h: "t0ken", sleep=lambda _: None)
    assert catalog.keep_fresh(gh2) == {"started": False, "reason": "running"}
    runs_call = next(c for c in fake2.calls if c.url.path.endswith("/list-processes.yml/runs"))
    assert "event" not in dict(runs_call.url.params)


class ArtifactAuto:
    """AutoGitHub for the run/dispatch calls plus the stale catalog artifact from ArtifactGitHub."""

    def __init__(self, auto):
        self.auto, self.art = auto, ArtifactGitHub()

    def handler(self, request):
        p = request.url.path
        if request.url.host == "blob.example.net" or "/actions/artifacts" in p:
            return self.art.handler(request)
        return self.auto.handler(request)


def test_background_loop_runs_and_stops_and_can_be_disabled(monkeypatch):
    import threading
    from services import refresher
    calls = []
    done = threading.Event()

    def keep(gh):
        calls.append(gh)
        done.set()
        return {"started": False, "reason": "fresh"}

    monkeypatch.delenv("DISABLE_BACKGROUND_REFRESH", raising=False)
    stop = refresher.start(lambda: "gh", keep, interval=0.05, first_delay=0)
    assert done.wait(2) and calls[0] == "gh"
    stop.set()
    monkeypatch.setenv("DISABLE_BACKGROUND_REFRESH", "1")
    assert refresher.start(lambda: "gh", keep) is None
