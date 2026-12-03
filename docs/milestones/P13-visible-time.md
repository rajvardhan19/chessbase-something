# P13 Visible-time replay boundary

Completed 2026-12-01 for the local synthetic replay. Decision D017; implementation scope is recorded in [the task](../tasks/P13-visible-time.md).

## Result

The browser no longer downloads the fixture corpus or the current game's future moves/result at startup. A metadata-only manifest identifies the registered replay and allowed range. Each seek fetches a prefix through the requested ply, together with context for the same game, cutoff, and perspective.

The historical-game endpoint now requires that replay scope. Current-game requests return the same filtered prefix; older eligible games retain their full continuations for mini-board comparison. Future games and unpublished historical records are rejected. Both perspectives enforce the event baseline; retrospective still permits later-reported relationships. All API responses use no-store caching.

A server-supplied ceiling constrains the manifest and every scoped endpoint. Tests cover direct route bypass attempts, an invalid ceiling, and a changing ceiling. The result remains masked if the release ceiling is below the final recorded ply.

The UI aborts superseded requests and validates response scope. It hides old boards, moves, cards, comparisons, and overlay eligibility while a matching frame is unavailable. Historical cache keys include replay, cutoff, and perspective. Playback uses manifest pacing without reading an unreleased next move.

## Verification

- `npm test`: 19 ingestion tests, 53 API tests (12 optional checks skipped), 10 web unit tests, and TypeScript passed.
- Opt-in PostgreSQL parity/evidence suite: 12 tests passed using isolated test databases.
- Browser journeys: all 13 passed with fixture history; all 13 passed with PostgreSQL history.
- New browser coverage inspects actual response payloads, rejects a mismatched future frame, and verifies immediate clearing during a delayed rewind, including the overlay timeline.
- Production Next.js build passed.
- `git diff --check` passed.

Existing uncommitted P10/P14/P18 work was preserved. No schema migration, app-corpus reset, new dependency, deployment, or source adoption was required.

## Limits and handoff

This is a freely seekable recorded demo by default. A user can deliberately request later released plies. The ceiling is a server integration seam; live-feed release scheduling, revision handling, authentication, and anti-cheating controls remain M5 work. The current fixture's static player/event labels are authored metadata, not a production source-redaction protocol.

Full eligible historical continuations and their results are intentional for comparison. Context evidence describes eligible source records; metadata revision archives remain future work from P18. Real-source adoption remains P12. P16 can proceed independently to support larger historical imports; P19 addresses large-corpus query costs. Hosted CI remains pending a Git remote.
