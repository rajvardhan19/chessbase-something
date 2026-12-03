"""Independent P10 regression review; no database writes or source downloads.

P10_READONLY_POSTGRES=1 also compares against the already-loaded local history DB.
That opt-in refuses non-fixture contents and sets every connection read-only.
"""

import copy
import hashlib
import json
import os
import unittest
from datetime import date

from services.api.app import FIXTURE_PATH
from services.api.context import ContextEngine
from services.api.history import Pool, PostgresHistory
from services.api.settings import postgres_settings


CUTOFF = date(2026, 1, 15)


def query(engine, ply, game_id="demo-current", perspective="as_known_then"):
    return engine.query(game_id, ply, CUTOFF, perspective)


def repeated_line_fixture():
    """Two identical legal lines: Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8 e4 e5.

    Full FENs were checked against chess.js 1.4.0; constants keep these API tests
    independent of a Node subprocess. Counters are irrelevant to position keys.
    Neither game has departed from the other at any visible ply.
    """
    boards = [
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -",
        "rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq -",
        "rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq -",
        "rnbqkb1r/pppppppp/5n2/8/8/8/PPPPPPPP/RNBQKBNR b KQkq -",
    ]
    normalized = boards + boards + [boards[0],
        "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -",
        "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -"]
    sans = [None, "Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8", "e4", "e5"]
    ucis = [None, "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8", "e2e4", "e7e5"]
    positions = [{"ply": i, "fen": f"{fen} {i if i < 9 else 0} {i // 2 + 1}", "key": hashlib.sha256(fen.encode()).hexdigest(), "san": sans[i], "uci": ucis[i], "elapsedMs": i * 1000} for i, fen in enumerate(normalized)]
    base = {"eventId": "repeat-event", "title": "Fictional repetition", "white": {"id": "a", "name": "Alex", "fideId": None}, "black": {"id": "b", "name": "Blair", "fideId": None}, "result": "*", "positions": positions, "timing": "synthetic", "synthetic": True}
    games = [{**copy.deepcopy(base), "id": "repeat-current", "date": "2026-01-15", "evidenceId": "repeat-current-evidence"}, {**copy.deepcopy(base), "id": "repeat-past", "date": "2025-01-01", "evidenceId": "repeat-past-evidence"}]
    evidence = [{"id": g["evidenceId"], "title": g["title"], "kind": "authored_fixture", "source": "fixture://p10-legal-repetition", "publishedAt": g["date"], "description": "Authored legal repetition regression", "synthetic": True} for g in games]
    return {"version": 1, "currentGameId": "repeat-current", "event": {"id": "repeat-event", "name": "Fictional event", "startDate": "2026-01-15", "site": "Fixture", "synthetic": True}, "games": games, "evidence": evidence, "relationships": [], "coverage": "Two fictional identical legal lines"}


class TemporalReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(FIXTURE_PATH.read_text())

    def test_visible_response_does_not_depend_on_hidden_suffix(self):
        for perspective in ("as_known_then", "retrospective"):
            baseline = ContextEngine(self.fixture)
            for current in self.fixture["games"]:
                for ply in range(len(current["positions"])):
                    truncated = copy.deepcopy(self.fixture)
                    truncated_game = next(g for g in truncated["games"] if g["id"] == current["id"])
                    truncated_game["positions"] = truncated_game["positions"][:ply + 1]
                    truncated_game["result"] = "*"
                    with self.subTest(perspective=perspective, game=current["id"], ply=ply):
                        self.assertEqual(query(baseline, ply, current["id"], perspective), query(ContextEngine(truncated), ply, current["id"], perspective))

    def test_card_is_identical_at_trigger_and_every_later_appearance(self):
        engine = ContextEngine(self.fixture)
        for current in self.fixture["games"]:
            for perspective in ("as_known_then", "retrospective"):
                for ply in range(len(current["positions"])):
                    for card in query(engine, ply, current["id"], perspective)["cards"]:
                        at_trigger = query(engine, card["triggerPly"], current["id"], perspective)["cards"]
                        same = next((item for item in at_trigger if item["id"] == card["id"]), None)
                        with self.subTest(game=current["id"], perspective=perspective, ply=ply, card=card["id"]):
                            self.assertEqual(card, same)

    def test_removing_ineligible_future_game_does_not_change_historical_response(self):
        without_future = copy.deepcopy(self.fixture)
        without_future["games"] = [g for g in without_future["games"] if g["id"] != "demo-future"]
        without_future["evidence"] = [e for e in without_future["evidence"] if e["id"] not in ("fixture-future", "fixture-late-relationship")]
        without_future["relationships"] = [r for r in without_future["relationships"] if r["evidenceId"] != "fixture-late-relationship"]
        before, after = ContextEngine(self.fixture), ContextEngine(without_future)
        for ply in range(25):
            with self.subTest(ply=ply):
                self.assertEqual(query(before, ply), query(after, ply))

    def test_new_unpublished_record_cannot_change_cards_or_statistics(self):
        changed = copy.deepcopy(self.fixture)
        historical = copy.deepcopy(next(g for g in changed["games"] if g["id"] == "demo-current"))
        historical.update(id="unpublished-copy", date="2025-01-01", evidenceId="unpublished-evidence")
        changed["games"].append(historical)
        evidence = copy.deepcopy(changed["evidence"][0])
        evidence.update(id="unpublished-evidence", publishedAt="2026-01-15")
        changed["evidence"].append(evidence)
        before, after = ContextEngine(self.fixture), ContextEngine(changed)
        for ply in range(25):
            with self.subTest(ply=ply):
                self.assertEqual(query(before, ply), query(after, ply))

    def test_relation_boundaries_affect_connection_label_not_historical_match(self):
        for field, boundary in (("knownFrom", "2026-01-15"), ("validFrom", "2026-01-16"), ("validTo", "2026-01-14")):
            changed = copy.deepcopy(self.fixture)
            relation = next(r for r in changed["relationships"] if r["id"] == "relationship-rowan-mercer")
            relation[field] = boundary
            result = query(ContextEngine(changed), 8)
            match = next(m for m in result["matches"] if m["gameId"] == "demo-mercer")
            with self.subTest(field=field):
                self.assertIsNone(match["relationshipId"])
                self.assertEqual(result["sampleSize"], 3)
                self.assertFalse(any(c["category"] == "connection" for c in result["cards"]))

    def test_identical_repeated_line_is_not_a_new_transposition(self):
        engine = ContextEngine(repeated_line_fixture())
        result = query(engine, 4, "repeat-current")
        self.assertFalse([c for c in result["cards"] if c["trigger"] == "transposition"], "Both games have exactly the same visible move sequence; another occurrence is not a different route.")

    def test_identical_repeated_line_is_not_a_departure(self):
        engine = ContextEngine(repeated_line_fixture())
        result = query(engine, 5, "repeat-current")
        self.assertFalse([c for c in result["cards"] if c["trigger"] == "departure"], "The historical game also played 3.Nf3 at the matching occurrence; its later e4 must not manufacture a departure.")

    def test_repetition_does_not_hide_a_genuine_departure(self):
        changed = repeated_line_fixture()
        current = changed["games"][0]
        # After the identical eight-ply knight cycle, White really chooses d4,
        # which the historical game never played from any visit to this board.
        fen = "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -"
        current["positions"] = current["positions"][:9] + [{"ply": 9, "fen": f"{fen} 0 5", "key": hashlib.sha256(fen.encode()).hexdigest(), "san": "d4", "uci": "d2d4", "elapsedMs": 9000}]
        result = query(ContextEngine(changed), 9, "repeat-current")
        departures = [c for c in result["cards"] if c["trigger"] == "departure"]
        self.assertEqual(len(departures), 1)
        self.assertEqual(departures[0]["triggerPly"], 9)
        self.assertIn("5.d4", departures[0]["body"])

    def test_real_transposition_still_produces_a_moment(self):
        result = query(ContextEngine(self.fixture), 7)
        matches = [c for c in result["cards"] if c["trigger"] == "transposition" and c["match"]["gameId"] == "demo-mercer"]
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["triggerPly"], 7)


@unittest.skipUnless(os.environ.get("P10_READONLY_POSTGRES") == "1", "set P10_READONLY_POSTGRES=1 for non-mutating PostgreSQL parity review")
class ReadOnlyPostgresTemporalReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from pg8000.native import Connection

        settings = postgres_settings()
        def factory():
            connection = Connection(settings["user"], host=settings["host"], port=settings["port"], password=settings["password"], database=settings["database"])
            connection.run("set default_transaction_read_only = on")
            return connection

        cls.history = PostgresHistory(Pool(factory))
        cls.fixture = json.loads(FIXTURE_PATH.read_text())
        stored_ids = {row[0] for row in cls.history._rows("select id from games")}
        expected_ids = {g["id"] for g in cls.fixture["games"]}
        if stored_ids != expected_ids:
            raise unittest.SkipTest("Read-only parity requires the existing served database to contain exactly the authored fixture; no data was changed.")

    def test_visible_prefix_responses_match_without_reloading_database(self):
        for perspective in ("as_known_then", "retrospective"):
            for cutoff in (date(2025, 11, 11), CUTOFF, date(2026, 2, 11)):
                memory, postgres = ContextEngine(self.fixture), ContextEngine(self.fixture, history=self.history)
                for ply in range(25):
                    with self.subTest(perspective=perspective, cutoff=cutoff, ply=ply):
                        args = ("demo-current", ply, cutoff, perspective)
                        self.assertEqual(memory.query(*args), postgres.query(*args))


if __name__ == "__main__":
    unittest.main()
