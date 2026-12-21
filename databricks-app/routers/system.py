"""Health, identity, and the GitHub connectivity check."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from auth import User, current_user, require_user
from config import get_settings
from deps import get_github
from services.github import GitHub
from services.github_app import GitHubAuthError
from services.github import GitHubError

router = APIRouter(tags=["system"])


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/api/me")
def me(user: User = Depends(current_user)):
    allowed = get_settings().allowed_users
    return {"email": user.email, "name": user.name, "allowed": bool(allowed) and user.email in allowed}


@router.get("/api/diag/github")
def diag_github(user: User = Depends(require_user), gh: GitHub = Depends(get_github)):
    """Can this app reach api.github.com and the backend repo? The first
    thing to check on Databricks Free Edition, where outbound internet from
    apps may be restricted."""
    s = get_settings()
    out = {"repo": s.repo_full_name, "ref": s.github_ref, "credentials": s.credential_kind,
           "ok": False, "error": None, "repo_info": None}
    try:
        out["repo_info"] = gh.repo_info()
        out["ok"] = True
    except (GitHubAuthError, GitHubError) as e:
        out["error"] = str(e)
    except Exception as e:  # network blocked, DNS, TLS ... — exactly what this endpoint is for
        out["error"] = f"{type(e).__name__}: {e}"
    return out
