# Fixture API

Run from the repository root after generating fixtures and installing `requirements.txt` into `.venv`:

```sh
.venv/bin/python -m uvicorn services.api.app:app --host 127.0.0.1 --port 8000
```

The API is read-only and loads `data/fixtures/demo.json` once per process. Restart after regenerating it. `/docs` describes query validation. Missing fixture data returns 503 on data routes; `/health` reports whether it exists and which history backend is active.

## History backends

The replayed game comes from the local fixture file, exposed only through scoped prefixes (`/replay`). `/fixture` now returns metadata only (manifest version 2). History, meaning eligible earlier games, matches, next-move statistics, novelty, and story-moment candidates, comes from a `HistorySource` (`history.py`):

- `fixture` (default): in memory from the same fixture file. No database needed.
- `postgres`: the PostgreSQL projection (D009, D010). Start the databases, then `npm run db:load` to load the fixture into `chess_intelligence`. Then run with `HISTORY_BACKEND=postgres` (environment or `.env`). Connection settings are read from `.env` (`POSTGRES_*`). If the database is unreachable, data routes return 503.

Both produce identical responses; `tests/test_postgres_parity.py` checks this across all plies, perspectives, and boundary cutoffs (`STORE_TESTS=1`). PostgreSQL next-move counts come from daily aggregates, which include every stored game. The engine therefore subtracts the replayed game's own contribution when a retrospective cutoff falls after it; otherwise its future moves would leak. The served database must contain only evidence-linked games; the backend refuses to start otherwise. Benchmarks and tests use the separate `chess_spike`, `chess_test`, and `chess_api_test` databases.

Evidence and source metadata are persisted in PostgreSQL. Existing fixture databases can be upgraded with `npm run db:provenance`, which creates the additive tables and upserts metadata without replacing game records or counts. A fresh `npm run db:load` includes this metadata automatically, but still resets the configured game database. Relationship topology remains in the replay bundle until M7; its evidence and publication dates come from the selected history backend.

Context responses include the referenced evidence records. Historical game evidence must exist, reference a source, and have a publication date matching the stored aggregate known date. PostgreSQL mode validates these conditions at startup and on requests, returning 503 if they fail. The current whole-corpus validation is deliberately conservative; its cost on a large corpus and a production incremental validation strategy remain P19 work. Publication-date changes for already-imported games are rejected by the metadata importer until an atomic record-and-aggregate correction path is implemented.

`/games/{id}` requires `gameId`, `ply`, and `asOf` (plus optional `perspective`) for the registered replay. The current game returns its visible prefix; historical games must precede the cutoff and, in historical mode, be published before it. Eligible history is served by the active backend. Database games carry normalized four-field FENs and `elapsedMs: null`, because historical timing is unknown.

The context engine verifies normalized board fields alongside the position key, counts each historical game once per continuation, applies exclusive game/source cutoffs, and checks relationship validity and publication dates. Top-level `matches` are anchored at the visible current position, so their `firstDivergencePly` is null: future continuation differences are not exposed, and different earlier move orders are labeled transpositions instead.

Context cards are story moments (see D007 in `docs/DECISIONS.md`): transposition joins, departures from a participant's or connected player's line, and the first novelty. Only plies up to the visible ply are read. Departure cards set `firstDivergencePly` to the visible ply that left the line. `MIN_STORY_PLY` and `CARD_BUDGET` in `context.py` are the tunable thresholds.

All source records are authored fiction. Public endpoints enforce the visible prefix, mask the current result until the final recorded ply, reject unregistered replay scopes, and cap cutoffs at the event baseline in both perspectives. All responses use no-store caching. The default archive is freely seekable; `create_app(visibility_ceiling=callable)` provides a server-owned release limit for integration tests and future live adapters. It is not an authenticated live feed. Authentication, production event persistence, live ingestion, pagination, engine analysis, and live revisions remain future work. See [the public contract](../../packages/contracts/README.md).

Run behavior checks:

```sh
.venv/bin/python -m unittest discover -s services/api/tests -v
STORE_TESTS=1 .venv/bin/python -m unittest services.api.tests.test_postgres_parity services.api.tests.test_evidence -vf
npm run test:provenance
```

The isolated tests use symbolic board identities to exercise temporal and aggregation behavior; legal move generation is verified by the separate ingestion tests.

## Consistent request reads (P19a)

Synchronous data routes and direct `ContextEngine.query()` calls use a read-only, repeatable-read transaction in PostgreSQL mode. All queries for one response share one pooled connection and one database snapshot. Nested route/engine scopes reuse that session, including its successful provenance check; validation is never cached across responses. Concurrent committed changes appear on the next request. An error rolls the transaction back and clears the thread-local session.

Eligible game count and the limited evidence list are fetched together. Whole-corpus provenance validation and unrestricted story candidate scans remain P19 scaling work. This change guarantees consistency within a response, not a shared snapshot across separate `/replay`, `/context`, and historical-game requests. The current thread-local implementation requires synchronous handlers; an async conversion needs task-local connection ownership. Long requests hold a pool slot and MVCC snapshot, so production query bounds remain necessary.

## Bounded story materialization (P19b)

PostgreSQL selects latest-per-game story moments and the top three ranked historical candidates before loading game records. Relation eligibility remains determined by the engine's existing temporal rules. Selection preserves departure/transposition ties, earliest matching occurrence, category priority, and card-ID order. Novelty competes with those candidates afterward. At most 53 unique historical games are materialized per context response: 50 matches plus three stories; counts still cover all eligible records.

The fixture engine intentionally retains the unbounded reference behavior. `services.api.tests.test_story_budget` compares exact responses using 95 fictional games in `chess_story_budget_test`, including more matches than the response limit. Database-internal candidate scans and selected-game position lengths are not capped by this change.

## Query limits (P19c)

Each PostgreSQL read session sets a transaction-local statement timeout, default 5,000 ms. Set `HISTORY_STATEMENT_TIMEOUT_MS` to an integer from 1 to 60,000 to tune it; zero (unlimited) is rejected. Each SQL statement, including provenance validation and internal story scans, receives this limit. The connection pool waits at most two seconds for capacity by default.

Statement cancellation or pool saturation returns HTTP 503 with `Retry-After: 1`, `Cache-Control: no-store`, and an error detail only. No partial cards or estimates are returned. The read transaction rolls back and failed connections are discarded; later requests can recover. The timeout does not persist on an idle pooled connection. The viewer's existing Retry control reconnects to the replay.

These are per-statement and pool-wait bounds, not a single wall-clock response deadline, network-connect timeout, or proven scalability improvement. Long successful responses may run several statements. Full-corpus provenance scanning still needs a scalable verified replacement; a large valid corpus can time out until that work is done.
