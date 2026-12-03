import unittest
from services.api.history import HistoryUnavailable, Pool, PostgresHistory


class FakeConnection:
    def __init__(self):
        self.closed = False

    def close(self):
        self.closed = True


class PoolTests(unittest.TestCase):
    def test_saturation_times_out_and_capacity_recovers(self):
        pool = Pool(FakeConnection, size=1, wait_seconds=0.01)
        with pool.connection() as first:
            with self.assertRaisesRegex(HistoryUnavailable, "busy"):
                with pool.connection():
                    self.fail("must not acquire a saturated pool")
        with pool.connection() as second:
            self.assertIs(first, second)
        pool.close()
        self.assertTrue(first.closed)

    def test_failed_connection_is_discarded_without_losing_capacity(self):
        pool = Pool(FakeConnection, size=1, wait_seconds=0.01)
        with self.assertRaises(ValueError):
            with pool.connection() as first:
                raise ValueError("failed query")
        self.assertTrue(first.closed)
        with pool.connection() as second:
            self.assertIsNot(first, second)
        pool.close()

    def test_invalid_statement_limits_fail_before_connecting(self):
        for value in (0, -1, 60001, True, "5000"):
            with self.assertRaises(ValueError):
                PostgresHistory(None, statement_timeout_ms=value)

    def test_startup_timeout_keeps_retryable_api_contract(self):
        from unittest.mock import patch
        from fastapi.testclient import TestClient
        from services.api.app import create_app
        from services.api.tests.test_context import fixture
        with patch.object(PostgresHistory, 'connect', side_effect=HistoryUnavailable('History query exceeded its time limit. Please retry.')):
            response = TestClient(create_app(fixture(), backend='postgres')).get('/fixture')
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.headers['retry-after'], '1')
        self.assertEqual(response.headers['cache-control'], 'no-store')
        self.assertEqual(set(response.json()), {'detail'})
