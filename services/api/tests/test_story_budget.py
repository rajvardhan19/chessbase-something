"""Exact card parity with more candidates than the response and match budgets."""
import copy
import json
import os
import subprocess
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from services.api.app import FIXTURE_PATH
from services.api.context import ContextEngine, CARD_BUDGET, MATCH_LIMIT
from services.api.history import PostgresHistory
from services.api.settings import postgres_settings

ROOT = Path(__file__).resolve().parents[3]


@unittest.skipUnless(os.environ.get("STORE_TESTS") == "1", "set STORE_TESTS=1; resets only chess_story_budget_test")
class StoryBudgetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(FIXTURE_PATH.read_text())
        originals = [g for g in cls.fixture["games"] if g["id"] in ("demo-mercer", "demo-rowan", "demo-vale")]
        for index in range(30):
            for original in originals:
                game = copy.deepcopy(original)
                game["id"] = f'{["a", "z", "é"][index % 3]}:{index}:{original["id"]}'
                # Include unrelated histories alongside player and relationship histories.
                if index % 3 == 0:
                    game["white"] = {"id": "other-white", "name": "Other White", "fideId": None}
                    game["black"] = {"id": "other-black", "name": "Other Black", "fideId": None}
                cls.fixture["games"].append(game)
        script = """
import { readFileSync } from 'node:fs';
import { PostgresStore } from './services/ingestion/stores/postgres.mjs';
import { storeConfig } from './services/ingestion/stores/config.mjs';
import { fixtureProvenance } from './services/ingestion/provenance.mjs';
import { fromFixture } from './services/ingestion/projection.mjs';
const fixture = JSON.parse(readFileSync(0, 'utf8'));
const store = await PostgresStore.connect({...storeConfig().postgres, database:'chess_story_budget_test'});
try {
  await store.reset();
  const metadata = fixtureProvenance(fixture);
  await store.upsertProvenance(metadata.sources, metadata.evidence);
  const players = [...new Map(fixture.games.flatMap(g => [g.white,g.black]).map(p => [p.id,p])).values()];
  await store.upsertPlayers(players);
  await store.bulkLoad(fromFixture(fixture), {batchSize: 20});
} finally { await store.close(); }
"""
        subprocess.run(["node", "--input-type=module", "-e", script], input=json.dumps(cls.fixture), text=True, cwd=ROOT, check=True, capture_output=True)
        cls.history = PostgresHistory.connect(**{**postgres_settings(), "database": "chess_story_budget_test"})

    @classmethod
    def tearDownClass(cls):
        cls.history.pool.close()

    def test_budget_preserves_unbounded_reference_cards_and_exact_counts(self):
        reference = ContextEngine(self.fixture)
        actual = ContextEngine(self.fixture, history=self.history)
        original_candidates, original_games = self.history.story_candidates, self.history.games
        candidate_sizes, loaded_sizes = [], []
        def candidates(*args, **kwargs):
            rows = original_candidates(*args, **kwargs)
            candidate_sizes.append(len(rows))
            return rows
        def games(ids):
            ids = list(ids)
            loaded_sizes.append(len(ids))
            return original_games(ids)
        with patch.object(self.history, "story_candidates", side_effect=candidates), patch.object(self.history, "games", side_effect=games):
            for perspective in ("as_known_then", "retrospective"):
                for cutoff in (date(2025, 11, 12), date(2026, 1, 15)):
                    for ply in range(25):
                        args = ("demo-current", ply, cutoff, perspective)
                        with self.subTest(ply=ply, cutoff=cutoff, perspective=perspective):
                            self.assertEqual(actual.query(*args), reference.query(*args))
        self.assertEqual(max(candidate_sizes), CARD_BUDGET)
        self.assertLessEqual(max(loaded_sizes), MATCH_LIMIT + CARD_BUDGET)
        self.assertGreater(reference.query("demo-current", 8, date(2026, 1, 15), "as_known_then")["sampleSize"], MATCH_LIMIT)
