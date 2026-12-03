# P19a Consistent response snapshots

Completed 2026-12-02 as the first bounded slice of P19. P19 itself remains in progress; source-dependent measurements remain P17/P12.

Every PostgreSQL data route now uses a read-only repeatable-read transaction. Nested engine calls reuse the connection and successful provenance validation. Direct context queries also use a snapshot. Fixture mode provides the equivalent no-op session interface. Eligible count and evidence references now use one query.

This avoids mixed-version responses during concurrent imports or source corrections and removes duplicate route/engine provenance checks. Validation still runs on every response; no stale cross-request validation cache was introduced. Transactions add begin/commit commands, so fewer SELECT queries should not be described as a measured latency improvement.

Verification:

- API behavior suite: 53 passed; optional database tests skipped there.
- PostgreSQL parity/evidence suite: 15 passed, including a metadata correction committed during a response, freshness of the next request, single validation per context request, read-only enforcement, and cleanup after a failed transaction.
- PostgreSQL browser journeys: 13 passed.
- Diff whitespace checks passed. CI already includes the expanded evidence suite.

No app database mutation, external corpus ingestion, schema migration, or deployment was required. Whole-corpus provenance scanning, bounded story selection, and representative performance measurements remain open. Separate HTTP requests can see different committed versions; a future live revision protocol must coordinate them if needed. Thread-local sessions are suitable for the current synchronous handlers, not a future async implementation without changes.
