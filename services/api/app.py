"""Read-only loopback development API for the authored replay fixture.

History comes from the in-memory fixture (default) or PostgreSQL (HISTORY_BACKEND=postgres,
loaded with `npm run db:load`). The replay comes from the fixture file and is exposed only through scoped prefixes.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import JSONResponse

from .context import ContextEngine
from .history import HistoryUnavailable, PostgresHistory, ProvenanceError
from .settings import postgres_settings, setting
from .visibility import ReplayPolicy


FIXTURE_PATH = Path(__file__).resolve().parents[2] / "data" / "fixtures" / "demo.json"


def create_app(fixture: dict | None = None, history=None, backend: str | None = None, visibility_ceiling=None) -> FastAPI:
    app = FastAPI(title="Chess Event Intelligence Fixture API", version="0.1.0")
    backend = backend or (setting("HISTORY_BACKEND", "fixture") if history is None else "custom")
    if backend not in ("fixture", "postgres", "custom"):
        raise ValueError(f"Unknown HISTORY_BACKEND: {backend}")
    # Lazy loading allows health/startup before `npm run fixtures` or the database is ready.
    # The process caches immutable fixture data after its first successful read.
    engine: ContextEngine | None = None

    @app.middleware("http")
    async def prevent_replay_cache(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(ProvenanceError)
    async def invalid_provenance(_request, error):
        return JSONResponse(status_code=503, content={"detail": str(error)})

    @app.exception_handler(HistoryUnavailable)
    async def history_unavailable(_request, error):
        return JSONResponse(status_code=503, content={"detail": str(error)}, headers={"Retry-After": "1"})

    def get_engine() -> ContextEngine:
        nonlocal engine, history
        if engine is None:
            data = fixture
            if data is None:
                if not FIXTURE_PATH.exists():
                    raise HTTPException(503, "Fixture not generated. Run npm run fixtures first.")
                data = json.loads(FIXTURE_PATH.read_text())
            if history is None and backend == "postgres":
                try:
                    history = PostgresHistory.connect(**postgres_settings(), statement_timeout_ms=int(setting("HISTORY_STATEMENT_TIMEOUT_MS", "5000")))
                except HistoryUnavailable:
                    raise
                except Exception as error:
                    raise HTTPException(503, f"History database unavailable: {error}") from None
            engine = ContextEngine(data, history=history)
        return engine

    @app.get("/health")
    def health():
        return {"status": "ok", "mode": "synthetic_fixture", "historyBackend": backend, "fixtureReady": fixture is not None or FIXTURE_PATH.exists(), "version": 1}

    @app.get("/fixture")
    def get_fixture():
        current_engine = get_engine()
        with current_engine.history.read_session():
            current_engine.history.validate_provenance()
            return ReplayPolicy(current_engine, visibility_ceiling).manifest()

    def scoped(game_id, ply, as_of, perspective):
        current_engine = get_engine()
        current_engine.history.validate_provenance()
        policy = ReplayPolicy(current_engine, visibility_ceiling)
        return current_engine, policy, policy.scope(game_id, ply, as_of, perspective)

    @app.get("/replay")
    def get_replay(gameId: str, ply: Annotated[int, Query(ge=0)], asOf: str,
                   perspective: Literal["as_known_then", "retrospective"] = "as_known_then"):
        with get_engine().history.read_session():
            _, policy, scope = scoped(gameId, ply, asOf, perspective)
            return policy.frame(scope)

    @app.get("/games/{game_id}")
    def get_game(game_id: str, gameId: str, ply: Annotated[int, Query(ge=0)], asOf: str,
                 perspective: Literal["as_known_then", "retrospective"] = "as_known_then"):
        with get_engine().history.read_session():
            _, policy, scope = scoped(gameId, ply, asOf, perspective)
            return policy.historical_game(game_id, scope)

    @app.get("/context")
    def get_context(
        gameId: str,
        ply: Annotated[int, Query(ge=0)],
        asOf: str,
        perspective: Literal["as_known_then", "retrospective"] = "as_known_then",
    ):
        with get_engine().history.read_session():
            current_engine, _, scope = scoped(gameId, ply, asOf, perspective)
            return current_engine.query(gameId, ply, scope.cutoff, perspective)

    return app


app = create_app()
