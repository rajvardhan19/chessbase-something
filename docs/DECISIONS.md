# Implementation decisions

## D001 Local fixture slice before production schema freeze

Accepted for the development prototype, 2026-11-30. The first implementation uses authored fictional games and relationships. No real championship registration or external game ingestion is enabled. This provides a usable interface and tests while source rights and database infrastructure remain open.

M0 is not complete: the graph schema, production API, historical-source policy, and scale benchmark remain gated. Fixture UI work is independent exploratory implementation and is not acceptance of M1 or authority to proceed through all later milestones.

## D002 Rules and position identity

Use chess.js 1.4.0 (BSD-2-Clause) for fixture legality and normalized FEN. Do not install python-chess or Stockfish in this slice. Production Python PGN ingestion remains a later dependency decision. SHA-256 of normalized FEN replaces the proposed 64-bit hash in the prototype; normalized FEN is retained and verified. Collision injection must cause a hard failure. Legal en passant, castling rights, and side to move are identity fields; counters are not.

Keep all fixture occurrences, including repeated positions and initial positions. Daily aggregate edges preserve exact exclusive date cutoffs. In-process data sizes and timings do not establish Neo4j performance. Rebuilding a tiny projection is a correctness spike, not the intended production query strategy.

## D003 Historical and retrospective semantics

Historical mode excludes the current game, games on or after the cutoff, and evidence not published before that cutoff. Default cutoff is the replay event's start date. Relationships must be valid on the current game's date and publicly known before the cutoff. Retrospective mode may expose later relationship reporting, with explicit labeling; the game's chosen statistics cutoff still applies.

Fixture source dates and publication dates are fictional scenario values. This demonstrates temporal behavior, not actual reconstruction of historical public knowledge.

## D004 Local replay privacy boundary

The fixture endpoint downloads prerecorded games, including future moves. Spoiler protection is a presentation rule for local replay, not an access-control boundary or fair-play guarantee. Current results and future moves must not appear in visible UI before their cursor. Creator draft and preview state lives in this browser's local storage, not a hosted account. The overlay is a same-origin local preview, not a production publication system.

## D005 Infrastructure and delivery

Use Next.js and FastAPI for the local app. Pin npm dependencies through package-lock.json and Python dependencies through requirements.lock.txt. Run both servers on loopback only. No hosting, spending, external messages, or public deployment is part of this slice.

Docker CLI exists on the development machine but the daemon is unavailable. Optional Neo4j Community/PostgreSQL Compose configuration is prepared; no images have been pulled, no database schema applied, and no database benchmark claimed. Server distribution/license boundaries are recorded in LICENSES.md and must be resolved for the actual deployment.

## D006 Explicit source permissions

TWIC online-project reuse remains pending. Lichess official broadcast exports are a candidate under CC BY-SA 4.0 with attribution and derived-data handling required. FIDE reuse remains unverified. Keep imports disabled until each source's integration gate is satisfied. Do not infer that all chess data is freely redistributable from the moves being publicly visible.

## D007 Story moments replace per-ply match cards

Accepted for the fixture slice, 2026-11-30 (P09 review). Context cards fire on *moments* in the visible prefix, not on every position that has a history:

- **Transposition:** a historical game reaches the current position without having shared the previous one.
- **Departure:** the current game leaves a position the historical game continued from. Only for games with a current participant (`player_history`) or a documented, temporally eligible relationship (`connection`). Plain history is covered by the move-frequency view instead.
- **Novelty:** the first move with no eligible historical continuation ("first seen in this corpus").

Each historical game contributes only its latest moment. Cards are ordered newest first, then novelty > connection > player history > history, and capped at 3. Shared positions shallower than 4 plies do not produce transposition or departure cards. A card's content depends only on plies up to its trigger, so it never changes as the cursor advances and disappears on backward scrub. The thresholds are reasoned defaults for M1. M3 owns evaluated ranking and suppression.

`Match.firstDivergencePly` is the current-game ply that left the historical line. The API sets it only on departure cards, where that move is visible. The comparison panel computes later divergence client-side from visible plies only.

## D008 Test tooling

