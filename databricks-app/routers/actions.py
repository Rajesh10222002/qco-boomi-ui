"""Start backend workflows and follow their runs.

Every endpoint needs a signed-in Databricks user. The user's email is sent to the
backend as `requested_by`; the request body can't override it.

Inputs are validated here before they reach GitHub. The backend workflows
interpolate inputs straight into shell steps, so characters that could break
out of a quoted shell string (" ` $ \\ newlines) are rejected.
"""

from __future__ import annotations

from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from auth import User, require_user
from deps import get_github
from services.github import WORKFLOWS, GitHub

router = APIRouter(prefix="/api", tags=["actions"])

PROCESS_NAME = r'^[^"`$\\\r\n]{1,200}$'
UUID = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
Env = Literal["dev", "prod"]


class BuildRequest(BaseModel):
    process_name: str = Field(pattern=PROCESS_NAME)
    version: str = Field(pattern=r"^[A-Za-z0-9._-]{1,40}$", description="e.g. v1.1")
    component_id: Optional[str] = Field(default=None, pattern=UUID)
    # Release notes. ci.yml passes them only through env vars, so line breaks
    # and quotes are fine; backticks, $ and backslashes are still refused.
    comment: str = Field(default="", max_length=1000, pattern=r'^[^`$\\\r]*$')


class PromoteRequest(BaseModel):
    process_name: str = Field(pattern=PROCESS_NAME)


class RollbackRequest(BaseModel):
    environment: Env
    process_name: str = Field(pattern=PROCESS_NAME)
    package_id: str = Field(pattern=UUID)
    allow_undeployed: bool = False


class HistoryRequest(BaseModel):
    environment: Env
    process_name: str = Field(pattern=PROCESS_NAME)


def _start(gh: GitHub, workflow: str, inputs: dict) -> dict:
    return gh.dispatch(workflow, {k: str(v) for k, v in inputs.items() if v is not None})


@router.post("/build")
def build(req: BuildRequest, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    return _start(gh, "ci.yml", {
        "process_name": req.process_name.strip(),
        "version": req.version,
        "component_id": req.component_id or "",
        "comment": req.comment.strip(),
        "requested_by": user.email,
    })


@router.post("/promote")
def promote(req: PromoteRequest, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    return _start(gh, "cd.yml", {
        "process_name": req.process_name.strip(),
        "requested_by": user.email,
    })


@router.post("/rollback")
def rollback(req: RollbackRequest, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    # PD only takes back a version that has been live there; a new version goes
    # through Dev and a promotion (review + approval), not a restore.
    if req.environment == "prod" and req.allow_undeployed:
        raise HTTPException(status_code=422, detail=(
            "Only versions that have been live in PD can be restored there. "
            "To put a new version in PD, promote it from Dev."))
    return _start(gh, "rollback.yml", {
        "environment": req.environment,
        "process_name": req.process_name.strip(),
        "package_id": req.package_id.lower(),
        "allow_undeployed": "true" if req.allow_undeployed else "false",
        "requested_by": user.email,
    })


@router.post("/history")
def history(req: HistoryRequest, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    return _start(gh, "deployment-history.yml", {
        "environment": req.environment,
        "process_name": req.process_name.strip(),
    })


@router.post("/list-processes")
def list_processes(user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    return _start(gh, "list-processes.yml", {"component_type": "process"})


@router.get("/runs")
def runs(workflow: Optional[str] = Query(default=None), limit: int = Query(default=20, ge=1, le=100),
         user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    if workflow is not None and workflow not in WORKFLOWS:
        raise HTTPException(status_code=400, detail=f"Unknown workflow. Use one of: {', '.join(WORKFLOWS)}")
    return {"runs": gh.list_runs(workflow, per_page=limit)}


@router.get("/runs/{run_id}")
def run(run_id: int, user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    return gh.get_run(run_id)
