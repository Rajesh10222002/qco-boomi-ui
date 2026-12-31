"""Process catalog (for the process pickers) and pre-promotion reviews.

Both come from artifacts uploaded by qco-boomi-cicd workflows:
    process-catalog / process_catalog.json   list-processes.yml (daily + on demand)
    review          / review.json            review.yml (checklist + comparison)
Past reviews' summaries come from deployments/reviews.csv in that repo.
"""

from __future__ import annotations

import threading
import time
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from auth import User, require_user
from deps import get_github
from routers.actions import PROCESS_NAME
from services.github import GitHub

router = APIRouter(prefix="/api", tags=["catalog"])

Compare = Literal["dev-vs-pd", "latest-vs-dev", "custom"]
_UUID = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"

_cache_lock = threading.Lock()
_catalog_cache: dict = {"at": 0.0, "value": None}
_CATALOG_TTL = 60.0


def load_catalog(gh: GitHub, fresh: bool = False) -> dict:
    """The latest process-catalog artifact (cached for a minute)."""
    with _cache_lock:
        if not fresh and _catalog_cache["value"] is not None and time.time() - _catalog_cache["at"] < _CATALOG_TTL:
            return _catalog_cache["value"]
    art = gh.latest_artifact("process-catalog")
    if art is None:
        value = {"components": [], "generated_at": None}
    else:
        data = gh.artifact_json(art, "process_catalog.json")
        value = {"components": data.get("components", []), "generated_at": data.get("generated_at")}
    with _cache_lock:
        _catalog_cache.update(at=time.time(), value=value)
    return value


@router.get("/processes")
def processes(fresh: bool = False, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    return load_catalog(gh, fresh)


@router.post("/processes/refresh")
def refresh_processes(user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    with _cache_lock:
        _catalog_cache.update(at=0.0, value=None)
    return gh.dispatch("list-processes.yml", {"component_type": "process"})


# The list is refreshed (by the server itself while it runs, and when someone opens
# the app) once it is older than this, so people normally open an already-fresh list.
AUTO_REFRESH_AFTER = 2700.0
# Never start another list-processes run within this long of the last one,
# however many people open the app at once.
AUTO_REFRESH_COOLDOWN = 600.0
_ACTIVE = {"queued", "in_progress", "waiting", "requested", "pending"}
_auto_lock = threading.Lock()
_last_auto = {"at": 0.0}


def _age_seconds(stamp: Optional[str]) -> Optional[float]:
    if not stamp:
        return None
    try:
        t = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - t).total_seconds()


def maybe_refresh(gh: GitHub, fresh_read: bool = False) -> dict:
    """Start a refresh only if the list is older than AUTO_REFRESH_AFTER (or in the
    old format) and no refresh is running or was started in the last 10 minutes."""
    cat = load_catalog(gh, fresh=fresh_read)
    comps = cat.get("components") or []
    age = _age_seconds(cat.get("generated_at"))
    old_format = bool(comps) and all("packages" not in c for c in comps)
    if age is not None and age < AUTO_REFRESH_AFTER and not old_format:
        return {"started": False, "reason": "fresh"}
    with _auto_lock:
        now = time.time()
        if now - _last_auto["at"] < AUTO_REFRESH_COOLDOWN:
            return {"started": False, "reason": "recently-started"}
        # Any trigger counts: a refresh started by a schedule or by a finished build is a refresh too.
        for run in gh.list_runs("list-processes.yml", per_page=5, event=None):
            started = _age_seconds(run.get("created_at"))
            if run.get("status") in _ACTIVE or (started is not None and started < AUTO_REFRESH_COOLDOWN):
                return {"started": False, "reason": "running"}
        _last_auto["at"] = now
    try:
        with _cache_lock:
            _catalog_cache.update(at=0.0, value=None)
        result = gh.dispatch("list-processes.yml", {"component_type": "process"})
    except Exception:
        with _auto_lock:
            _last_auto["at"] = 0.0
        raise
    return {"started": True, **result}


@router.post("/processes/auto-refresh")
def auto_refresh_processes(user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    """Called when the app is opened: a refresh only if the list is already stale."""
    return maybe_refresh(gh)


def keep_fresh(gh: GitHub) -> dict:
    """What the server does by itself every few minutes while it runs: re-read the
    catalog (so the first page load is instant) and start a refresh if it's stale."""
    return maybe_refresh(gh, fresh_read=True)


class ReviewRequest(BaseModel):
    process_name: str = Field(pattern=PROCESS_NAME)
    compare: Compare = "dev-vs-pd"
    # From the process catalog; lets review.yml skip the name lookup (names
    # aren't unique in Boomi). Optional so a typed-in name still works.
    component_id: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9-]{1,64}$")
    # compare == "custom": any two versions. to_package_id blank = latest saved version.
    from_package_id: Optional[str] = Field(default=None, pattern=_UUID)
    to_package_id: Optional[str] = Field(default=None, pattern=_UUID)


@router.post("/reviews")
def start_review(req: ReviewRequest, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    inputs = {
        "process_name": req.process_name.strip(),
        "compare": req.compare,
        "requested_by": user.email,
    }
    if req.component_id:
        inputs["component_id"] = req.component_id
    if req.compare == "custom":
        if not req.from_package_id:
            raise HTTPException(status_code=422, detail="Choose the version to compare from.")
        inputs["from_package_id"] = req.from_package_id.lower()
        inputs["to_package_id"] = (req.to_package_id or "").lower()
    return gh.dispatch("review.yml", inputs)


def _review_for_run(gh: GitHub, run: dict) -> dict:
    out = {"run": run, "review": None}
    if run["status"] == "completed":
        art = gh.run_artifact(run["id"], "review")
        if art is not None:
            out["review"] = gh.artifact_json(art, "review.json")
    return out


@router.get("/reviews/history")
def review_history(process_name: str = Query(min_length=1), limit: int = Query(50, ge=1, le=500),
                   user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    """Summaries of past reviews of this process, newest first (deployments/reviews.csv)."""
    want = process_name.strip().lower()
    rows = [r for r in gh.read_csv("deployments/reviews.csv") if (r.get("process_name") or "").strip().lower() == want]
    rows.sort(key=lambda r: r.get("timestamp") or "", reverse=True)
    return rows[:limit]


@router.get("/reviews/latest")
def latest_review(process_name: str = Query(min_length=1), compare: Compare = "dev-vs-pd",
                  user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    """Most recent review of this process (running or finished), if any.
    Matched on the run title review.yml sets: "Review · <process> · <compare> · by ..."."""
    prefix = f"Review · {process_name.strip()} · {compare} ·".lower()
    for run in gh.list_runs("review.yml", per_page=50):
        if (run.get("title") or "").lower().startswith(prefix):
            return _review_for_run(gh, run)
    return {"run": None, "review": None}


@router.get("/reviews/{run_id}")
def review(run_id: int, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    run = gh.get_run(run_id)
    if run["workflow"] != "review.yml":
        raise HTTPException(status_code=404, detail="Not a review run.")
    return _review_for_run(gh, run)
