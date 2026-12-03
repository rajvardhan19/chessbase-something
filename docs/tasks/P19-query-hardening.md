# P19 Query hardening

Owner: root integrator. Status: IN PROGRESS; P19a snapshot slice DONE; see [verification](../milestones/P19a-read-snapshots.md). Real-corpus measurement remains dependent on P17/P12.

P19a: give each synchronous data response a read-only repeatable-read PostgreSQL snapshot. Reuse it across route, engine, and history queries; validate provenance once within that snapshot. Combine eligible count and evidence references into one query. Preserve fixture behavior and exact payload parity. Test concurrent metadata edits, fresh subsequent responses, read-only enforcement, cleanup after failure, and database/browser regressions.

Remaining P19 scope: scalable replacement for whole-corpus provenance validation, bounded story candidate scans without changing ranking, further round-trip reduction, and representative performance measurements. Do not mark P19 complete based on this first slice.

P19b: select exact per-game winners and global story budget inside PostgreSQL before game materialization. Validate against the unbounded fixture engine on a 95-game corpus, repeated-position regressions, and browser journeys. Do not equate bounded output with bounded database scan cost.

P19b complete: [verification and limits](../milestones/P19b-story-budget.md). P19 remains IN PROGRESS for scalable provenance validation, internal scan limits, and measurement.

P19c: bound each PostgreSQL statement and pool-capacity wait; map cancellation to a retryable 503 with no partial response. Keep timeouts transaction-local and verify recovery after cancellation and pool saturation. This is not a whole-response deadline or a replacement for scalable provenance constraints.

P19c complete: [verification and limits](../milestones/P19c-query-limits.md). Whole-corpus provenance validation and real-corpus performance work remain open.
