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
