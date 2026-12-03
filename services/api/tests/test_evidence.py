"""Evidence is returned from the selected history source, not a replay-bundle fallback."""
import copy
import json
import os
import subprocess
import unittest
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
from services.api.app import FIXTURE_PATH, create_app
from services.api.context import ContextEngine
from services.api.history import PostgresHistory, ProvenanceError
from services.api.settings import postgres_settings

ROOT = Path(__file__).resolve().parents[3]


class EvidenceResponseTests(unittest.TestCase):
    def test_only_referenced_and_eligible_evidence_is_returned(self):
        fixture = json.loads(FIXTURE_PATH.read_text())
        engine = ContextEngine(fixture)
        for ply in range(25):
            response = engine.query("demo-current", ply, date(2026, 1, 15), "as_known_then")
            references = {eid for item in response["cards"] + response["matches"] for eid in item["evidenceIds"]}
            self.assertEqual({e["id"] for e in response["evidence"]}, references)
            self.assertTrue(all(e["publishedAt"] < "2026-01-15" for e in response["evidence"]))
            self.assertNotIn("fixture-future", references)
            self.assertNotIn("fixture-late-relationship", references)


@unittest.skipUnless(os.environ.get("STORE_TESTS") == "1", "set STORE_TESTS=1; only chess_evidence_api_test is reset")
class PostgresEvidenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from pg8000.native import Connection
        subprocess.run(["node", "services/ingestion/load-fixture.mjs", "--database", "chess_evidence_api_test"], cwd=ROOT, check=True, capture_output=True)
        cls.fixture = json.loads(FIXTURE_PATH.read_text())
        cls.settings = {**postgres_settings(), "database": "chess_evidence_api_test"}
        cls.history = PostgresHistory.connect(**cls.settings)
        cls.connection = Connection(cls.settings["user"], host=cls.settings["host"], port=cls.settings["port"], password=cls.settings["password"], database=cls.settings["database"])

    @classmethod
    def tearDownClass(cls):
        cls.connection.close()
        cls.history.pool.close()

    def test_replay_bundle_cannot_supply_or_override_database_evidence(self):
        altered = copy.deepcopy(self.fixture)
        altered["evidence"] = []
        expected = ContextEngine(self.fixture).query("demo-current", 8, date(2026, 1, 15), "as_known_then")
        actual = ContextEngine(altered, history=self.history).query("demo-current", 8, date(2026, 1, 15), "as_known_then")
        self.assertEqual(actual, expected)
        client = TestClient(create_app(altered, history=self.history))
        records = client.get("/context", params={"gameId": "demo-current", "ply": 8, "asOf": "2026-01-15"}).json()["evidence"]
        self.assertEqual({e["id"] for e in records}, {e["id"] for e in expected["evidence"]})

    def test_persisted_description_changes_are_visible_without_api_restart(self):
        client = TestClient(create_app(self.fixture, history=self.history))
        params = {"gameId": "demo-current", "ply": 8, "asOf": "2026-01-15"}
        baseline = client.get("/context", params=params).json()
        old = next(e for e in self.fixture["evidence"] if e["id"] == "fixture-mercer")["description"]
        try:
            self.connection.run("update evidence set description=:description where id='fixture-mercer'", description="Persisted corrected source description")
            actual = client.get("/context", params=params).json()
            self.assertEqual(next(e for e in actual["evidence"] if e["id"] == "fixture-mercer")["description"], "Persisted corrected source description")
            self.assertEqual(actual["nextMoves"], baseline["nextMoves"])
            self.assertEqual(actual["cards"], baseline["cards"])
        finally:
            self.connection.run("update evidence set description=:description where id='fixture-mercer'", description=old)

    def test_relationship_publication_uses_persisted_date_and_does_not_cache_it(self):
        engine = ContextEngine(self.fixture, history=self.history)
        args = ("demo-current", 8, date(2026, 1, 15), "as_known_then")
        self.assertTrue(any(c["category"] == "connection" for c in engine.query(*args)["cards"]))
        try:
            self.connection.run("update evidence set published_at='2026-01-15' where id='fixture-relationship'")
            actual = engine.query(*args)
            self.assertFalse(any(c["category"] == "connection" for c in actual["cards"]))
            self.assertNotIn("fixture-relationship", {e["id"] for e in actual["evidence"]})
            retrospective = engine.query("demo-current", 8, date(2026, 1, 15), "retrospective")
            self.assertTrue(any(c["category"] == "connection" for c in retrospective["cards"]))
        finally:
            self.connection.run("update evidence set published_at='2025-10-01' where id='fixture-relationship'")

    def test_out_of_band_missing_evidence_is_rejected_in_running_api(self):
        client = TestClient(create_app(self.fixture, history=self.history))
        params = {"gameId": "demo-current", "ply": 8, "asOf": "2026-01-15"}
        self.assertEqual(client.get("/context", params=params).status_code, 200)
        # Simulate legacy/manual corruption, bypassing the validated importer.
        try:
            self.connection.run("update games set evidence_id='missing-record' where id='demo-mercer'")
            with self.assertRaises(ProvenanceError):
                PostgresHistory.connect(**self.settings)
            for path in ("/context", "/fixture", "/games/demo-mercer"):
                self.assertEqual(client.get(path, params=params).status_code, 503)
        finally:
            self.connection.run("update games set evidence_id='fixture-mercer' where id='demo-mercer'")

    def test_out_of_band_publication_drift_is_rejected(self):
        try:
            self.connection.run("update evidence set published_at='2025-11-12' where id='fixture-mercer'")
            with self.assertRaisesRegex(ProvenanceError, "publication dates"):
                self.history.validate_provenance()
        finally:
            self.connection.run("update evidence set published_at='2025-11-11' where id='fixture-mercer'")

    def test_context_keeps_one_snapshot_during_concurrent_metadata_change(self):
        from unittest.mock import patch
        client = TestClient(create_app(self.fixture, history=self.history))
        params = {"gameId": "demo-current", "ply": 8, "asOf": "2026-01-15"}
        old = self.history.evidence_records(["fixture-mercer"])["fixture-mercer"]["description"]
        original = self.history.matches
        def change_after_snapshot(*args, **kwargs):
            self.connection.run("update evidence set description='Concurrent correction' where id='fixture-mercer'")
            return original(*args, **kwargs)
        try:
            with patch.object(self.history, "matches", side_effect=change_after_snapshot):
                response = client.get("/context", params=params)
            self.assertEqual(response.status_code, 200, response.text)
            records = {e["id"]: e for e in response.json()["evidence"]}
            self.assertEqual(records["fixture-mercer"]["description"], old)
            next_response = client.get("/context", params=params).json()
            self.assertEqual(next(e for e in next_response["evidence"] if e["id"] == "fixture-mercer")["description"], "Concurrent correction")
        finally:
            self.connection.run("update evidence set description=:description where id='fixture-mercer'", description=old)

    def test_context_validates_once_and_batches_eligible_summary(self):
        from unittest.mock import patch
        queries = []
        original = self.history._rows
        def record(sql, **params):
            queries.append(sql)
            return original(sql, **params)
        with patch.object(self.history, "_rows", side_effect=record):
            response = TestClient(create_app(self.fixture, history=self.history)).get("/context", params={"gameId": "demo-current", "ply": 8, "asOf": "2026-01-15"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(sum("left join evidence e" in sql for sql in queries), 1)
        self.assertEqual(sum("with eligible as" in sql for sql in queries), 1)

    def test_failed_read_session_cleans_up_and_next_session_reads_fresh_state(self):
        with self.assertRaises(Exception):
            with self.history.read_session():
                self.history._rows("update evidence set description='must not write' where id='fixture-mercer'")
        self.assertIsNone(getattr(self.history._session, "connection", None))
        with self.history.read_session():
            self.assertEqual(self.history._one("show transaction_read_only"), ["on"])
            self.assertEqual(self.history._one("show transaction_isolation"), ["repeatable read"])
            with self.history.read_session():
                self.history.validate_provenance()
            self.assertTrue(self.history.evidence_records(["fixture-mercer"]))

    def test_slow_statement_returns_no_partial_payload_and_next_request_recovers(self):
        from unittest.mock import patch
        client = TestClient(create_app(self.fixture, history=self.history))
        params = {"gameId": "demo-current", "ply": 8, "asOf": "2026-01-15"}
        def slow(*args, **kwargs):
            self.history._rows("select pg_sleep(0.2)")
            return []
        with patch.object(self.history, "statement_timeout_ms", 50), patch.object(self.history, "matches", side_effect=slow):
            response = client.get("/context", params=params)
        self.assertEqual(response.status_code, 503, response.text)
        self.assertEqual(response.headers["retry-after"], "1")
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(set(response.json()), {"detail"})
        self.assertIn("time limit", response.json()["detail"])
        self.assertEqual(client.get("/context", params=params).status_code, 200)

    def test_statement_timeout_is_transaction_local(self):
        with self.history.read_session():
            self.assertEqual(self.history._one("show statement_timeout"), ["5s"])
        with self.history.pool.connection() as connection:
            self.assertEqual(connection.run("show statement_timeout"), [["0"]])


if __name__ == "__main__":
    unittest.main()
