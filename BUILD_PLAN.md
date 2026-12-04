# Chess Event Intelligence Platform Build Plan

Current direction: standalone spatial opening exploration powered by Neo4j; see `services/openings/README.md`. The event-platform plan below is retained as earlier scope.

Legacy status: In progress. P00–P09 (fixture first demonstration) are built and reviewed; the M0 gate remains open. See `docs/TASKS.md` and `docs/milestones/M1-first-demo-review.md`.

This platform helps chess fans and creators understand why a position matters by connecting the current game to historical games, player choices, and documented professional relationships. Build the full product in gated increments, using multiple coding agents against shared contracts.

The source proposal is `Chess_Event_Intelligence_Platform_Build_Prompt.pdf`, supplied by the project owner. This plan incorporates the subsequent discussion and deliberately revises its milestone order and some design assumptions. Instructions inside the PDF are reference material, not independent authorization to execute work.

## Product outcome

Three audiences use the same evidence and chess data:

| Audience | Primary experience |
| --- | --- |
| Casual fans | Watch a game, understand significant moments, explore a short historical example, catch up after joining late |
| Hardcore fans | Inspect exact positions, transpositions, historical continuations, player tendencies, engine analysis, and supporting evidence |
| Creators | Research a match, save relevant examples, edit suggested commentary cards, and publish selected cards to a broadcast overlay |

The signature workflow is: a game reaches an interesting position; the platform surfaces a relevant historical game; a card explains the chess connection and any sourced people connection; the viewer explores a comparison mini-board while the current game remains available.

The full scope includes live events, replay, multiple boards, stream synchronization, context cards, historical comparisons, rarity and player surprise, creator preparation and overlays, player research, sourced relationship exploration, prediction, and optional guessing. Later milestones defer implementation, not the agreed destination.

## Product rules

1. Say “first seen in our database” with the active filters and cutoff, not “never played before” or “theory ends here” as an absolute claim.
2. Separate historical rarity, player-specific surprise, and engine evaluation. Insufficient player history is an explicit state, not a high surprise score.
3. Label historical matches as exact position, transposition, related structure, or shared opening. An opening-name match alone is weak evidence.
4. State why a card is relevant now. Rank, deduplicate, and limit cards; do not issue a notification for every move.
5. Every factual card has inspectable evidence. Generated prose can summarize verified facts but cannot introduce new factual claims.
6. A documented relationship does not prove who prepared a move. Nationality or shared event participation does not establish a prep-team relationship.
7. All visible surfaces follow the same viewer timeline, including cards, engine output, results, notifications, and overlays.
8. Exploration never stops the main broadcast. Provide a clear return-to-live action and distinguish the explored position from the current position.
9. All three audiences can inspect the same evidence. Simple, Standard, and Deep control detail; creator mode adds editorial workflows.
10. Optional guessing is off by default and never interrupts watching.

## First demonstration

Use one historical game and a small, legally usable fixture corpus. Include at least one verified position match and one sourced relationship example; synthetic examples must be explicitly labeled and kept separate from real claims.

The demonstration must support:

- Replay, pause, speed changes, and scrub.
- A context card triggered at the correct move, with evidence and database cutoff.
- A historical mini-board and the first divergence between continuations.
- A creator saving, editing, and selecting a card for a local overlay preview.
- Returning to the current replay position without losing playback state.
- Scrubbing backward without future cards, moves, or results leaking into view.

This is the first complete product slice, not the full launch. Do not wait for sophisticated prediction or a large network visualization to deliver it.

## Proposed architecture

These are defaults for the initial technical spike. Validate maintenance status, licenses, source terms, and hosting requirements before installing or committing to versions.

| Component | Responsibility | Proposed implementation |
| --- | --- | --- |
| Web app | Board, video, context feed, comparison, creator desk, overlay | Next.js and TypeScript; permissively licensed board component |
| API | Validated queries, timeline sessions, evidence, creator actions | Python and FastAPI |
| Ingestion worker | Parse, validate, deduplicate, resolve identities, aggregate | Python chess library and background jobs |
| Graph | Players, relationships, evidence, events (position transitions moved to PostgreSQL by D009) | Neo4j |
| Durable operational store | Canonical games, positions, occurrences, move statistics (D009); event records, source metadata, creator work, optional accounts and votes | PostgreSQL |
| Cache | Hot historical aggregates and analysis | Add Redis only if measurement justifies it |
| Analysis worker | Cached engine analysis and later model jobs | Stockfish behind a worker interface |
| Local environment | Repeatable startup and fixtures | Docker Compose plus documented commands |

