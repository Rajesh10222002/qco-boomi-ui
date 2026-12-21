"""GitHub credentials: short-lived GitHub App installation tokens.

Same approach as qco-incorta-ui: the app signs a JWT with the GitHub App's
private key, exchanges it for an installation token (valid ~1 hour) on the
backend repo, and caches it until 5 minutes before expiry. There is no
long-lived token in the deployed app, and runs it dispatches show up as
`<app-name>[bot]` (the real user goes in the `requested_by` input).

For local development only, GH_TOKEN (a fine-grained PAT) is used when the
App credentials are absent.

Token values never appear in logs, errors, or responses.
"""

from __future__ import annotations

import threading
import time
from datetime import datetime

import httpx
import jwt

from config import Settings, describe_key

API = "https://api.github.com"
_JWT_LIFETIME = 9 * 60          # GitHub allows 10 minutes; leave room for clock skew
_REFRESH_HEADROOM = 5 * 60      # renew this long before the token expires
_TIMEOUT = 15.0


class GitHubAuthError(RuntimeError):
    """No usable GitHub credential (missing, malformed, or App not installed)."""


class _AppTokenCache:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._key: tuple = ()
        self._installation_id: int | None = None
        self._token = ""
        self._expires_at = 0.0

    def get(self, s: Settings, http: httpx.Client) -> str:
        key = (s.gh_app_client_id, s.repo_full_name, hash(s.gh_app_private_key))
        with self._lock:
            if key != self._key:
                self._key, self._installation_id, self._token, self._expires_at = key, None, "", 0.0
            if self._token and time.time() < self._expires_at - _REFRESH_HEADROOM:
                return self._token
            app_jwt = _app_jwt(s)
            headers = {"Authorization": f"Bearer {app_jwt}", "Accept": "application/vnd.github+json"}
            if self._installation_id is None:
                r = http.get(f"{API}/repos/{s.repo_full_name}/installation", headers=headers, timeout=_TIMEOUT)
                if r.status_code != 200:
                    raise GitHubAuthError(
                        f"GitHub App is not installed on {s.repo_full_name} (HTTP {r.status_code})."
                    )
                self._installation_id = int(r.json()["id"])
            r = http.post(
                f"{API}/app/installations/{self._installation_id}/access_tokens", headers=headers, timeout=_TIMEOUT
            )
            if r.status_code != 201:
                self._installation_id = None
                raise GitHubAuthError(f"Could not mint an installation token (HTTP {r.status_code}).")
            body = r.json()
            self._token = body["token"]
            self._expires_at = datetime.fromisoformat(body["expires_at"].replace("Z", "+00:00")).timestamp()
            return self._token


def _app_jwt(s: Settings) -> str:
    now = int(time.time())
    try:
        return jwt.encode(
            {"iat": now - 60, "exp": now + _JWT_LIFETIME, "iss": s.gh_app_client_id},
            s.gh_app_private_key,
            algorithm="RS256",
        )
    except Exception as exc:  # malformed PEM etc. — don't echo the key
        raise GitHubAuthError(
            f"Could not sign the GitHub App JWT ({type(exc).__name__}). "
            f"GH_APP_PRIVATE_KEY looks like: {describe_key(s.gh_app_private_key)}."
        ) from None


_cache = _AppTokenCache()


def get_token(s: Settings, http: httpx.Client) -> str:
    kind = s.credential_kind
    if kind == "github-app":
        return _cache.get(s, http)
    if kind == "pat":
        return s.gh_token
    raise GitHubAuthError("No GitHub credentials configured (GH_APP_CLIENT_ID / GH_APP_PRIVATE_KEY).")
