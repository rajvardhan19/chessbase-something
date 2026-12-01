"""Behavior tests isolate timeline rules from the chess move generator."""

import unittest
from datetime import date

from services.api.context import ContextEngine


def position(key, ply, uci=None, san=None):
    return {"key": key, "ply": ply, "uci": uci, "san": san, "fen": f"{key} w - - 0 1", "elapsedMs": ply * 1000}


def game(game_id, played_on, keys, moves, white="a", black="b", result="1-0"):
    return {"id": game_id, "date": played_on, "eventId": "demo", "title": game_id, "white": {"id": white, "name": white, "fideId": None}, "black": {"id": black, "name": black, "fideId": None}, "result": result, "positions": [position(key, ply, None if ply == 0 else moves[ply - 1], None if ply == 0 else moves[ply - 1]) for ply, key in enumerate(keys)], "evidenceId": f"e-{game_id}", "synthetic": True, "timing": "synthetic"}


def fixture():
    games = [
        game("current", "2026-01-15", ["start", "p1", "p2", "p3", "new"], ["a", "b", "c", "d"]),
        game("old", "2025-11-01", ["start", "other", "p2", "p3", "past"], ["x", "y", "c", "e"], white="c"),
        game("future", "2026-01-16", ["start", "p1", "p2", "p3", "new"], ["a", "b", "c", "d"]),
    ]
    evidence = [{"id": f'e-{g["id"]}', "publishedAt": g["date"], "title": g["id"], "kind": "authored_fixture", "source": "fixture://test", "description": "Fictional test record", "synthetic": True} for g in games]
    evidence.append({"id": "e-tie", "publishedAt": "2025-12-01", "title": "Fictional relationship", "kind": "authored_fixture", "source": "fixture://test", "description": "Fictional relationship", "synthetic": True})
    return {"version": 1, "currentGameId": "current", "event": {"id": "demo", "name": "Fictional event", "startDate": "2026-01-15", "site": "Fixture", "synthetic": True}, "games": games, "evidence": evidence, "relationships": [{"id": "tie", "playerIds": ["a", "c"], "kind": "training_partner", "validFrom": "2025-01-01", "validTo": None, "knownFrom": "2025-12-01", "confidence": "reported", "evidenceId": "e-tie", "synthetic": True}], "coverage": "Fictional test corpus"}


class ContextTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixture()

    def query(self, ply=2, cutoff="2026-01-15", perspective="as_known_then"):
        return ContextEngine(self.fixture).query("current", ply, date.fromisoformat(cutoff), perspective)

    def test_transposition_uses_position_and_never_predicts_divergence(self):
        result = self.query()
        self.assertEqual(result["sampleSize"], 1)
        self.assertEqual(result["matches"][0]["type"], "transposition")
        self.assertIsNone(result["matches"][0]["firstDivergencePly"])
        self.assertEqual(result["nextMoves"][0]["uci"], "c")
        self.assertEqual(result["matches"][0]["relationshipId"], "tie")

    def test_future_and_current_game_are_excluded(self):
        result = self.query(3)
        self.assertEqual([match["gameId"] for match in result["matches"]], ["old"])
        self.assertNotIn("d", [move["uci"] for move in result["nextMoves"]])
        self.assertNotIn("result", result)

    def test_exclusive_cutoff_and_missing_corpus_do_not_claim_novelty(self):
        result = self.query(3, cutoff="2025-11-01")
        self.assertEqual(result["sampleSize"], 0)
        self.assertEqual(result["cards"], [])
        self.assertEqual(result["matches"], [])

    def test_source_not_yet_public_excludes_game(self):
        self.fixture["evidence"][1]["publishedAt"] = "2026-01-15"
        self.assertEqual(self.query()["sampleSize"], 0)
        self.assertEqual(self.query(perspective="retrospective")["sampleSize"], 1)

    def test_relationship_knowledge_is_temporal(self):
        self.fixture["relationships"][0]["knownFrom"] = "2026-02-01"
        self.assertIsNone(self.query()["matches"][0]["relationshipId"])
        self.assertEqual(self.query(perspective="retrospective")["matches"][0]["relationshipId"], "tie")

    def test_relationship_source_also_must_be_public(self):
        self.fixture["evidence"][-1]["publishedAt"] = "2026-02-01"
        self.assertIsNone(self.query()["matches"][0]["relationshipId"])

    def test_expired_relationship_is_not_attached(self):
        self.fixture["relationships"][0]["validTo"] = "2026-01-14"
        self.assertIsNone(self.query()["matches"][0]["relationshipId"])

    def test_missing_evidence_does_not_generate_connection(self):
        self.fixture["relationships"][0]["evidenceId"] = "missing"
        self.assertIsNone(self.query()["matches"][0]["relationshipId"])

    def test_novelty_only_inspects_visible_prefix(self):
        self.fixture["games"][1] = game("old", "2025-11-01", ["start", "p1", "p2", "p3", "past"], ["a", "b", "c", "e"])
        self.assertFalse(any(card["category"] == "novelty" for card in self.query(3)["cards"]))
        novelty = [card for card in self.query(4)["cards"] if card["category"] == "novelty"]
        self.assertEqual(novelty[0]["triggerPly"], 4)
        self.assertFalse(any(card["category"] == "novelty" for card in self.query(2)["cards"]))

    def test_repeated_occurrences_count_game_once_per_move(self):
        self.fixture["games"][1] = game("old", "2025-11-01", ["start", "p2", "p3", "p2", "p3"], ["a", "c", "b", "c"])
        result = self.query()
        self.assertEqual(result["sampleSize"], 1)
        self.assertEqual(len(result["matches"]), 2)
        self.assertEqual(result["nextMoves"][0]["games"], 1)
        self.assertEqual(result["nextMoves"][0]["white"], 1)

    def test_hash_collision_is_not_a_position_match(self):
        self.fixture["games"][1]["positions"][2]["fen"] = "different w - - 0 1"
        self.assertEqual(self.query()["matches"], [])

    def test_move_counters_are_ignored(self):
        self.fixture["games"][1]["positions"][2]["fen"] = "p2 w - - 44 23"
        self.assertEqual(self.query()["sampleSize"], 1)

    def test_transposition_join_fires_once_where_lines_meet(self):
        engine = ContextEngine(self.fixture, min_story_ply=1)
        at_join = [card for card in engine.query("current", 2, date(2026, 1, 15), "as_known_then")["cards"] if card["trigger"] == "transposition"]
        self.assertEqual([(card["triggerPly"], card["category"]) for card in at_join], [(2, "connection")])
        later = [card for card in engine.query("current", 3, date(2026, 1, 15), "as_known_then")["cards"] if card["trigger"] == "transposition"]
        self.assertEqual([card["id"] for card in later], [card["id"] for card in at_join])

    def test_departure_reports_divergence_only_once_visible(self):
        engine = ContextEngine(self.fixture, min_story_ply=1)
        self.assertFalse(any(card["trigger"] == "departure" for card in engine.query("current", 3, date(2026, 1, 15), "as_known_then")["cards"]))
        card = next(card for card in engine.query("current", 4, date(2026, 1, 15), "as_known_then")["cards"] if card["trigger"] == "departure")
        self.assertEqual((card["triggerPly"], card["match"]["currentPly"], card["match"]["matchedPly"], card["match"]["firstDivergencePly"]), (4, 3, 3, 4))

    def test_departure_needs_a_participant_or_relationship(self):
        self.fixture["games"][1]["black"] = {"id": "z", "name": "z", "fideId": None}
        self.fixture["relationships"] = []
        cards = ContextEngine(self.fixture, min_story_ply=1).query("current", 4, date(2026, 1, 15), "as_known_then")["cards"]
        self.assertFalse(any(card["trigger"] == "departure" for card in cards))
        self.assertEqual([card["category"] for card in cards if card["trigger"] == "transposition"], ["history"])

    def test_default_threshold_suppresses_shallow_story_cards(self):
        cards = ContextEngine(self.fixture).query("current", 4, date(2026, 1, 15), "as_known_then")["cards"]
        self.assertFalse(any(card["trigger"] in ("transposition", "departure") for card in cards))

    def test_fiction_and_evidence_labels_on_every_card(self):
        engine = ContextEngine(self.fixture, min_story_ply=1)
        for ply in range(5):
            result = engine.query("current", ply, date(2026, 1, 15), "as_known_then")
            self.assertLessEqual(len(result["cards"]), 3)
            for card in result["cards"]:
                self.assertTrue(card["synthetic"])
                self.assertLessEqual(card["triggerPly"], ply)
                self.assertTrue(card["evidenceIds"])
                self.assertTrue(all(ref in engine.evidence for ref in card["evidenceIds"]))


if __name__ == "__main__":
    unittest.main()