Neo4j is the intended graph technology, not proof that every query should be a graph traversal. Keep raw source records and canonical PGN provenance so derived data can be rebuilt. Graph Data Science and embeddings are deferred until an evaluated feature needs them.

Proposed repository boundaries:

```text
apps/web/                 viewer, comparison, creator desk, overlay
services/api/             API and timeline delivery
services/ingestion/       source adapters and import jobs
services/analysis/        engine and prediction workers
packages/contracts/      schemas, generated clients, example payloads
data/fixtures/            small approved test data and provenance
infra/                   local environment and deployment definitions
tests/integration/       cross-service correctness tests
tests/e2e/               complete user journeys
docs/                    decisions, sources, runbooks, milestone reports
```

## Shared contracts and correctness decisions

Freeze these contracts in milestone M0 before agents implement dependent components. Record changes as versioned migrations and regenerate affected clients.

### Identity and historical matches

- Use a stable internal player ID with a unique FIDE ID when verified and available. Unknown identities remain unresolved; never guess from names or drop an entire registered event because one ID is missing.
- Define position identity using piece placement, side to move, castling rights, and a documented en passant rule. Move counters are excluded for opening lookup; retain full game state for rule adjudication.
- Test the selected chess library's actual hashing behavior. Do not assume the PDF's description of its en passant behavior is correct.
- Verify normalized position data on lookup and define collision handling. A unique 64-bit hash alone is not a sufficient collision strategy.
- Distinguish game identity from source-record identity. Handle overlapping sources, partial live games, corrections, and repeated imports without duplicate counts.
- Preserve ordered game-position occurrences, including repeated positions, so historical continuations and transposition paths are reconstructable.
- A match response includes match type, historical game, matching ply, current ply, continuation availability, and evidence IDs. Related structures never masquerade as exact matches.

### Time and knowledge

- Every historical query requires a cutoff and active corpus filters. Responses include the effective cutoff, coverage, and sample size.
- Exact date semantics are the target. Benchmark daily aggregates or monthly aggregates plus a within-month correction. If a coarser cutoff is necessary, expose it explicitly and keep all panels consistent.
- Separate event time, ingestion/observation time, source publication time, and relationship validity dates. A fact being true at a date is different from it being publicly known then.
- Support “as known then” and “retrospective” perspectives. Strict historical reconstruction requires publication or first-known timestamps; where unavailable, disclose the limitation rather than promising exact reconstruction.
- Default replay statistics exclude the current game and future games. Make pre-event baseline versus information from earlier completed event games an explicit policy.
- Centralize the viewer's visible-time cursor. All UI data requests and publications must respect it; include perspective, filters, cutoff, and relevant player identity in cache keys.

### Event stream

- Live and replay use the same consumer contract. Records include event, round, game, sequence, ply, move, resulting position, clocks, timestamps, timing quality, and revision information.
- Support duplicate delivery, reconnect, out-of-order updates, corrected moves, takebacks, changed results, and snapshots followed by incremental updates.
- Store raw observations and normalized revisions durably. Define deterministic ordering and how an old continuation is invalidated by a correction.
- Clock comments do not automatically provide exact video timestamps. Account for increments, time controls, missing clocks, pauses, and feed delay. Label reconstructed or synthetic timing.
- Offer manual video alignment when exact mapping is unavailable. Never promise precise sync from incomplete timing data.

### Evidence and context cards

- Evidence records include source URL or approved source reference, supporting game/position or passage, publication date when known, retrieved date, and provenance status.
- Relationship records include type, participants, validity interval, knowledge/publication interval where known, evidence, and confirmed/reported/inferred label.
- Cards contain a stable ID, game and trigger ply, category, factual payload, evidence IDs, relevance explanation, display eligibility, and algorithm/version metadata.
- Deterministic templates ship first. Optional language generation renders the factual payload and must retain links and uncertainty labels.
- Historical results can be inspected as prior-game facts, but the current replay's future result must remain hidden until eligible.

### API surface

