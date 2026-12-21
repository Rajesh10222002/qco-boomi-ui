"""FastAPI dependencies shared by the routers (overridden in tests)."""

from __future__ import annotations

import httpx

from config import get_settings
from services.github import GitHub

_http = httpx.Client(timeout=20.0)


def get_github() -> GitHub:
    return GitHub(get_settings(), http=_http)