Playwright 1.65.1 (Apache-2.0) is a root dev dependency for end-to-end journeys in `tests/e2e/`. It starts the API and web servers itself, or reuses running ones. Web unit tests run with Node's built-in test runner and native type stripping; no extra test framework. Next.js 16 writes an `AGENTS.md` during `next dev` by default. That conflicts with the build plan's rule against unsolicited agent policy files, so `agentRules: false` is set in `apps/web/next.config.ts`.

## D009 Move statistics and position history in PostgreSQL

Accepted by the product owner, 2026-11-30, on the M0 storage spike evidence ([storage-spike.md](milestones/storage-spike.md)). PostgreSQL is the canonical store for game records and also serves positions, ordered occurrences, and next-move aggregates. That covers next-move statistics before a cutoff and the games that reached a position. Neo4j remains the graph store for players, documented relationships, evidence, and events (the M7 relationship explorer). Position transitions are not projected into Neo4j unless a later evaluated feature needs graph traversal over them.

At 20,000 synthetic games, PostgreSQL imported 9× faster, used less disk, and answered every lookup class faster, warm and cold. Neo4j's write cost grew with corpus size: each popular move becomes thousands of parallel per-day relationships between the same two positions, and `MERGE` scans them; a relationship-property index did not change the plan. `services/ingestion/stores/neo4j.mjs` stays as the reproducible spike measurement, not a production path. This revises the architecture table in BUILD_PLAN.md ("Graph: position transitions, game occurrences").

## D010 Next-move aggregates: daily played/known rows, monthly rollups for popular moves

Accepted by the integrator, 2026-11-30 (routine, reversible). Aggregate rows are keyed by `(from position, move, played day, first-known day)`. Retrospective queries filter on the played day; "as known then" filters on the first-known day. Because a game cannot be known before it is played, that single filter also excludes later games. Both perspectives keep exact exclusive-day cutoffs, matching D003. Without the known day, aggregates could not honor publication dates.

A monthly rollup (by first-known month) plus the cutoff month's daily rows returns identical results. It cut warm p95 for the most popular positions from 10 ms to 1.5 ms and the cold worst case from 188 ms to 5 ms at 100k games. Rolling up *every* move costs +1.95 GB (+40%) because almost all moves are unique. Maintain rollups only for moves above a daily-row threshold, incrementally in `apply()` (P16). Daily-only is adequate until then: all classes stay under 100 ms at the measured size.

## D011 Keep every occurrence at every ply

Accepted by the integrator for development and M2, 2026-11-30. Revisit with the hosting budget, which is the owner's decision. Half of all occurrences, and 56% of positions, lie beyond ply 40. A ply cap would roughly halve storage, but it would make exact-position lookup and "first seen in our database" claims wrong for deeper positions. The plan forbids doing that silently. If a cap is ever adopted, responses must state the covered depth and fall back explicitly. Measured cost is about 48 KB per game in PostgreSQL without rollups; extrapolations are in the storage spike report.

## D012 Local database environment

Development databases run from `infra/compose.yaml`. On this machine the runtime is Colima (Docker context `colima`) with the standalone `docker-compose` binary, both from Homebrew; no global Docker configuration was changed. Passwords live in the gitignored `.env`. Memory settings fit a 4 GiB VM. Store tests (`npm run test:stores`) wipe local data and are opt-in.

## D013 Pluggable history source; pg8000 for the Python API

Accepted by the integrator, 2026-12-01 (P15). The context engine keeps all card rules and reads history through a `HistorySource` with two implementations. `FixtureHistory` (in memory) is the default, so the demo needs no database. `PostgresHistory` is selected with `HISTORY_BACKEND=postgres`. Both must return identical responses (parity test). The replayed game comes from the replay bundle, not from history.

Python connects with pg8000 1.31.7 (BSD-3-Clause; dependencies scramp MIT-0, asn1crypto MIT, python-dateutil BSD-3-Clause, tzdata Apache-2.0). It is synchronous, so the engine and its tests stay synchronous; Psycopg's LGPL question stays deferred. asyncpg (Apache-2.0) is the alternative if the API moves to async I/O.