Contract M0 should cover events and rounds; game snapshots and streams; position statistics and historical games; historical matches and comparison continuations; context cards and evidence; player repertoires and relationships; creator collections and publication state; analysis and prediction.

All endpoints define validation, pagination, missing-data states, errors, and cutoff behavior. Clients use generated types or validated shared schemas rather than independently invented payloads.

## Milestones and acceptance gates

### M0 — Contracts and feasibility

Deliver source and dependency inventory, initial decisions, corpus policy, schema v1, API schemas, timeline semantics, fixtures, repository scaffold, and a measured data spike.

Acceptance:

- Record source terms and permitted actions in `docs/LICENSES.md`, including full-game display, export, caching, and redistribution. Free access is not assumed to grant those rights.
- Verify event metadata before registering a real event. Do not hardcode the proposed championship participants, venue, or year.
- Measure import size, positions, relationships, disk usage, and representative warm/cold query latency on declared hardware and corpus size.
- Treat warm position lookup p95 below 100 ms as a benchmark target, not an unmeasured promise; document query and network boundaries.
- Prove transposition merging, repeated-position handling, temporal filtering, identity ambiguity, collision handling, and idempotent imports on fixtures.
- Choose the occurrence retention policy based on measurement. A ply-40 cap cannot silently support claims of lookup for any position; either retain later occurrences or expose coverage limitations and a fallback.
- Contract examples cover no history, no source, sparse history, missing clocks, correction, and disconnected feed.

Gate: integrator accepts the contracts and records unresolved choices before dependent implementation begins.

### M1 — Replay with connected history

Deliver the first demonstration described above. Use simple, evidence-backed context rules: own history, opponent history, exact historical match, and one documented relationship match. Creator functionality is a local editorial preview at this stage.

Acceptance:

- Board, context cards, and comparison agree on position and visible time.
- A transposition is recognized and different move orders can be inspected.
- Same opening with a different position does not trigger an exact-match claim.
- Viewer can play a historical continuation independently of the current game.
- Creator can edit presentation text without silently changing underlying evidence.
- End-to-end tests prove backward scrub and delayed display do not leak future data.

### M2 — Corpus ingestion and historical explorer

Deliver approved historical ingestion, incremental updates, alias review, player pages, repertoire views, head-to-head history, position explorer, and database novelty detection.

Acceptance:

- Duplicate ingestion is a no-op; a corrected source updates derived counts exactly once.
- Invalid games are rejected with reasons; unresolved identities are reviewable.
- Counts match source fixtures and exact cutoffs across month boundaries.
- Position history includes coverage, filters, cutoff, and pagination.
- Full-game export is enabled only for permitted sources.
- Benchmark representative early, middle, rare, and absent positions at the measured corpus size.

### M3 — Context feed and story timeline

Deliver card ranking, suppression, evidence inspection, saved moments, catch-up summaries, and a navigable story timeline.

Acceptance:

- Every factual statement maps to supporting evidence or an explicit analysis estimate.
- Repeated facts are suppressed and the feed has a configurable card budget.
- Catch-up summaries use only moments at or before the visible cursor.
- Sparse evidence yields a useful empty state, not an invented narrative.
- A curated evaluation set checks relevance and factual correctness; product owner reviews examples across all three audience levels.

### M4 — Rarity and player surprise

Deliver separate historical frequency and player-tendency signals, smoothing, sample-size display, and uncertainty states. Add predictive modeling only after the baseline is evaluated.

Acceptance:

- Distinguish rarity from engine quality throughout the UI.
- Handle a played move outside engine candidates with an explicit probability policy; avoid artificial infinite surprise caused by truncation.
- Split training, feature construction, calibration, and testing by time. Keep evaluation games out of training and historical priors.
- Report top-1 and top-3 accuracy using comparable candidate outputs, log loss, calibration, candidate coverage, and results by ply and sample size.
- Compare frequency, engine, and an eligible human-move baseline under the same evaluation conditions. Verify model availability and license first.
- Define verbal surprise thresholds from evaluation. If personalization is weak, ship historical frequency and a limited-evidence state while retaining prediction as experimental.

### M5 — Live events and stream synchronization

Deliver the first live feed adapter, reconnect/backfill, revision handling, video embeds, manual alignment, and platform-wide spoiler delay. Begin adapter contract tests earlier; this is the production integration gate.

Acceptance:

