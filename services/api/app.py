"""Read-only loopback development API for the authored replay fixture.

History comes from the in-memory fixture (default) or PostgreSQL (HISTORY_BACKEND=postgres,
loaded with `npm run db:load`). The replay bundle always comes from the fixture file.
"""

from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query

from .context import ContextEngine
from .history import PostgresHistory
from .settings import postgres_settings, setting


FIXTURE_PATH = Path(__file__).resolve().parents[2] / "data" / "fixtures" / "demo.json"


def create_app(fixture: dict | None = None, history=None, backend: str | None = None) -> FastAPI:
    app = FastAPI(title="Chess Event Intelligence Fixture API", version="0.1.0")
    backend = backend or (setting("HISTORY_BACKEND", "fixture") if history is None else "custom")
    if backend not in ("fixture", "postgres", "custom"):
        raise ValueError(f"Unknown HISTORY_BACKEND: {backend}")
    # Lazy loading allows health/startup before `npm run fixtures` or the database is ready.
    # The process caches immutable fixture data after its first successful read.
    engine: ContextEngine | None = None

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
                    history = PostgresHistory.connect(**postgres_settings())
                except Exception as error:
                    raise HTTPException(503, f"History database unavailable: {error}") from None
            engine = ContextEngine(data, history=history)
        return engine

    @app.get("/health")
    def health():
        return {"status": "ok", "mode": "synthetic_fixture", "historyBackend": backend, "fixtureReady": fixture is not None or FIXTURE_PATH.exists(), "version": 1}

    @app.get("/fixture")
    def get_fixture():
        return get_engine().fixture

    @app.get("/games/{game_id}")
    def get_game(game_id: str):
        game = get_engine().history.game(game_id)
        if game is None:
            raise HTTPException(404, "Unknown fixture game")
        return game

    @app.get("/context")
    def get_context(
        gameId: str,
        ply: Annotated[int, Query(ge=0)],
        asOf: str,
        perspective: Literal["as_known_then", "retrospective"] = "as_known_then",
    ):
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", asOf):
            raise HTTPException(422, "asOf must be an ISO date in YYYY-MM-DD form")
        try:
            cutoff = date.fromisoformat(asOf)
        except ValueError:
            raise HTTPException(422, "asOf must be a valid calendar date") from None
        current_engine = get_engine()
        game = current_engine.games.get(gameId)
        if game is None:
            raise HTTPException(404, "Unknown fixture game")
        if ply >= len(game["positions"]):
            raise HTTPException(422, "ply is outside the fixture game")
        if perspective == "as_known_then" and cutoff > date.fromisoformat(game["date"]):
            raise HTTPException(422, "Historical cutoff cannot be after the current game's date")
        return current_engine.query(gameId, ply, cutoff, perspective)

    return app


app = create_app()
