# P18 Durable evidence and source records

Implemented 2026-12-01. PostgreSQL-backed context now resolves evidence from persisted records, while the database-free fixture path remains supported. All data is still authored fiction; no real corpus has been adopted.

## Delivered behavior

- Additive `sources` and `evidence` tables and transactional provenance upserts.
- A non-destructive `npm run db:provenance` upgrade for existing fixture databases. Fresh fixture loads include provenance before game import.
- Missing evidence, missing source references, and evidence/game publication mismatches are rejected rather than silently replaced with fixture data.
- Publication changes that would invalidate already-imported aggregate cutoff dates are blocked. Description updates can be applied without changing counts.
- Context responses include only evidence referenced by visible cards and matches. Database relationship metadata controls historical eligibility even if the replay bundle's evidence is absent or stale.
- Historical comparisons capture their source details on opening. Creator saves and overlays retain evidence snapshots across reloads and later source updates.
- Legacy creator v2 drafts retain their wording and selection, with missing source metadata clearly labeled; they are not backfilled with newer evidence.

## Local backfill

The application database `chess_intelligence` received one source and seven evidence records. Counts before and after were identical: five games, 58 positions, 100 occurrences, 95 daily rows, and 95 counted moves. No application game records or benchmark corpus were reset.

For another existing fixture database:

```sh
npm run db:provenance -- --database your_fixture_database
```

The command adds tables and upserts only fixture provenance. It cannot grant rights to an external source or repair arbitrary imported history. Do not use `npm run db:load` as a migration: that command replaces game data.

## Verification

- Default ingestion, API, web unit, and TypeScript checks pass.
- Eight provenance importer checks pass, including rollback, missing-source rejection, publication-date safeguards, idempotence, and unchanged counts.
- Twelve API/database checks pass, including the existing full parity matrix, repeated-position regressions, authoritative metadata, live metadata refresh, and invalid provenance returning 503. Tests use isolated `chess_api_test`, `chess_repetition_test`, and `chess_evidence_api_test` databases.
- PostgreSQL browser suite passes all ten journeys, including saved evidence surviving newer API metadata and a page reload.
- All nine existing fixture browser journeys pass, and the new snapshot journey passes separately on that backend. The final production build compiles and prerenders the viewer and overlay successfully.
- CI now includes provenance importer and evidence API checks. Hosted execution remains pending a Git remote.

An initial SQL quoting error in the new evidence reader was caught by the database tests and corrected before the successful runs. No database results are inferred from the in-memory tests.

## Boundaries and remaining work

Relationship topology is still supplied by the fixture; its graph persistence is M7. This is not a real-source ingestion or production schema milestone. The server-side visible-time boundary remains P13, and source adoption remains P12.

Request-time provenance validation currently scans the served games for invalid references and dates. Its scale cost is not covered by the earlier P11 benchmark and must be remeasured under P19. Reads across a context request do not yet use one database snapshot; concurrent ingestion/read consistency remains production work. Metadata publication corrections involving existing games need an atomic evidence-plus-aggregate rebuild path rather than a manual sequence of updates.

Saved source snapshots are intentionally immutable editorial records. A future source-review/removal workflow must separately address saved artifacts. No new dependencies, external messages, deployment, or public data redistribution were introduced.

Evidence descriptions currently represent the latest curated metadata for an evidence record. They are not a versioned archive of every public revision. Strict reconstruction of historical source wording will require revision timestamps and temporal version selection before real-source adoption; creator snapshots preserve save-time wording only.