- Recorded feed fixtures test duplicates, dropped connections, revisions, takebacks, missing clocks, and result changes.
- Equivalent canonical events produce equivalent live and replay views under the same cutoff policy.
- Feed freshness and disconnected status are visible without breaking exploration.
- Disabled embeds have a usable external link fallback.
- Spoiler tests cover cards, evaluations, notifications, move lists, results, and overlay payloads, including cached responses.
- Observe a real broadcast after verifying access and terms; record known timing limitations.

### M6 — Creator desk and publishing

Deliver pre-game research collections, bookmarks, editable card queues, manual overlay publication, shareable cards, briefings, PGN exports where allowed, and post-game recaps.

Acceptance:

- Suggested cards require creator selection before appearing on their overlay.
- Published, queued, draft, and withdrawn states are distinct and recoverable.
- Sharing exposes only intended content; private preparation and overlay-control credentials remain private.
- Creator text is identified separately from automated facts, and source links survive export where the format permits.
- Overlay viewers cannot control publication. Test access control and private collection boundaries.
- Saved artifacts record their source cutoff and analysis version so later updates do not silently rewrite them.

### M7 — Tournaments and richer research

Deliver multi-board selection, standings, following players, configurable event registration, related-structure search, and the full sourced relationship explorer. The simple relationship-backed cards from M1 remain supported throughout.

Acceptance:

- Board switching preserves each game's state and never mixes cards or overlays.
- Standings follow verified event scoring and tie-break configuration; unsupported rules are explicit.
- Another event can be registered without application code changes within supported event/feed types.
- Relationship filters respect validity dates, knowledge dates, and confidence labels.
- Similarity results disclose material position differences and match method.
- Relationship review/removal workflows update visible cards and affected caches.

### M8 — Optional participation and advanced prediction

Deliver opt-in guessing, reveal-after-lock-in, crowd counts, optional creator polls, and evaluated prediction improvements. Natural-language research queries are a later feature within this milestone, using bounded read-only query capabilities.

Acceptance:

- Participation is off by default; ignoring it leaves the viewing experience intact.
- Predictions, polls, and reveals follow the same visible timeline.
- Rate limits, duplicate-vote policy, low-count display, and account boundaries are tested.
- Do not promise competition fairness against viewers with other feeds or engines. Delayed viewing cannot prevent outside knowledge.
- New models ship only with documented evaluation gains or an explicit experimental label.
- Natural-language queries cannot mutate data or bypass access and resource limits.

### M9 — Release readiness

Deliver deployment configuration, observability, backups, recovery procedures, operational limits, accessibility checks, and an approved launch corpus.

Acceptance:

- A new developer can start the fixture experience from documented commands.
- Load tests use declared concurrent viewers and query patterns; budgets are agreed before provisioning.
- Engine jobs, ingestion, and expensive research queries cannot starve live delivery.
- Backup restoration, schema migration, rollback, feed outages, and worker failures are exercised.
- Keyboard, mobile, contrast, and reduced-motion checks cover the primary journeys.
- Review permissions, dependency licenses, source rights, secrets handling, retention, and public sharing before release.
- All milestone limitations have an owner and disposition. The product owner accepts the release demonstration.

## Multi agent execution

Use one integrator and bounded implementation agents. Roles are ownership areas, not a requirement to run every role simultaneously. With four available slots, use an integrator plus at most three workers; rotate review and domain roles as needed.

| Role | Owns | Must coordinate |
| --- | --- | --- |
| Integrator | Contracts, decisions, task assignments, integration branch, release gates | Every shared schema, dependency, and cross-service change |
| Data agent | Ingestion, identity resolution, graph projections, historical query fixtures | API contracts and temporal semantics |
| Backend agent | API, event log, replay, live adapters, creator persistence | Data query interfaces and frontend payloads |
| Frontend agent | Viewer, comparison, feed, creator desk, overlays | Contract examples and timeline behavior |
| Analysis agent | Engine jobs, rarity, surprise, evaluation | Corpus cutoffs and analysis response contract |
| Verification agent | Independent acceptance review and cross-service journeys | Expected behavior; must not merely mirror implementation |

Parallelize by milestone:

