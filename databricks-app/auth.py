"""Who is calling, and are they allowed to.

Databricks Apps puts the app behind workspace SSO and forwards the signed-in
user in X-Forwarded-* headers. On top of that (the app's own CAN_USE
permission), only emails listed in ALLOWED_USERS may use the API. The check
fails closed: an empty ALLOWED_USERS locks everyone out.

The email resolved here is what the backend workflows receive as
`requested_by` — it is never taken from the request body.
"""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request

from config import get_settings


@dataclass(frozen=True)
class User:
    email: str
    name: str


def current_user(request: Request) -> User:
    email = (request.headers.get("x-forwarded-email") or "").strip().lower()
    name = (
        request.headers.get("x-forwarded-preferred-username")
        or request.headers.get("x-forwarded-user")
        or email
    ).strip()
    if not email:
        dev = get_settings().local_dev_user
        if not dev:
            raise HTTPException(status_code=401, detail="Not signed in (no X-Forwarded-Email header).")
        email = name = dev
    return User(email=email, name=name or email)


def require_user(user: User = Depends(current_user)) -> User:
    allowed = get_settings().allowed_users
    if not allowed:
        raise HTTPException(status_code=403, detail="ALLOWED_USERS is not configured, so access is closed.")
    if user.email not in allowed:
        raise HTTPException(status_code=403, detail=f"{user.email} is not on this app's allowed-users list.")
    return user
