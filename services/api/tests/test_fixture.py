"""Integration checks against the generated, legally validated chess fixture.

Run `npm run fixtures` before this suite. These are fictional records, not
historical assertions about professional players.
"""

import json
import unittest

from fastapi.testclient import TestClient

from services.api.app import FIXTURE_PATH, create_app


class GeneratedFixtureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not FIXTURE_PATH.exists():
            raise RuntimeError("Generated fixture missing. Run npm run fixtures before API integration tests.")
        cls.fixture = json.loads(FIXTURE_PATH.read_text())
        cls.client = TestClient(create_app(cls.fixture))

    def context(self, ply, *, game_id="demo-current", cutoff="2026-01-15", perspective="as_known_then"):
        response = self.client.get("/context", params={"gameId": game_id, "ply": ply, "asOf": cutoff, "perspective": perspective})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_real_chess_transposition_at_ply_eight(self):
        result = self.context(8)
        match = next(item for item in result["matches"] if item["gameId"] == "demo-mercer")
        self.assertEqual(match["type"], "transposition")
        self.assertEqual(match["matchedPly"], 8)
        self.assertIsNone(match["firstDivergencePly"])
        historical = self.client.get("/games/demo-mercer?gameId=demo-current&ply=8&asOf=2026-01-15").json()
        self.assertEqual(result["position"]["key"], historical["positions"][8]["key"])
        self.assertNotEqual(self.fixture["games"][0]["positions"][5]["uci"], historical["positions"][5]["uci"])

    def test_connection_card_has_both_position_and_relationship_evidence(self):
        result = self.context(8)
        card = next(item for item in result["cards"] if item["category"] == "connection")
        self.assertEqual(card["match"]["relationshipId"], "relationship-rowan-mercer")
        self.assertEqual(set(card["evidenceIds"]), {"fixture-mercer", "fixture-relationship"})
        self.assertTrue(card["synthetic"])
        self.assertIn("fictional", card["body"])
        self.assertIn("does not establish preparation", card["body"])

    def test_move_counts_match_three_eligible_games(self):
        result = self.context(8)
        self.assertEqual(result["sampleSize"], 3)
        by_san = {item["san"]: item for item in result["nextMoves"]}
        self.assertEqual(by_san["Bg5"], {"san": "Bg5", "uci": "c1g5", "games": 2, "white": 0, "draws": 1, "black": 1})
        self.assertEqual(by_san["Bf4"]["games"], 1)

    def test_future_game_never_in_historical_mode(self):
        current = next(game for game in self.fixture["games"] if game["id"] == "demo-current")
        for ply in range(len(current["positions"])):
            with self.subTest(ply=ply):
                result = self.context(ply)
                self.assertNotIn("demo-future", [item["gameId"] for item in result["matches"]])
                self.assertNotIn("fixture-future", [ref for card in result["cards"] for ref in card["evidenceIds"]])
                self.assertNotIn("fixture-late-relationship", [ref for card in result["cards"] for ref in card["evidenceIds"]])

    def test_novelty_appears_at_bh4_then_disappears_on_rewind(self):
        self.assertFalse(any(card["category"] == "novelty" for card in self.context(10)["cards"]))
        at_novelty = self.context(11)
        self.assertEqual(at_novelty["position"]["san"], "Bh4")
        novelty = next(card for card in at_novelty["cards"] if card["category"] == "novelty")
        self.assertEqual(novelty["triggerPly"], 11)
        self.assertIn("Bh4", novelty["body"])
        rewound = self.context(8)
        self.assertFalse(any(card["category"] == "novelty" for card in rewound["cards"]))
        self.assertTrue(all(card["triggerPly"] <= 8 for card in rewound["cards"]))

    def test_retrospective_still_applies_game_date_cutoff(self):
        original = self.context(8, perspective="retrospective")
        self.assertNotIn("demo-future", [item["gameId"] for item in original["matches"]])
        for cutoff in ("2026-02-01", "2026-02-03"):
            self.assertEqual(self.client.get("/context", params={"gameId": "demo-current", "ply": 8, "asOf": cutoff, "perspective": "retrospective"}).status_code, 422)

    def test_publication_day_is_excluded_in_historical_mode(self):
        before_publication = self.context(8, cutoff="2025-11-11")
        self.assertNotIn("demo-mercer", [item["gameId"] for item in before_publication["matches"]])
        after_publication = self.context(8, cutoff="2025-11-12")
        self.assertIn("demo-mercer", [item["gameId"] for item in after_publication["matches"]])
        retrospective = self.context(8, cutoff="2025-11-11", perspective="retrospective")
        self.assertIn("demo-mercer", [item["gameId"] for item in retrospective["matches"]])

    def test_no_story_cards_for_shared_opening_moves(self):
        for ply in range(5):
            with self.subTest(ply=ply):
                self.assertEqual(self.context(ply)["cards"], [])

    def test_own_history_departure_names_both_choices(self):
        card = next(item for item in self.context(9)["cards"] if item["match"] and item["match"]["gameId"] == "demo-rowan")
        self.assertEqual((card["category"], card["trigger"], card["triggerPly"]), ("player_history", "departure", 9))
        self.assertIn("Alex Rowan", card["title"])
        self.assertIn("5.Bf4", card["body"])
        self.assertIn("5.Bg5", card["body"])
        match = card["match"]
        self.assertEqual((match["currentPly"], match["matchedPly"], match["firstDivergencePly"], match["type"]), (8, 8, 9, "exact_position"))

    def test_opponent_history_transposition(self):
        card = next(item for item in self.context(6)["cards"] if item["match"] and item["match"]["gameId"] == "demo-vale")
        self.assertEqual((card["category"], card["trigger"], card["match"]["type"]), ("player_history", "transposition", "transposition"))
        self.assertIn("Mira Vale", card["title"])
        self.assertIsNone(card["match"]["firstDivergencePly"])

    def test_same_opening_with_a_different_position_is_not_an_exact_match(self):
        # demo-rowan shares the opening but left the line at 5.Bf4; demo-vale left at 6.Bxf6.
        self.assertNotIn("demo-rowan", [item["gameId"] for item in self.context(10)["matches"]])
        self.assertNotIn("demo-vale", [item["gameId"] for item in self.context(11)["matches"]])
        for ply in range(9, 25):
            for card in self.context(ply)["cards"]:
                if card["match"] and card["match"]["gameId"] == "demo-rowan":
                    self.assertEqual(card["trigger"], "departure")

    def test_cards_are_stable_once_triggered_and_within_budget(self):
        seen = {}
        current = next(game for game in self.fixture["games"] if game["id"] == "demo-current")
        for ply in range(len(current["positions"])):
            cards = self.context(ply)["cards"]
            with self.subTest(ply=ply):
                self.assertLessEqual(len(cards), 3)
                games = [card["match"]["gameId"] for card in cards if card["match"]]
                self.assertEqual(len(games), len(set(games)), "one card per historical game")
                for card in cards:
                    self.assertLessEqual(card["triggerPly"], ply)
                    self.assertEqual(seen.setdefault(card["id"], card), card, "a card must not change after it triggers")

    def test_later_reported_relationship_only_in_retrospective(self):
        from copy import deepcopy
        data = deepcopy(self.fixture)
        data["currentGameId"] = "demo-vale"
        client = TestClient(create_app(data))
        params = {"gameId": "demo-vale", "ply": 8, "asOf": "2025-12-03"}
        historical = client.get("/context", params=params).json()
        known_match = next(item for item in historical["matches"] if item["gameId"] == "demo-mercer")
        self.assertIsNone(known_match["relationshipId"])
        retrospective = client.get("/context", params={**params, "perspective": "retrospective"}).json()
        later_match = next(item for item in retrospective["matches"] if item["gameId"] == "demo-mercer")
        self.assertEqual(later_match["relationshipId"], "relationship-vale-mercer")
        self.assertIn("fixture-late-relationship", later_match["evidenceIds"])


if __name__ == "__main__":
    unittest.main()
