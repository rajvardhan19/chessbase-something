# P18 Durable evidence and source records

Owner: root integrator for API/contracts/tests; data worker for PostgreSQL schema and provenance loading; frontend worker for evidence display and creator snapshots. Depends on P15 and P10. Status: DONE for fixture integration. The workers reached usage limits after partial implementation; root completed integration and verification.

Outcome: PostgreSQL-backed history uses persisted evidence metadata for relationship eligibility and visible source details. Missing or inconsistent provenance fails explicitly rather than being silently filled from fixture evidence. The in-memory fixture remains a supported no-database demo.

Scope: additive `sources` and `evidence` tables; idempotent provenance upserts; non-destructive existing-fixture metadata backfill; runtime evidence lookup; referenced evidence included in context responses; creator saves retain the evidence snapshot used when saved. Relationship topology remains in the fixture until M7. No real data ingestion, license decisions, or public deployment.

Ownership: data worker owns `services/ingestion/stores/postgres.mjs`, provenance helper/loader, `load-fixture.mjs`, and new provenance tests; frontend worker owns `apps/web/**` except package manifests; root owns Python API/tests, shared contracts, package scripts, docs, and integration.

Contract: Evidence's existing fields stay unchanged. ContextResponse adds required `evidence: Evidence[]`, containing records referenced by returned cards/matches only. Sources are internal registry records `{id,title,uri,license,synthetic}`. Persist evidence with a source ID and original locator; fixture source ID is `authored-fixture`. Existing source rights remain pending for non-fixture data.

Acceptance: repeated metadata import is idempotent; game counts unchanged by backfill; missing evidence and known/publication mismatch rejected by served PostgreSQL history; published-day eligibility cannot drift from aggregate known dates; persisted evidence changes appear in context while replay fixture metadata cannot override them; saved cards preserve source snapshots across reloads. Tests run on named isolated test databases; app database backfill only adds validated fixture provenance.

Handoff: report files, checks, migration/backfill commands, rollback limits, and remaining production gates. Preserve all uncommitted P10/P14 work.
