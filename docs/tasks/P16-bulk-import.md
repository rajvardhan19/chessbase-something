# P16 Bulk import and incremental rollups

Owner: root integrator. Status: DONE (local ingestion). Depends on D010 and existing provenance rules.

Deliver an initial PostgreSQL loader that consumes bounded batches, delays secondary query indexes until the load finishes, and refuses populated corpora. Preserve primary-key deduplication, position identity checks, evidence validation, and atomic rollback. Keep the existing incremental importer for corrections.

Maintain monthly rollups for popular move pairs as required by D010, with exact daily fallback for other pairs. Correct result changes, removed continuations, date changes, and threshold crossings in the same transaction as canonical records. Reject stale precomputed deltas rather than double-counting concurrent imports.

Expose a local NDJSON command with an explicit destination database. Do not download or approve external sources. Test isolated databases, command input validation, rollback, parity with a fresh rebuild, and a multi-batch smoke load. Add checks to existing CI and document operational limits.

Verification and limits: [P16 milestone](../milestones/P16-bulk-import.md).
