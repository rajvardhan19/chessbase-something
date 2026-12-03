"""The public replay surface exposes one registered game and one visible prefix.

The default is a freely seekable recorded replay. A server-supplied ceiling can
limit released moves; live feed timing/authentication are separate future work.
"""
from dataclasses import dataclass
from datetime import date
import re

from fastapi import HTTPException


@dataclass(frozen=True)
class ReplayScope:
    game_id: str
    ply: int
    cutoff: date
    perspective: str


class ReplayPolicy:
    def __init__(self, engine, ceiling=None):
        self.engine = engine
        self.game = engine.games[engine.fixture["currentGameId"]]
        self.baseline = min(date.fromisoformat(self.game["date"]), date.fromisoformat(engine.fixture["event"]["startDate"]))
        self.ceiling = ceiling

    def maximum(self):
        last = len(self.game["positions"]) - 1
        if self.ceiling is None:
            return last
        value = self.ceiling(self.game["id"])
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise HTTPException(503, "Replay release policy is unavailable")
        return min(value, last)

    def scope(self, game_id, ply, as_of, perspective):
        if game_id != self.game["id"]:
            raise HTTPException(404, "Unknown registered replay")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", as_of):
            raise HTTPException(422, "asOf must be an ISO date in YYYY-MM-DD form")
        try:
            cutoff = date.fromisoformat(as_of)
        except ValueError:
            raise HTTPException(422, "asOf must be a valid calendar date") from None
        if cutoff > self.baseline:
            raise HTTPException(422, "Replay cutoff cannot be after its event baseline")
        if ply < 0 or ply > self.maximum():
            raise HTTPException(422, "ply is outside the released replay")
        return ReplayScope(game_id, ply, cutoff, perspective)

    def manifest(self):
        maximum = self.maximum()
        return {
            "version": 2, "currentGameId": self.game["id"], "event": self.engine.fixture["event"],
            "asOf": self.baseline.isoformat(), "maxPly": maximum, "initialPly": min(8, maximum),
            "stepMs": 5000, "coverage": self.engine.fixture["coverage"],
            "game": {key: self.game[key] for key in ("id", "eventId", "title", "date", "white", "black", "timing", "synthetic")},
        }

    def visible_game(self, scope):
        # Explicit whitelist: future raw PGN, annotations, result, clocks, or other
        # source fields cannot be copied accidentally by a dictionary spread.
        result = {key: self.game[key] for key in ("id", "eventId", "title", "date", "white", "black", "timing", "synthetic", "evidenceId")}
        result["positions"] = [{key: position[key] for key in ("ply", "fen", "key", "san", "uci", "elapsedMs") if key in position}
                               for position in self.game["positions"][:scope.ply + 1]]
        result["result"] = self.game["result"] if scope.ply == len(self.game["positions"]) - 1 else "*"
        return result

    def frame(self, scope):
        return {"version": 2, "gameId": scope.game_id, "visiblePly": scope.ply,
                "asOf": scope.cutoff.isoformat(), "perspective": scope.perspective,
                "complete": scope.ply == len(self.game["positions"]) - 1,
                "game": self.visible_game(scope)}

    def historical_game(self, game_id, scope):
        if game_id == scope.game_id:
            return self.visible_game(scope)
        game = self.engine.history.game(game_id)
        if game is None or date.fromisoformat(game["date"]) >= scope.cutoff:
            raise HTTPException(404, "No eligible historical game")
        evidence = self.engine.history.evidence_records([game["evidenceId"]]).get(game["evidenceId"])
        if evidence is None or (scope.perspective == "as_known_then" and date.fromisoformat(evidence["publishedAt"][:10]) >= scope.cutoff):
            raise HTTPException(404, "No eligible historical game")
        return game
