"""Process catalog (for the process pickers) and pre-promotion reviews.

Both come from artifacts uploaded by qco-boomi-cicd workflows:
    process-catalog / process_catalog.json   list-processes.yml (daily + on demand)
    review          / review.json            review.yml (checklist + comparison)
"""

from __future__ import annotations

import threading
import time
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


@router.get("/processes")
def processes(fresh: bool = False, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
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


@router.post("/processes/refresh")
def refresh_processes(user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    with _cache_lock:
        _catalog_cache.update(at=0.0, value=None)
    return gh.dispatch("list-processes.yml", {"component_type": "process"})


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
