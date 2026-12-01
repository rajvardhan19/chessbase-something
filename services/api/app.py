"""Read-only loopback development API for the authored replay fixture."""

from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query

from .context import ContextEngine


FIXTURE_PATH = Path(__file__).resolve().parents[2] / "data" / "fixtures" / "demo.json"


def create_app(fixture: dict | None = None) -> FastAPI:
    app = FastAPI(title="Chess Event Intelligence Fixture API", version="0.1.0")
    # Lazy loading allows health/startup even before `npm run fixtures` has run.
    # The process caches immutable fixture data after its first successful read.
    engine: ContextEngine | None = ContextEngine(fixture) if fixture else None

    def get_engine() -> ContextEngine:
        nonlocal engine
        if engine is None:
            if not FIXTURE_PATH.exists():
                raise HTTPException(503, "Fixture not generated. Run npm run fixtures first.")
            engine = ContextEngine(json.loads(FIXTURE_PATH.read_text()))
        return engine

    @app.get("/health")
    def health():
        return {"status": "ok", "mode": "synthetic_fixture", "fixtureReady": engine is not None or FIXTURE_PATH.exists(), "version": 1}

    @app.get("/fixture")
    def get_fixture():
        return get_engine().fixture

    @app.get("/games/{game_id}")
    def get_game(game_id: str):
        game = get_engine().games.get(game_id)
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