Rules that keep PostgreSQL answers equal to the in-memory ones:
- Eligibility is one window: played before the cutoff, first known before it (as known then), evidence-linked, and not the replayed game.
- Aggregates include every stored game, so the replayed game's own contribution is subtracted when it falls inside the window.
- The served database holds evidence-linked games only; the backend refuses to start otherwise.
- Tests and benchmarks use their own databases (`chess_test`, `chess_api_test`, `chess_spike`).

## D014 Repeated positions do not create false story moments

Accepted 2026-12-01 after independent P10 review. Evaluate continuity across all occurrences of a position within each historical game. Suppress a transposition moment if any matching occurrence has the current predecessor; suppress a departure if any occurrence of the shared predecessor has the current continuation. A later or earlier visit with a different continuation is not sufficient to say that this game left the historical line.

This conservative game-level rule applies identically in FixtureHistory and PostgresHistory. Genuine transpositions and departures still produce cards. Historical comparison continues to identify the selected occurrence explicitly. Regression tests include identical legal knight repetitions and a real departure after those repetitions; PostgreSQL regressions use the separate `chess_repetition_test` database.

## D015 Continuous integration and backend identity

Accepted 2026-12-01. GitHub Actions checks locked installation, regenerated fixture drift, unit/type checks, a production build, PostgreSQL parity, and browser journeys for both history sources. CI uses fresh local servers and disposable PostgreSQL service data. It has read-only repository permissions and no deployment step.

The browser suite checks backend identity and a working context query before journeys. An already-running fixture API must not make a requested PostgreSQL run appear to pass. Workflow syntax and underlying commands are validated locally; hosted execution is pending because no Git remote is configured. See `docs/CI.md`.

## D016 Persisted provenance and saved source snapshots

Accepted for the fixture implementation, 2026-12-01 (P18). PostgreSQL owns source registry records and evidence metadata alongside game records. Source records include their origin and license-status text; authored fixture data is labeled project-authored without assigning a new public license. No external source is adopted by this change.

Additive schema creation and `db:provenance` backfill leave game projections intact. Metadata updates and evidence-linked game imports share a transaction lock; publication dates must equal the game's stored known date. A change that would move existing counts across a temporal cutoff is refused until an atomic correction path exists. The synthetic unsourced benchmark remains possible, but such a corpus cannot be served as evidence-backed history.

Context responses resolve referenced evidence from the active backend. Relationship topology remains fixture-owned until M7; its supporting metadata and publication checks are database-owned in PostgreSQL mode. The API rejects missing evidence or inconsistent dates rather than falling back to fixture metadata. Large-corpus cost of the conservative request-time validation and cross-query snapshot consistency remain production hardening work.

Creator storage v3 preserves the factual card and evidence as they appeared when saved. Existing v2 wording/selection migrates with explicit missing-source status rather than fabricated snapshots. Saved snapshots are historical editorial artifacts, not a promise that the source remains current. Source corrections/removals affecting already-saved material need a later review workflow.

## D017 Public replay prefixes and server-owned release ceilings

Accepted for the fixture implementation, 2026-12-01 (P13). Replace the public full-fixture download with a version 2 metadata manifest and scoped replay frames. Keep internal fixtures and context responses at version 1. Current-game retrieval through either route serializes only the requested prefix and masks the result until the last recorded ply.

All context and game requests must name the registered replay and a released ply. Both perspectives restrict the exclusive game cutoff to the earlier of game date and event start; retrospective relaxes publication knowledge, not game chronology. Prior games retain full continuations for comparison. Responses use no-store caching.

Default archived replay permits intentional seeking ahead. A server-owned callable can restrict released plies, including direct endpoint access; no client input changes this ceiling. A live feed adapter, authentication, release scheduling, and production anti-cheating boundary are still M5 work. The client aborts superseded requests, checks frame/context scope, hides stale boards during seeks, and suspends overlay eligibility while the matching frame is unavailable. Historical cache keys include replay, cutoff, and perspective.

## D018 Atomic initial imports and sparse rollup maintenance

Accepted for local ingestion, 2026-12-02 (P16). Initial imports target an explicitly named empty game corpus. Stream bounded batches through the existing UNNEST writer inside one transaction, retain primary keys, and build secondary query indexes after loading. Refuse populated corpora rather than replacing them. Metadata preparation remains a separate committed step; game-load failure restores game data and indexes.

