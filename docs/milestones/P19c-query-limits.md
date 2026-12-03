# P19c Database query limits

Completed 2026-12-02. P19 remains in progress for scalable provenance verification and representative performance measurements.

PostgreSQL reads now use a transaction-local five-second statement timeout, tunable through `HISTORY_STATEMENT_TIMEOUT_MS` in the range 1–60,000 ms. Waiting for a pooled connection is limited to two seconds. Cancellation or saturation produces HTTP 503 with Retry-After and no partial data. Transactions roll back, failed connections are discarded, and subsequent requests can recover. Initialization failures preserve the same retryable contract.

Verification:

- 56 non-database API checks passed before the additional startup regression; all four pool/configuration/startup tests then passed.
- All 18 PostgreSQL parity, evidence, timeout, and story-budget checks passed. A real `pg_sleep` statement was cancelled under a short test timeout, followed by a successful request. Transaction-local cleanup was checked on a reused connection.
- All 14 PostgreSQL browser journeys passed, including a simulated 503 that clears partial story content and recovers through Retry.
- Diff whitespace checks passed. Existing CI discovers the pool tests and includes the expanded evidence/browser suites.

These limits bound individual SQL statements and pool-capacity waits. They do not impose a complete response deadline, connection-handshake timeout, row-scan budget, or storage limit. The provenance scan is still conservative and corpus-wide; larger valid corpora may require optimization rather than longer limits. No source adoption, schema migration, or app-data changes were made.
