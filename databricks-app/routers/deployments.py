"""What's deployed where, read from the backend repo's ledger files
(deployments/current.csv and deployments/ledger.csv)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query

from auth import User, require_user
from deps import get_github
from services.github import GitHub

router = APIRouter(prefix="/api/deployments", tags=["deployments"])


@router.get("/current")
def current(user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    rows = gh.read_csv("deployments/current.csv")
    rows.sort(key=lambda r: (r.get("process_name", "").lower(), r.get("environment", "")))
    return {"rows": rows}


@router.get("/ledger")
def ledger(process_name: Optional[str] = None, environment: Optional[str] = None,
           limit: int = Query(default=50, ge=1, le=500),
           user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    rows = gh.read_csv("deployments/ledger.csv")
    if process_name:
        rows = [r for r in rows if r.get("process_name", "").lower() == process_name.strip().lower()]
    if environment:
        rows = [r for r in rows if r.get("environment") == environment]
    rows.sort(key=lambda r: r.get("timestamp", ""), reverse=True)
    return {"rows": rows[:limit]}
