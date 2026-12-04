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


## Opening universe: Neo4j as graph backend (2026-12-03)

Per the user’s new direction, the opening explorer stores exact positions, legal moves, ordered line occurrences and sourced annotations in Neo4j. This supersedes the earlier storage default for the opening-exploration feature only. The legacy event history remains separate. See services/openings/README.md for the schema, atomic versioned import, explicit offline mode and integration-test workflow.

## Opening universe: whole-catalog view and move search (2026-12-04)

The explorer showed only 20 routes at a time, so most of the 3,865 openings were never visible together. Its landing view is now the whole catalog on a canvas; the 20-route SVG map remains as the detailed view one click away. SVG cannot redraw ~16,000 shapes per frame while panning, and the full route payload is 15.6 MB, so the universe uses a slim Neo4j read (~960 KB) and a deterministic server-side radial layout, cached per catalog revision and layout version.

Families are the opening-name prefix before ':' (Lichess naming), so "Queen's Gambit" (1 line) and "Queen's Gambit Declined" (211) are separate families. Unnamed positions take their nearest named ancestor's family. The layout tree hangs each position from its shallowest predecessor. Other routes into a position are drawn as transposition links, never dropped. Featured openings (the overview's twelve) are always labelled in both views.

A query made only of moves searches move order (prefix, then anywhere); anything else keeps the existing name/ECO search. Clicking in the universe opens the detailed map through that same search, so the universe adds no second query path. Layout coordinates are presentation, not chess evidence.

## Opening universe: one explorer; the detailed map is removed (2026-12-04)

Per the user's direction, the whole-universe canvas is the only explorer view. It supersedes the previous entry's "detailed map one click away". Selection now lights up part of the universe instead of switching to the 20-route SVG map. The map's jobs moved into the side panel: position inspector, Play from here, historic replay, junctions and landmarks. Its 3D rotation, White/Black perspective and first-move filters moved onto the universe.

Two choices were the user's:
- **Perspective** also lights up that side's opening families. It is labelled approximate in the UI because Lichess names carry no side: name words decide first, then the side that made the move reaching the family's first named position. Known approximations include "Game" families such as Four Knights.
- **Plain drag pans** as before; rotation uses right-drag, Alt-drag, buttons or Shift+arrows.

The projection is orthographic so the default top view stays exactly the flat universe. The 20-route `/api/explore` stays as an API, with its tests.

## Opening universe: iconic positions to try (2026-12-04)

At the user's request, 7 famous games and 7 opening traps join the two historic landmarks. Each is a "try it" moment that pauses before its famous move. It is drawn on the universe, gold for games and teal for traps, and listed first in the panel. Traps are a separate `trap` kind, so they are never presented as historic games and carry no invented players.

Sourcing follows the existing landmarks: game scores are facts from the linked Wikipedia article for each game or trap. They were parsed from the article wikitext and verified move by move with chess.js. Every stored key move must equal the move actually played after the pause, and documented checkmates must be mate. Descriptions are written for this project and avoid anecdotes the articles mark as legend (for example, the gold coins). The data lives in `data/openings/landmarks.json`; the starter `catalog.json` regression fixture is unchanged.

## Product name: Theoria (2026-12-04)

The user renamed the product from Knightspace to Theoria, after "opening theory". All user-facing branding changed: page title, explorer header, practice page, overlay preview and the original replay desk. Code identifiers and data identifiers are unchanged, including the Git branch `codex/knightspace-deploy`, catalog ids and Neo4j labels, so existing imports and deployments keep working.