Implement D010's popular-move rollups using a persisted minimum daily-row threshold, initially 32. Recompute affected move pairs in the same transaction as daily updates, including promotion into and removal from the sparse rollup. Queries fall back to daily rows for unrolled moves. The threshold is provisional, and production-scale performance awaits P17. The Python API remains on its validated daily query path.

Serialize import writes using the existing provenance lock and verify expected canonical hashes after acquiring it. Reject stale deltas with a retry requirement rather than silently adding duplicate counts. Initial loads are offline and atomic, not resumable; memory is batch-bounded but transaction/WAL size is not. See the ingestion runbook for the NDJSON contract and isolated test databases.

## D019 Consistent response snapshots

Accepted 2026-12-02 (P19a). Each synchronous PostgreSQL data response uses one read-only repeatable-read transaction. Route and context-engine scopes nest on the same thread-local connection; successful provenance validation is reused only within that snapshot. Direct context-engine calls receive the same protection. Roll back and clear session state on errors.

This removes the possibility of combining earlier game/aggregate reads with later source metadata within one response. Subsequent requests see committed changes normally. Eligible count and limited evidence references use one query. Full-corpus validation and story scan bounds remain open; separate HTTP responses do not share a database snapshot. No production-scale latency claim is made by this change.

## D020 Exact story selection before game materialization

Accepted 2026-12-02 (P19b). PostgreSQL computes one latest story moment per game, then applies the same feed ranking as the context engine before fetching historical game records. Restrict output to the existing three-card budget; novelty can displace one of these candidates later. Preserve repeated-position suppression, departure precedence, earliest occurrence selection, connection/player/history category priority, and lexical card-ID ties.

This bounds API candidate transfer and full-game materialization without approximating counts or changing selected cards. It does not bound internal SQL scan/sort cost. Keep the in-memory engine unbounded as the test reference. Changes to feed ranking must update both paths and retain cross-backend parity tests. Scalability of provenance validation and internal story scans remains open.

## D021 Bounded history statements and pool waits

Accepted 2026-12-02 (P19c). PostgreSQL read transactions set a local statement timeout, default five seconds, configurable from 1 to 60,000 milliseconds. The shared pool waits at most two seconds for capacity. Cancellation and saturation return retryable 503 responses without partial data; rollback and discard failed connections. Do not disable provenance checks to make timed-out requests succeed.

These bounds protect individual database statements and connection capacity waits. They are not a response-wide deadline or a replacement for efficient query plans and scalable provenance validation. The existing fixture mode is unaffected.

## D022 Championship broadcast preview

Accepted under the user's championship request, 2026-12-02. Use the Lichess official championship broadcast as the first real-game integration. Anonymous metadata and round-PGN requests succeeded during verification; support an optional server-side `study:read` token because official endpoint specs declare that scope. Never require account-write permissions for this read-only use.

Keep the initial capture separate from the synthetic database and context claims. Preserve raw source records, checksums, attribution, license links, and normalization notes. Broadcast games are declared CC BY-SA 4.0 by the official database source. Photos and article text are excluded.

The first seven-game capture contained inconsistent PGN and scheduled dates. Display both with a warning and admit none of these records to historical statistics until reviewed. First-observed time is not original publication time. Expose recorded snapshots with explicit freshness/status labels; do not call them a live feed. Streaming, corrections, historical-source integration, and public deployment remain next steps.

## D023 Real broadcast revisions and narrow retrospective history

Accepted for the local championship pilot, 2026-12-02. Consume full-game PGN revisions through the Lichess streaming endpoint. Persist each validated changed revision before updating the atomic visible snapshot. Treat takebacks as corrections, preserve source dates, reject incomplete frames, and retain the last valid state during reconnects. One writer owns capture/history/stream publication. Consumer heartbeat and last game observation are distinct; neither promises real-time source latency.

Adopt the official 2024 Gukesh–Ding match as a small attributed comparison corpus after automatic legality, player-ID, completed-result, and date/schedule checks. Original publication timestamps are unknown; serve retrospective exact-position cards only. Fourteen games do not justify broad novelty/rarity claims or preparation-team inference. The file-backed pilot is separate from the synthetic fixture database and does not yet replace the production PostgreSQL ingestion design.
