# Fixture API

Run from the repository root after generating fixtures and installing `requirements.txt` into `.venv`:

```sh
.venv/bin/python -m uvicorn services.api.app:app --host 127.0.0.1 --port 8000
```

The API is read-only and loads `data/fixtures/demo.json` once per process. Restart after regenerating it. `/docs` describes query validation. Missing fixture data returns 503 on data routes; `/health` reports whether it exists and which history backend is active.

## History backends

The replayed game always comes from the replay bundle (`/fixture`). History, meaning eligible earlier games, matches, next-move statistics, novelty, and story-moment candidates, comes from a `HistorySource` (`history.py`):

- `fixture` (default): in memory from the same fixture file. No database needed.
- `postgres`: the PostgreSQL projection (D009, D010). Start the databases, then `npm run db:load` to load the fixture into `chess_intelligence`. Then run with `HISTORY_BACKEND=postgres` (environment or `.env`). Connection settings are read from `.env` (`POSTGRES_*`). If the database is unreachable, data routes return 503.

Both produce identical responses; `tests/test_postgres_parity.py` checks this across all plies, perspectives, and boundary cutoffs (`STORE_TESTS=1`). PostgreSQL next-move counts come from daily aggregates, which include every stored game. The engine therefore subtracts the replayed game's own contribution when a retrospective cutoff falls after it; otherwise its future moves would leak. The served database must contain only evidence-linked games; the backend refuses to start otherwise. Benchmarks and tests use the separate `chess_spike`, `chess_test`, and `chess_api_test` databases.

`/games/{id}` is served by the active backend. Database games carry normalized four-field FENs and `elapsedMs: null`, because historical timing is unknown.

The context engine verifies normalized board fields alongside the position key, counts each historical game once per continuation, applies exclusive game/source cutoffs, and checks relationship validity and publication dates. Top-level `matches` are anchored at the visible current position, so their `firstDivergencePly` is null: future continuation differences are not exposed, and different earlier move orders are labeled transpositions instead.

Context cards are story moments (see D007 in `docs/DECISIONS.md`): transposition joins, departures from a participant's or connected player's line, and the first novelty. Only plies up to the visible ply are read. Departure cards set `firstDivergencePly` to the visible ply that left the line. `MIN_STORY_PLY` and `CARD_BUDGET` in `context.py` are the tunable thresholds.

All source records are authored fiction. `/fixture` and `/games/{id}` intentionally expose prerecorded fixture data. The UI can prevent accidental spoilers but this is not a secure live feed and offers no anti-cheating boundary. Authentication, production persistence, ingestion, pagination, engine analysis, and live revisions are not implemented here.

Run behavior checks:

```sh
.venv/bin/python -m unittest discover -s services/api/tests -v
STORE_TESTS=1 .venv/bin/python -m unittest services.api.tests.test_postgres_parity   # needs local PostgreSQL
```

The isolated tests use symbolic board identities to exercise temporal and aggregation behavior; legal move generation is verified by the separate ingestion tests.