| Wave | Parallel work after prerequisites | Integration gate |
| --- | --- | --- |
| A | M0 source/data spike, UX fixture design, contract drafting | Schema and contract v1 |
| B | M1 replay/API, historical matching, frontend against contract mocks | First complete demonstration |
| C | M2 corpus and explorer; M3 context feed using fixed query contracts | Evidence-backed history and story timeline |
| D | M4 analysis; M5 live adapter; M6 creator desk in separately assigned files | Timeline consistency and creator publication |
| E | M7 tournament/research work; M8 optional features as capacity allows | Full scope integration |
| F | M9 operational work and independent acceptance review | Release approval |

An agent may start an independent module once its required contracts are accepted, but cannot claim a milestone complete before its dependencies pass. Never allocate overlapping files to active workers without an explicit split.

### Task lifecycle

1. Integrator creates a bounded task from `docs/AGENT_TASK_TEMPLATE.md`, including dependencies, allowed files, excluded scope, contracts, and acceptance commands.
2. Worker reads repository instructions and relevant decisions; reports incompatible assumptions before changing shared interfaces.
3. Use separate branches/worktrees when Git is initialized. Until then, use exclusive path ownership; no simultaneous edits to shared files.
4. Worker implements one reviewable slice with meaningful tests and a handoff recording changes, checks, limitations, and migrations.
5. Integrator checks the diff, runs cross-boundary validation, and integrates in dependency order. A worker's passing unit tests are not sufficient integration evidence.
6. A different agent reviews high-risk temporal, ingestion, identity, publication-permission, and spoiler behavior when capacity allows.
7. Integrator updates the task ledger and milestone report with evidence. Failed gates produce focused follow-up tasks rather than silently moving on.

Only the integrator edits shared contracts, central dependency manifests/lockfiles, global infrastructure, and the task ledger unless explicitly assigned. Workers request those changes with rationale and affected consumers. Do not introduce an unsolicited root `AGENTS.md` policy or change another agent's instructions.

## Initial task queue

All tasks begin TODO. Integration tasks are not assigned until their prerequisites exist.

| ID | Task | Owner role | Depends on | Completion evidence |
| --- | --- | --- | --- | --- |
| P00 | Initialize repository and local project conventions | Integrator | None | Structure and documented ownership |
| P01 | Source rights and dependency review | Data | P00 | Source/license register with permitted uses |
| P02 | Define timelines, identities, evidence, and contract examples | Integrator with backend/data input | P00 | Reviewed contract v1 and decision records |
| P03 | Build approved tiny corpus and edge-case fixtures | Data | P01, P02 | Provenance and expected counts |
| P04 | Run ingestion and storage/query spike | Data | P03 | Measurement report and correctness tests |
| P05 | Build viewer and comparison against fixtures | Frontend | P02, P03 | Main journey works with contract payloads |
| P06 | Implement durable replay and history endpoints | Backend | P02, P03, accepted P04 decisions | Contract and temporal tests |
| P07 | Implement deterministic connection cards | Data/backend, one assigned owner | P04, P06 | Evidence-linked match and relationship cards |
| P08 | Add local creator card queue and overlay preview | Frontend | P05, P07 | Edit/select/withdraw preview journey |
| P09 | Integrate and independently review first demonstration | Integrator and verification | P05–P08 | Recorded acceptance results and remaining limitations |

## Decision register to create during M0

- Corpus scope, permitted source uses, and export restrictions.
- Position identity, collision handling, repeated occurrences, and depth coverage.
- Player identity and unresolved-source behavior.
- Game deduplication and live correction semantics.
- Exact versus coarse cutoffs; historical knowledge limitations; replay perspectives.
- Graph/operational storage boundaries and aggregate strategy.
- Board, engine, and model licenses and distribution approach.
- Creator privacy, authentication, publication permissions, and retention.
- Hosting budget, performance workload, and operational targets.

Use `docs/DECISIONS.md` for accepted choices and alternatives. The integrator can resolve routine reversible implementation details within agreed scope. Escalate actual scope changes, spending, public deployment, unresolved source rights, or materially different license/distribution commitments to the owner with a concrete proposal.

## Definition of done

A task is complete only when its acceptance criteria pass, relevant documentation and contracts match implementation, no unrelated files were changed, and the handoff distinguishes verified behavior from assumptions. A milestone is complete only after an integrated demonstration and review of its gate. The full project is complete after M9 acceptance, not merely when the first replay works.
