# P09 — First demonstration: integration review

Follow-up on 2026-12-01: P11 completed the storage spike, P15 added PostgreSQL history, [P10](P10-temporal-review.md) completed the independent temporal review and fixed repetition-related false stories, and P14 added [CI](../CI.md). The sections below preserve the original P09 findings; F1, F7's local workflow work, and F10 are now resolved. Hosted CI execution, source decisions, and the production contract freeze remain open.

Reviewed 2026-11-30 by Claude Code (integrator role), continuing from the Codex build of P00–P08. Codex's work ended right before its planned browser verification; this review ran that verification, fixed the gaps it found, and recorded results below.

**Outcome:** the first demonstration works end to end on the synthetic fixture corpus, and every check below passes. M1 is **not** marked complete. Per D001 the M0 gate (database benchmark, production contract freeze, source decisions) is still open, and the "real sourced example" requirement is blocked on source decisions.

## Commands and results

Run on macOS arm64 (Apple M4), Node v25.2.1, Python 3.12 venv, Google Chrome via Playwright 1.65.1.

| Command | Result |
| --- | --- |
| `npm run test:data` | 9/9 pass. Ingestion identity, transpositions, en passant, collisions, idempotent import, cutoffs |
| `npm run test:api` | 37/37 pass. 28 inherited from Codex plus 9 added for story triggering |
| `npm run test:web` | 6/6 pass. Divergence helper, including a test that it never reads a future ply |
| `npm run typecheck` | Clean |
| `npm run build` | Production build succeeds (`/`, `/overlay`, `/icon.svg`) |
| `E2E_BROWSER_CHANNEL=chrome npm run test:e2e` | 8/8 pass |

Guard tests were mutation-checked. Removing the stale-context guard in the page makes the cached-response e2e test fail. Keying overlay publication by card ID alone makes the perspective e2e test fail. The late-response test passes either way, because the app also aborts superseded requests; it covers that second defense.

## First demonstration checklist

| Requirement | Status | Evidence |
| --- | --- | --- |
| Replay, pause, speed changes, scrub | Pass | e2e: playback at 4×, pause holds position; scrub used throughout |
| Context card at the correct move, with evidence and cutoff | Pass | Cards trigger at 4.Nf3 (transposition into a connected player's game), 5.Bg5 (Rowan leaves his own earlier line), 5…h6, and 6.Bh4 (first seen in corpus). Each card has evidence; the cutoff is shown in the panel and the novelty card |
| Historical mini-board and first divergence | Pass (fixed in review) | e2e: comparison reports "The lines split at 5… h6 … earlier game played 5… O-O" and can jump the mini-board there |
| Creator saves, edits, selects a card for the local overlay | Pass | e2e: edit headline, select, overlay shows creator text with the original 3 evidence records |
| Return to the current replay without losing playback state | Pass | e2e: playback keeps advancing while a historical game is explored; "Return to replay" keeps the ply |
| Backward scrub leaks no future cards, moves, or results | Pass (UI) | e2e: no future SAN in the visible page at ply 8; result banner only at the final ply; overlay clears on rewind |
| One verified position match and one sourced relationship | Partial | Fixture moves are legality-checked with chess.js and the transposition is real chess. The players and the relationship are authored fiction, labeled as such. No real sourced example exists until a data source is approved (D006) |

## M1 acceptance gate

| Criterion | Status | Evidence |
| --- | --- | --- |
| Board, cards, and comparison agree on position and visible time | Pass | Stale-context guard plus e2e late/mismatched response tests; cards never have `triggerPly` > visible ply (API tests) |
| Transposition recognized; different move orders inspectable | Pass | `test_real_chess_transposition_at_ply_eight`; Deep view shows both move orders |
| Same opening, different position → no exact-match claim | Pass | `test_same_opening_with_a_different_position_is_not_an_exact_match` |
| Historical continuation playable independently | Pass | e2e comparison test steps the historical game while the main ply stays at 8 |
| Creator edits text without silently changing evidence | Pass | e2e: automated card title unchanged; evidence list unchanged after editing |
| E2E tests prove backward scrub and delayed display do not leak | Pass for replay | Covers backward scrub, late responses, mismatched/cached responses, and overlay rewind. The platform-wide spoiler *delay* is an M5 feature and is not built |
| Context rules: own history, opponent history, exact match, one relationship | Pass (fixed in review) | `player_history` cards for Alex Rowan's own game and Mira Vale's game; `connection` card for the documented relationship |

## Changes made during this review

1. **Story triggering (API).** Before, cards were produced at every ply, including the starting position ("A connected player's earlier game" at move 0). That violated product rule 4 and drowned the real moments. Cards now come from *moments*: a transposition join, a departure from a participant's or connected player's line, or a novelty. Each historical game gets one card. Cards are ranked newest first, capped at 3, and stable once triggered. They are suppressed for shared positions shallower than 4 plies. See D007.
2. **Own/opponent history.** New card category `player_history`. The text names the player, color, opponent, and both moves at a departure ("There Alex Rowan continued 5.Bf4. Here Alex Rowan chose 5.Bg5.").
3. **First divergence.** The comparison panel shows where the current game left the historical line, computed only from visible plies (`apps/web/app/lib/compare.ts`). Departure cards carry `firstDivergencePly` from the API.
4. **Creator publication keyed per perspective.** Previously, selecting a card in one perspective also marked its same-ID copy in the other perspective as published. Storage moved to `continuum.creator.v2`, so drafts saved under v1 are not migrated.
5. **Small fixes.** Navigation rail highlights the active view; favicon added (removes a 404); Next.js 16 auto-generated `AGENTS.md` disabled (`agentRules: false`) per the build plan's no-unsolicited-AGENTS.md rule.
6. **Tooling.** Playwright e2e suite (`tests/e2e/`), web unit tests (`apps/web/tests/`), `npm test` aggregate script.

The story-triggering change touches temporal behavior. The plan asks for an independent review of such changes, and that has not happened yet; this reviewer wrote the change.

## Open limitations and follow-ups

| ID | Limitation | Owner | Blocks |
| --- | --- | --- | --- |
| F1 | ~~No database benchmark~~ Resolved by P11 ([storage-spike.md](storage-spike.md), D009–D011). M0 still needs the production contract freeze and source decisions | Integrator / owner | M0, M1 sign-off |
| F2 | Source decisions pending: Lichess broadcast exports (CC BY-SA 4.0), TWIC permission, FIDE terms | Product owner | Real corpus, real sourced example |
| F3 | `/fixture` and `/games/{id}` send the full prerecorded game. Spoiler protection is presentation-only (D004). A server-side visible-time boundary is needed before live events | Backend | M5 |
| F4 | Story thresholds (`MIN_STORY_PLY = 4`, budget 3) are reasoned defaults, not evaluated | Data/backend | M3 |
| F5 | Player surprise is a fixed "insufficient history" state | Analysis | M4 |
| F6 | Context queries rescan the visible prefix per request. Fine for 5 games, not for a real corpus | Backend | M2 |
| F7 | No CI, and the repository has no commits yet | Integrator / owner | — |
| F8 | Keyboard: tabs lack arrow-key navigation; no replay shortcuts; board uses Unicode glyphs | Frontend | M9 |
| F9 | Default e2e browser needs `npx playwright install chromium` (~150 MB); this run used installed Chrome | Integrator | — |
| F10 | Independent review of the story-triggering change (temporal behavior) | Verification | M1 sign-off |
