# Task ledger

Integrator-maintained. Status uses the values in `AGENT_TASK_TEMPLATE.md`. Evidence links point to the record that justifies the status.

| ID | Task | Status | Evidence / notes |
| --- | --- | --- | --- |
| P00 | Initialize repository and conventions | DONE | Scaffold per BUILD_PLAN boundaries; `git init` run, no commits yet |
| P01 | Source rights and dependency review | DONE (initial inventory) | [LICENSES.md](LICENSES.md), [SOURCE_REVIEW.md](SOURCE_REVIEW.md); TWIC, FIDE, and Lichess adoption unresolved |
| P02 | Timelines, identities, evidence, contract examples | DONE for fixture slice | [packages/contracts](../packages/contracts/README.md). Production contract freeze still open |
| P03 | Approved tiny corpus and edge-case fixtures | DONE (synthetic) | [data/fixtures](../data/fixtures/README.md); authored fiction only |
| P04 | Ingestion and storage/query spike | PARTIAL | In-process correctness tests pass; Neo4j/PostgreSQL benchmark blocked (Docker daemon unavailable). [fixture-benchmark.json](milestones/fixture-benchmark.json) is explicitly not a DB benchmark |
| P05 | Viewer and comparison against fixtures | DONE | e2e journeys in `tests/e2e/` |
| P06 | Replay and history endpoints | DONE for fixture | Read-only FastAPI over the generated fixture; no durable event log yet |
| P07 | Deterministic connection cards | DONE (revised in P09) | Story-moment rules, D007 |
| P08 | Local creator card queue and overlay preview | DONE | Local storage only; overlay is a same-origin preview |
| P09 | Integrate and review first demonstration | DONE | [M1-first-demo-review.md](milestones/M1-first-demo-review.md) |

## Next tasks

Proposed from the P09 follow-ups. Each needs a filled `AGENT_TASK_TEMPLATE.md` before dispatch.

| ID | Task | Owner role | Depends on |
| --- | --- | --- | --- |
| P10 | Independent review of story-triggering temporal behavior (F10) | Verification | P09 |
| P11 | Start Docker, apply Neo4j/PostgreSQL schema, run warm/cold position benchmark (F1) | Data | Docker daemon |
| P12 | Owner decision on Lichess broadcast exports; if adopted, implement attribution and ShareAlike handling (F2) | Product owner, then data | — |
| P13 | Server-side visible-time boundary for game/stream endpoints (F3) | Backend | P02 revision |
| P14 | CI running `npm test` and `npm run test:e2e` (F7, F9) | Integrator | First commit |
