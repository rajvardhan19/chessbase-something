# Task ledger

Integrator-maintained. Status uses the values in `AGENT_TASK_TEMPLATE.md`. Evidence links point to the record that justifies the status.

| ID | Task | Status | Evidence / notes |
| --- | --- | --- | --- |
| P00 | Initialize repository and conventions | DONE | Scaffold per BUILD_PLAN boundaries; baseline commit `d06da5d` |
| P01 | Source rights and dependency review | DONE (initial inventory) | [LICENSES.md](LICENSES.md), [SOURCE_REVIEW.md](SOURCE_REVIEW.md); TWIC, FIDE, and Lichess adoption unresolved |
| P02 | Timelines, identities, evidence, contract examples | DONE for fixture slice | [packages/contracts](../packages/contracts/README.md). Production contract freeze still open |
| P03 | Approved tiny corpus and edge-case fixtures | DONE (synthetic) | [data/fixtures](../data/fixtures/README.md); authored fiction only |
| P04 | Ingestion and storage/query spike | DONE | Completed by P11: [storage-spike.md](milestones/storage-spike.md). Storage choice D009 |
| P05 | Viewer and comparison against fixtures | DONE | e2e journeys in `tests/e2e/` |
| P06 | Replay and history endpoints | DONE for fixture | Read-only FastAPI over the generated fixture; no durable event log yet |
| P07 | Deterministic connection cards | DONE (revised in P09) | Story-moment rules, D007 |
| P08 | Local creator card queue and overlay preview | DONE | Local storage only; overlay is a same-origin preview |
| P09 | Integrate and review first demonstration | DONE | [M1-first-demo-review.md](milestones/M1-first-demo-review.md) |
| P11 | Local databases and warm/cold storage benchmark (F1) | DONE | [storage-spike.md](milestones/storage-spike.md); decisions D009–D011 |
| P15 | Serve history from PostgreSQL | DONE | `HISTORY_BACKEND=postgres`; parity test across plies, perspectives, and cutoffs; e2e passes on both backends; D013 |

## Next tasks

Proposed from the P09 and P11 follow-ups. Each needs a filled `AGENT_TASK_TEMPLATE.md` before dispatch.

| ID | Task | Owner role | Depends on |
| --- | --- | --- | --- |
| P10 | Independent review of story-triggering temporal behavior (F10) | Verification | P09 |
| P12 | Owner decision on Lichess broadcast exports; if adopted, implement attribution and ShareAlike handling (F2) | Product owner, then data | — |
| P13 | Server-side visible-time boundary for game/stream endpoints (F3) | Backend | P02 revision |
| P14 | CI running `npm test` and `npm run test:e2e` (F7, F9) | Integrator | — |
| P16 | Bulk-load path for large historical imports (load without secondary indexes, then build them) and incremental rollup maintenance in `apply()` | Data | D010 |
| P17 | Repeat the storage benchmark on a real corpus once P12 approves a source | Data | P12 |
| P18 | Evidence and source records in PostgreSQL (today the evidence registry and relationships still come from the fixture bundle; relationships move to Neo4j in M7) | Data / backend | D009 |
| P19 | Reduce per-request queries on the PostgreSQL path (about 10 round trips, ~19 ms per context request locally) and bound story-candidate scans for popular positions on a real corpus (F6) | Backend | P17 |
