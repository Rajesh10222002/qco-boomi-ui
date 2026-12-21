"""Who is calling, and are they allowed to.

Databricks Apps puts the app behind workspace SSO: only users with CAN_USE on
the app reach it, and the signed-in user arrives in X-Forwarded-* headers.
That Databricks permission is the access control. A request without the SSO
header is rejected (except LOCAL_DEV_USER in local development).

ALLOWED_USERS is an optional extra filter: when set, only those emails pass;
when empty, every signed-in Databricks user with CAN_USE does.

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
    if allowed and user.email not in allowed:
        raise HTTPException(status_code=403, detail=f"{user.email} is not on this app's allowed-users list.")
    return user
