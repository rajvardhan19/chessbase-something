# Historical imports

The local demonstration uses authored fictional data. These commands do not establish rights to external games or source metadata; source adoption remains P12.

## Initial bulk load

```sh
npm run db:bulk -- --database chess_import_staging --input /absolute/path/games.ndjson --metadata /absolute/path/metadata.json --batch 500
```

The database argument is mandatory. The command creates the named database if needed and refuses a populated game corpus. It never resets an existing corpus. Use an empty staging database rather than the running viewer's database: the load holds exclusive game-table locks until commit.

Input is one canonical record per line. For example:

```json
{"id":"fictional-example","date":"2025-01-01","known":"2025-01-02","result":"*","whiteId":"fictional-white","blackId":"fictional-black","source":"authored-fixture","synthetic":true,"evidenceId":"fictional-game-source","eventId":null,"title":"Fictional example","moves":"e2e4 e7e5 g1f3"}
```

Moves are space-separated UCI from the standard starting position. The reader reconstructs legal positions instead of trusting supplied hashes or boards. Dates must be valid ISO days, known must not precede play, synthetic status must be explicit, and each record needs evidence. Variant games and custom starting positions are not supported by this canonical format.

Optional metadata is a JSON object with `sources`, `evidence`, and optionally `players`, using the structures accepted by `upsertProvenance` and `upsertPlayers`. Every game's evidence must already exist with a matching publication date. Source metadata includes title, URI, license-status text, and synthetic status. Existing metadata can instead be prepared separately; omitting the file does not bypass validation. Metadata preparation commits separately and survives a failed game load.

`PostgresStore.bulkLoad(asyncIterable, { batchSize: 500, minDailyRows: 32 })` bounds in-memory game batches. It keeps primary keys for identity/deduplication, defers the occurrence and daily-query secondary indexes, and builds indexes and rollups before committing. Last record per ID wins, including corrections across batches. A malformed later record, interrupted input stream, or database error rolls back all game batches and index changes. The loader uses existing batched UNNEST writes; it does not add a COPY dependency.

One transaction protects the complete initial load. Transaction/WAL size and disk requirements still grow with the corpus; this is an offline load, not a resumable online import. The 1,000-record smoke test verifies batching, not representative large-corpus performance. P17 must remeasure with an approved corpus.

## Corrections and sparse rollups

Use `importGames(store, projections, games)` for an existing corpus. It computes content-hash changes and subtracts replaced games' contributions. PostgreSQL serializes writers with the evidence lock and verifies expected prior hashes inside the write transaction; a stale batch fails with a retry message. Retry the import from its input to recompute the delta. Independent external projections still require rebuilding after a projection failure following the canonical commit.

`refreshRollups()` creates the initial sparse rollup with a persisted threshold of 32 daily rows per `(position, move)` pair. `refreshRollups(null, threshold)` explicitly rebuilds with another positive threshold; 32 is provisional pending real-corpus measurement. A threshold of 1 reproduces the former all-move benchmark. Legacy all-move rollups without a policy retain threshold 1 during updates until explicitly rebuilt.

After initialization, `apply()` refreshes only affected move pairs, covering all their months so threshold crossings, date changes, removed moves, and result changes remain exact. Updates are atomic with daily aggregates and game records. `nextMovesRollup()` combines prior months with the cutoff month's exact daily rows and uses daily-only counts for unrolled pairs. The served Python API continues using its existing daily query path; switching it to rollups is separate measured optimization work.

## Verification

```sh
npm run test:data
npm run test:bulk
npm run test:provenance
```

Database checks are opt-in. Bulk tests reset only `chess_bulk_test` and `chess_bulk_reference_test`; provenance tests use `chess_provenance_test`. Existing app data is not used. The bulk suite covers rollback, rebuild parity, corrections, idempotence, stale deltas, sparse threshold crossings, the CLI, and 1,000 streamed fictional records. CI runs these in disposable PostgreSQL.
