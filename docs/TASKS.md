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
| P10 | Independent review of story-triggering temporal behavior (F10) | DONE | [P10-temporal-review.md](milestones/P10-temporal-review.md); repeated-position false stories fixed in both history sources, positive/negative regressions pass |
| P14 | CI running unit, build, parity, and browser checks (F7, F9) | DONE (local validation) | [.github/workflows/ci.yml](../.github/workflows/ci.yml), [CI runbook](CI.md); hosted run pending a Git remote |
| P18 | Persist source/evidence records and return authoritative provenance | DONE (fixture integration) | [P18-durable-evidence.md](milestones/P18-durable-evidence.md); additive backfill, guarded metadata writes, source snapshots, database and browser checks |
| P13 | Server-side visible-time boundary for replay and game endpoints (F3) | DONE (fixture integration) | [P13-visible-time.md](milestones/P13-visible-time.md); filtered prefixes, scoped history, server release ceiling, 13 browser journeys on both backends |
| P16 | Bulk historical import and incremental sparse rollups | DONE (local ingestion) | [P16-bulk-import.md](milestones/P16-bulk-import.md); atomic streamed load, deferred indexes, correction and threshold checks, isolated database verification |

## Next tasks

Proposed from the P09 and P11 follow-ups. Each needs a filled `AGENT_TASK_TEMPLATE.md` before dispatch.

| ID | Task | Owner role | Depends on |
| --- | --- | --- | --- |
| P12 | Lichess selected for championship preview (D022); source attribution implemented there. Historical corpus adoption and combined-dataset/export policy remain open | Product owner, then data | P20 |
| P17 | Repeat the storage benchmark on a real corpus once P12 approves a source | Data | P12 |
| P19 | IN PROGRESS: [P19a snapshots](milestones/P19a-read-snapshots.md) , [P19b story materialization](milestones/P19b-story-budget.md), and [P19c query limits](milestones/P19c-query-limits.md) complete; scalable provenance validation and performance measurement remain (F6) | Backend | P17 for real-corpus measurement |
| P20 | IN PROGRESS: [championship live/history pilot](tasks/P20-championship.md) implemented; stream revisions, 14 reviewed historical games, and real comparison cards work locally. Supervision, broader corpus, creator integration, and deployment remain | Integrator | P12 source rules |

- P21 connection atlas: local interactive prototype implemented; corpus expansion and sourced opening taxonomy remain. See [P21](tasks/P21-connection-atlas.md).
