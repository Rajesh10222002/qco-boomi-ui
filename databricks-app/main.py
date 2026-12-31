"""qco-boomi-ui — Databricks App front end for the qco-boomi-cicd workflows.

    main.py               FastAPI app, error mapping, serves the built SPA
    config.py             settings from env vars
    auth.py               Databricks SSO identity (+ optional ALLOWED_USERS)
    deps.py               shared dependencies
    services/github_app.py  GitHub App installation tokens
    services/github.py      dispatch workflows, read runs + ledger CSVs
    routers/              /health, /api/*
    frontend/             Vite + React + TS + Tailwind, built to frontend/dist
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import deps
from routers import actions, catalog, deployments, system
from services import refresher
from services.github import GitHubError
from services.github_app import GitHubAuthError

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("qco-boomi-ui")

@asynccontextmanager
async def lifespan(_: FastAPI):
    # Keep the process list fresh while the app runs, starting as soon as it does.
    stop = refresher.start(lambda: deps.get_github(), catalog.keep_fresh)
    yield
    if stop:
        stop.set()


app = FastAPI(title="qco-boomi-ui", version="0.1.0", lifespan=lifespan)
app.include_router(system.router)
app.include_router(actions.router)
app.include_router(deployments.router)
app.include_router(catalog.router)


@app.exception_handler(GitHubAuthError)
def _auth_error(_: Request, exc: GitHubAuthError):
    logger.warning("GitHub credentials: %s", exc)
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(GitHubError)
def _github_error(_: Request, exc: GitHubError):
    logger.warning("%s", exc.detail)
    status = 404 if exc.status == 404 else 502
    return JSONResponse(status_code=status, content={"detail": exc.detail})


DIST = Path(__file__).parent / "frontend" / "dist"

if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")


@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    """Client-side routes: serve real files from dist/, index.html otherwise."""
    if path.startswith("api/"):
        return JSONResponse(status_code=404, content={"detail": "Not found"})
    candidate = (DIST / path).resolve()
    if path and candidate.is_file() and DIST.resolve() in candidate.parents:
        return FileResponse(candidate)
    index = DIST / "index.html"
    if index.is_file():
        return FileResponse(index)
    return JSONResponse(status_code=503, content={"detail": "Frontend not built. Run `npm run build` in frontend/."})
