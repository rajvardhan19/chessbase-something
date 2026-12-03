# P16 Bulk import and incremental rollups

Completed 2026-12-02. Scope: [task](../tasks/P16-bulk-import.md). Decision D018 implements D010. Usage: [ingestion runbook](../../services/ingestion/README.md).

## Delivered

- Explicit-destination NDJSON command, legal UCI reconstruction, provenance validation, and an async-iterable bulk-store API with bounded game batches.
- Empty-corpus enforcement and one atomic game-load transaction. Secondary query indexes are deferred until loading completes; primary keys remain for deduplication. Stream or record failures restore prior game tables and indexes.
- Sparse monthly rollups for popular position/move pairs, initially requiring 32 daily rows. Incremental writes refresh affected pairs atomically, including threshold crossings, removed continuations, result changes, and dates moving between months. Daily fallback preserves exact cutoff results for unrolled pairs.
- Expected-hash checks after acquiring the writer lock prevent stale concurrent deltas from double-counting records. Existing incremental imports remain idempotent and support corrections.
- CI coverage for the bulk CLI and database regressions.

## Verification

`npm test` passed: 20 non-database ingestion tests, 53 API tests, 10 web unit tests, and TypeScript. Optional database cases were skipped in that command and run separately where relevant.

The final bulk/provenance database run passed 19 tests, including nested cases and suite containers. The 1,000-record repeated-fiction smoke load used batches of 128 and completed its load in 553 ms on this local run. This is a batching/correctness check, not a representative performance benchmark or comparison with the incremental loader.

The API PostgreSQL parity/evidence suite passed all 12 tests. Tests used only their dedicated databases. Workflow YAML parsed and `git diff --check` passed. No UI changes were made, so browser journeys and production builds were not repeated for P16. Hosted CI remains pending a Git remote.

## Operational limits

The game corpus load is atomic; optional metadata preparation commits separately and survives a game-load failure. Use an empty staging database: exclusive table locks and transaction/WAL usage make this an offline initial load. It is not a resumable import. Memory is batch-bounded, but record size, total database storage, and WAL growth still need operational limits for a production importer.

The sparse threshold is provisional. Recomputing touched move pairs scans their daily history, and the correction index still has a storage cost. The Python API continues using daily aggregates; changing its query path requires separate measurement. P17's real-corpus benchmark depends on P12 source adoption; P19 remains query-cost hardening. No external data source was adopted or ingested, and the app's fixture database was not reset.
