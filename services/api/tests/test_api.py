import unittest

from fastapi.testclient import TestClient

from services.api.app import create_app
from services.api.tests.test_context import fixture


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_app(fixture()))

    def test_health_and_fixture(self):
        self.assertEqual(self.client.get("/health").json()["mode"], "synthetic_fixture")
        self.assertEqual(self.client.get("/fixture").json()["version"], 2)
        self.assertEqual(self.client.get("/games/current?gameId=current&ply=2&asOf=2026-01-15").status_code, 200)

    def test_valid_context(self):
        response = self.client.get("/context", params={"gameId": "current", "ply": 2, "asOf": "2026-01-15"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["visiblePly"], 2)
        self.assertEqual(response.json()["perspective"], "as_known_then")

    def test_required_cutoff(self):
        self.assertEqual(self.client.get("/context?gameId=current&ply=2").status_code, 422)

    def test_bad_cutoffs(self):
        for cutoff in ["2026-1-15", "2026-02-30", "2026-01-15T00:00:00Z", "tomorrow", "2026-01-16"]:
            with self.subTest(cutoff=cutoff):
                self.assertEqual(self.client.get("/context", params={"gameId": "current", "ply": 2, "asOf": cutoff}).status_code, 422)

    def test_bad_ply_and_perspective(self):
        for extra in [{"ply": -1}, {"ply": 5}, {"ply": "1.5"}, {"perspective": "future"}]:
            with self.subTest(extra=extra):
                params = {"gameId": "current", "ply": 2, "asOf": "2026-01-15", **extra}
                self.assertEqual(self.client.get("/context", params=params).status_code, 422)

    def test_unknown_game(self):
        self.assertEqual(self.client.get("/games/unknown?gameId=current&ply=2&asOf=2026-01-15").status_code, 404)
        self.assertEqual(self.client.get("/context?gameId=unknown&ply=2&asOf=2026-01-15").status_code, 404)

    def test_retrospective_cutoff_is_explicit(self):
        response = self.client.get("/context?gameId=current&ply=2&asOf=2026-02-01&perspective=retrospective")
        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
