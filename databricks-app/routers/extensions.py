"""Preview of the environment-extension values a PD promotion would set.

Comes from qco-boomi-cicd's extensions-plan.yml, which uploads the
`extensions-plan` artifact (plan.json). The plan holds item and field names
only, never values.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from auth import User, require_user
from deps import get_github
from routers.actions import PROCESS_NAME
from services.github import GitHub

router = APIRouter(prefix="/api/extensions", tags=["extensions"])

WORKFLOW = "extensions-plan.yml"


class PlanRequest(BaseModel):
    process_name: str = Field(pattern=PROCESS_NAME)
    component_id: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9-]{1,64}$")


@router.post("/plan")
def start_plan(req: PlanRequest, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    inputs = {"process_name": req.process_name.strip(), "environment": "prod", "requested_by": user.email}
    if req.component_id:
        inputs["component_id"] = req.component_id
    return gh.dispatch(WORKFLOW, inputs)


def _plan_for_run(gh: GitHub, run: dict) -> dict:
    out = {"run": run, "plan": None}
    if run["status"] == "completed":
        art = gh.run_artifact(run["id"], "extensions-plan")
        if art is not None:
            out["plan"] = gh.artifact_json(art, "plan.json")
    return out


@router.get("/latest")
def latest_plan(process_name: str = Query(min_length=1), user: User = Depends(require_user),
                gh: GitHub = Depends(get_github)):
    """Most recent plan for this process (running or finished), matched on the
    run title extensions-plan.yml sets: "Extensions Plan · <process> · prod · by ..."."""
    prefix = f"Extensions Plan · {process_name.strip()} · prod ·".lower()
    for run in gh.list_runs(WORKFLOW, per_page=50):
        if (run.get("title") or "").lower().startswith(prefix):
            return _plan_for_run(gh, run)
    return {"run": None, "plan": None}


@router.get("/{run_id}")
def plan(run_id: int, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    run = gh.get_run(run_id)
    if run["workflow"] != WORKFLOW:
        raise HTTPException(status_code=404, detail="Not an extensions plan run.")
    return _plan_for_run(gh, run)
