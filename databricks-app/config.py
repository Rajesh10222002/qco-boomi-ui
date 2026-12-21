"""Runtime settings, read from environment variables on every call.

Set in Databricks by app.yaml (secret-scope resources) and, locally, by your
shell. Nothing here is a default credential: if a value is missing the
feature that needs it reports itself as not configured.

    GITHUB_OWNER / GITHUB_REPO   the backend repo whose workflows we dispatch
    GITHUB_REF                   branch the workflows run from (default main)
    GH_APP_CLIENT_ID             GitHub App client id   (Databricks secret)
    GH_APP_PRIVATE_KEY           GitHub App private key (Databricks secret)
    GH_TOKEN                     LOCAL DEVELOPMENT ONLY: a fine-grained PAT,
                                 used when the App credentials are not set
    ALLOWED_USERS                OPTIONAL comma-separated emails; if set, only
                                 they may use the app. Empty = anyone the
                                 Databricks app permissions (CAN_USE) let in.
    LOCAL_DEV_USER               LOCAL DEVELOPMENT ONLY: email to act as when
                                 there is no Databricks SSO header. Never set
                                 it in app.yaml.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    github_owner: str
    github_repo: str
    github_ref: str
    gh_app_client_id: str
    gh_app_private_key: str
    gh_token: str
    allowed_users: frozenset
    local_dev_user: str

    @property
    def repo_full_name(self) -> str:
        return f"{self.github_owner}/{self.github_repo}"

    @property
    def credential_kind(self) -> str:
        if self.gh_app_client_id and self.gh_app_private_key:
            return "github-app"
        if self.gh_token:
            return "pat"
        return "none"


def _env(name: str, default: str = "") -> str:
    return (os.environ.get(name) or default).strip()


def _private_key() -> str:
    key = os.environ.get("GH_APP_PRIVATE_KEY") or ""
    # A PEM pasted into a single-line secret often arrives with literal "\n".
    if "\\n" in key and "\n" not in key:
        key = key.replace("\\n", "\n")
    return key.strip()


def get_settings() -> Settings:
    users = {u.strip().lower() for u in _env("ALLOWED_USERS").replace(";", ",").split(",") if u.strip()}
    return Settings(
        github_owner=_env("GITHUB_OWNER", "Rajesh10222002"),
        github_repo=_env("GITHUB_REPO", "qco-boomi-cicd"),
        github_ref=_env("GITHUB_REF", "main"),
        gh_app_client_id=_env("GH_APP_CLIENT_ID"),
        gh_app_private_key=_private_key(),
        gh_token=_env("GH_TOKEN"),
        allowed_users=frozenset(users),
        local_dev_user=_env("LOCAL_DEV_USER").lower(),
    )
