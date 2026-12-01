"""PostgreSQL history must answer exactly like the in-memory fixture history.

Opt-in (needs the local database): STORE_TESTS=1 npm run test:api
Loads the authored fixture into the `chess_api_test` database; app data is untouched.
"""

import json
import os
import subprocess
import unittest
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from services.api.app import FIXTURE_PATH, create_app
from services.api.context import ContextEngine
from services.api.history import PostgresHistory
from services.api.settings import postgres_settings

ROOT = Path(__file__).resolve().parents[3]
DATABASE = "chess_api_test"


@unittest.skipUnless(os.environ.get("STORE_TESTS") == "1", "set STORE_TESTS=1 to run against the local PostgreSQL")
class PostgresParityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(["node", "services/ingestion/load-fixture.mjs", "--database", DATABASE], cwd=ROOT, check=True, capture_output=True)
        cls.fixture = json.loads(FIXTURE_PATH.read_text())
        cls.settings = {**postgres_settings(), "database": DATABASE}
        cls.history = PostgresHistory.connect(**cls.settings)

    def engines(self, min_story_ply=None):
        extra = {} if min_story_ply is None else {"min_story_ply": min_story_ply}
        return ContextEngine(self.fixture, **extra), ContextEngine(self.fixture, history=self.history, **extra)

    def test_context_responses_are_identical(self):
        known = ["2025-08-21", "2025-08-22", "2025-11-10", "2025-11-11", "2025-11-12", "2025-12-03", "2025-12-04", "2026-01-15"]
        later = ["2026-02-01", "2026-02-02", "2026-02-03", "2026-12-31"]
        compared = 0
        for min_story_ply in (None, 1):
            fixture_engine, postgres_engine = self.engines(min_story_ply)
            for game in self.fixture["games"]:
                # Full cutoff matrix for the replayed game; boundary cutoffs for the others.
                replayed = game["id"] == self.fixture["currentGameId"]
                if not replayed and min_story_ply is not None:
                    continue
                for perspective, cutoffs in (("as_known_then", known), ("retrospective", known + later)):
                    if not replayed:
                        cutoffs = [c for c in cutoffs if c in ("2025-11-11", "2025-12-04", "2026-02-03")]
                    for cutoff in cutoffs:
                        if perspective == "as_known_then" and cutoff > game["date"]:
                            continue
                        for ply in range(len(game["positions"])):
                            args = (game["id"], ply, date.fromisoformat(cutoff), perspective)
                            with self.subTest(game=game["id"], ply=ply, cutoff=cutoff, perspective=perspective, min_story_ply=min_story_ply):
                                self.assertEqual(postgres_engine.query(*args), fixture_engine.query(*args))
                            compared += 1
        self.assertGreater(compared, 700)

    def test_retrospective_statistics_never_include_the_replayed_game(self):
        _, postgres_engine = self.engines()
        current = next(game for game in self.fixture["games"] if game["id"] == "demo-current")
        for ply in range(len(current["positions"]) - 1):
            result = postgres_engine.query("demo-current", ply, date(2026, 12, 31), "retrospective")
            self.assertNotIn("demo-current", [match["gameId"] for match in result["matches"]])
            own_next = current["positions"][ply + 1]["uci"]
            reference = ContextEngine(self.fixture).query("demo-current", ply, date(2026, 12, 31), "retrospective")
            self.assertEqual([m for m in result["nextMoves"] if m["uci"] == own_next], [m for m in reference["nextMoves"] if m["uci"] == own_next])

    def test_games_endpoint_matches_except_fixture_timing(self):
        fixture_client = TestClient(create_app(self.fixture, backend="fixture"))
        postgres_client = TestClient(create_app(self.fixture, history=self.history))
        strip = lambda game: {**game, "timing": None, "positions": [{**p, "fen": " ".join(p["fen"].split()[:4]), "elapsedMs": None} for p in game["positions"]]}
        for game in self.fixture["games"]:
            expected, actual = fixture_client.get(f"/games/{game['id']}"), postgres_client.get(f"/games/{game['id']}")
            self.assertEqual(actual.status_code, 200)
            self.assertEqual(strip(actual.json()), strip(expected.json()))
        self.assertEqual(postgres_client.get("/games/unknown").status_code, 404)

    def test_unsourced_games_are_refused(self):
        from pg8000.native import Connection
        connection = Connection(self.settings["user"], host=self.settings["host"], port=self.settings["port"], password=self.settings["password"], database=DATABASE)
        try:
            connection.run("insert into games (id, played, known, result, source, synthetic, moves, content_hash) values ('unsourced', '2020-01-01', '2020-01-02', '*', 'test', true, '', 'x')")
            with self.assertRaisesRegex(ValueError, "without evidence"):
                PostgresHistory.connect(**self.settings)
        finally:
            connection.run("delete from games where id = 'unsourced'")
            connection.close()


if __name__ == "__main__":
    unittest.main()
