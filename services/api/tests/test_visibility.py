"""Public payload boundaries, independent of the browser's filtering."""
import unittest
from fastapi.testclient import TestClient
from services.api.app import create_app
from services.api.tests.test_context import fixture


class VisibilityTests(unittest.TestCase):
    def setUp(self):
        self.data = fixture()
        self.client = TestClient(create_app(self.data))
        self.params = {"gameId": "current", "ply": 2, "asOf": "2026-01-15"}

    def test_manifest_contains_no_corpus_or_move_payload(self):
        body = self.client.get("/fixture").json()
        self.assertEqual(body["version"], 2)
        self.assertEqual(body["maxPly"], 4)
        for key in ("games", "positions", "result", "evidence", "relationships"):
            self.assertNotIn(key, body)
            self.assertNotIn(key, body["game"])
        self.assertNotIn("future", str(body))

    def test_both_game_routes_mask_result_and_hidden_moves(self):
        self.data["games"][0]["pgn"] = "SECRET FUTURE PGN"
        self.data["games"][0]["positions"][2]["annotation"] = "SECRET FUTURE ANNOTATION"
        for path in ("/replay", "/games/current"):
            with self.subTest(path=path):
                response = self.client.get(path, params=self.params)
                body = response.json()
                game = body["game"] if path == "/replay" else body
                self.assertEqual([p["ply"] for p in game["positions"]], [0, 1, 2])
                self.assertEqual(game["result"], "*")
                self.assertNotIn("SECRET", response.text)
                self.assertEqual(response.headers["cache-control"], "no-store")
        final = self.client.get("/replay", params={**self.params, "ply": 4}).json()
        self.assertTrue(final["complete"])
        self.assertEqual(final["game"]["result"], "1-0")

    def test_server_ceiling_applies_to_every_scoped_route(self):
        ceiling = [2]
        client = TestClient(create_app(self.data, visibility_ceiling=lambda _: ceiling[0]))
        self.assertEqual(client.get("/fixture").json()["maxPly"], 2)
        frame = client.get("/replay", params=self.params).json()
        self.assertFalse(frame["complete"])
        self.assertEqual(frame["game"]["result"], "*")
        for path in ("/replay", "/context", "/games/current", "/games/old"):
            response = client.get(path, params={**self.params, "ply": 3, "visibility_ceiling": 4})
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.headers["cache-control"], "no-store")
        ceiling[0] = 3
        self.assertEqual(client.get("/replay", params={**self.params, "ply": 3}).status_code, 200)
        ceiling[0] = 1
        self.assertEqual(client.get("/replay", params=self.params).status_code, 422)

    def test_scope_is_required_and_cannot_register_another_game(self):
        for path in ("/replay", "/context", "/games/current", "/games/old"):
            self.assertEqual(self.client.get(path).status_code, 422)
            self.assertEqual(self.client.get(path, params={**self.params, "gameId": "future"}).status_code, 404)
            for perspective in ("as_known_then", "retrospective"):
                self.assertEqual(self.client.get(path, params={**self.params, "asOf": "2026-02-01", "perspective": perspective}).status_code, 422)

    def test_history_requires_prior_game_and_publication(self):
        self.assertEqual(self.client.get("/games/future", params=self.params).status_code, 404)
        self.assertEqual(self.client.get("/games/old", params=self.params).status_code, 200)
        self.data["evidence"][1]["publishedAt"] = "2026-01-15"
        self.assertEqual(self.client.get("/games/old", params=self.params).status_code, 404)
        self.assertEqual(self.client.get("/games/old", params={**self.params, "perspective": "retrospective"}).status_code, 200)

    def test_invalid_server_policy_fails_closed(self):
        for ceiling in (-1, True, "4"):
            client = TestClient(create_app(self.data, visibility_ceiling=lambda _, value=ceiling: value))
            self.assertEqual(client.get("/fixture").status_code, 503)
            self.assertEqual(client.get("/replay", params=self.params).status_code, 503)
