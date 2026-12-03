"""PostgreSQL history must answer exactly like the in-memory fixture history.

Opt-in (needs the local database): STORE_TESTS=1 npm run test:api
Loads the authored fixture into the `chess_api_test` database; app data is untouched.
"""

import json
import copy
import hashlib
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
from services.api.tests.test_temporal_review import repeated_line_fixture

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

    @classmethod
    def tearDownClass(cls):
        cls.history.pool.close()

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
        params = {"gameId": "demo-current", "ply": 8, "asOf": "2026-01-15"}
        for game in self.fixture["games"]:
            expected, actual = fixture_client.get(f"/games/{game['id']}", params=params), postgres_client.get(f"/games/{game['id']}", params=params)
            self.assertEqual(actual.status_code, expected.status_code)
            if game["id"] == "demo-future":
                self.assertEqual(actual.status_code, 404)
                continue
            self.assertEqual(actual.status_code, 200)
            self.assertEqual(strip(actual.json()), strip(expected.json()))
        self.assertEqual(postgres_client.get("/games/unknown", params=params).status_code, 404)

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


@unittest.skipUnless(os.environ.get("STORE_TESTS") == "1", "set STORE_TESTS=1 for isolated PostgreSQL repetition regressions")
class PostgresRepetitionTests(unittest.TestCase):
    """Load only chess_repetition_test; never reset the served or benchmark database."""

    @classmethod
    def setUpClass(cls):
        cls.fixture = repeated_line_fixture()
        script = """
import { readFileSync } from 'node:fs';
import { PostgresStore } from './services/ingestion/stores/postgres.mjs';
import { storeConfig } from './services/ingestion/stores/config.mjs';
import { fromFixture } from './services/ingestion/projection.mjs';
import { importGames } from './services/ingestion/importer.mjs';
import { fixtureProvenance } from './services/ingestion/provenance.mjs';
const fixture = JSON.parse(readFileSync(0, 'utf8'));
const store = await PostgresStore.connect({...storeConfig().postgres, database: 'chess_repetition_test'});
try {
  await store.reset();
  const provenance = fixtureProvenance(fixture);
  await store.upsertProvenance(provenance.sources, provenance.evidence);
  await store.upsertPlayers([fixture.games[0].white, fixture.games[0].black]);
  await importGames(store, [], fromFixture(fixture));
} finally { await store.close(); }
"""
        subprocess.run(["node", "--input-type=module", "-e", script], input=json.dumps(cls.fixture), text=True, cwd=ROOT, check=True, capture_output=True)
        cls.history = PostgresHistory.connect(**{**postgres_settings(), "database": "chess_repetition_test"})

    @classmethod
    def tearDownClass(cls):
        cls.history.pool.close()

    def test_identical_repeated_line_never_generates_false_stories(self):
        memory = ContextEngine(self.fixture)
        postgres = ContextEngine(self.fixture, history=self.history)
        for perspective in ("as_known_then", "retrospective"):
            for ply in range(11):
                with self.subTest(ply=ply, perspective=perspective):
                    args = ("repeat-current", ply, date(2026, 1, 15), perspective)
                    actual = postgres.query(*args)
                    self.assertEqual(actual, memory.query(*args))
                    self.assertEqual(actual["cards"], [])

    def test_actual_departure_after_repetition_still_generates_a_story(self):
        fixture = copy.deepcopy(self.fixture)
        current = fixture["games"][0]
        # After both knight cycles, choose d4 instead of the historical e4.
        fen = "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -"
        current["positions"] = current["positions"][:9] + [{
            "ply": 9, "san": "d4", "uci": "d2d4", "fen": fen + " 0 5",
            "key": hashlib.sha256(fen.encode()).hexdigest(), "elapsedMs": 9000,
        }]
        memory = ContextEngine(fixture)
        postgres = ContextEngine(fixture, history=self.history)
        args = ("repeat-current", 9, date(2026, 1, 15), "as_known_then")
        actual = postgres.query(*args)
        self.assertEqual(actual, memory.query(*args))
        departures = [card for card in actual["cards"] if card["trigger"] == "departure"]
        self.assertEqual(len(departures), 1)
        self.assertEqual(departures[0]["triggerPly"], 9)
        self.assertEqual(departures[0]["match"]["firstDivergencePly"], 9)


if __name__ == "__main__":
    unittest.main()
