# Contract v1

`index.ts` defines the local fixture demonstration. All players, games, relationships, results, dates, and timings in this corpus are authored fiction and must be labeled in the UI. Fixture data is not evidence about real players.

API base: `/api` through the Next.js development proxy to FastAPI on loopback port 8000.

- `GET /health`: health and fixture mode.
- `GET /fixture`: entire synthetic fixture. This is a local replay download, not a secure live feed. UI must filter by the visible cursor; a user inspecting network payloads can see the prerecorded fixture.
- `GET /context?gameId=demo-current&ply=6&asOf=2026-01-15&perspective=as_known_then`: `ContextResponse`. `asOf` is required, strict ISO date, and exclusive. Never include the current game in historical aggregates. Reject cutoffs after the current game's date for `as_known_then`; retrospective may use a later date explicitly.
- `GET /games/{gameId}`: one game from the active history backend, for historical comparison and the history list. The viewer fetches these on demand and does not read historical games from `/fixture`. Games served from PostgreSQL have four-field FENs, `elapsedMs: null`, and `timing: "unknown"`. UI must only open eligible historical matches.

All unknown IDs return 404; malformed parameters return 422. Position occurrences may repeat in a game; historical counts count games once per next move, not repeated visits. Evidence publication and game date must both precede `asOf` in `as_known_then`. Relationship validity must include the current game's date; knownFrom must precede the cutoff for historical knowledge mode. Retrospective can show subsequently known relationships with a clear perspective label.

Cards are deterministic. A returned card's triggerPly must not exceed visiblePly. Cards come from story moments (D007): `trigger` is `transposition` (a historical game reaches this position by another move order), `departure` (this game leaves a line a participant or connected player played before), or `novelty` (the first observed move with zero eligible historical continuations, described as first seen in this fixture corpus). `category` is `connection`, `player_history`, `history`, or `novelty`. At most one card per historical game and three cards in total are returned, newest first. A card's content and ID do not change after it triggers. Avoid a novelty card when no eligible historical corpus exists.

`Match.firstDivergencePly` is the current-game ply whose move left the historical line. It is set only on departure cards, where that move is visible; top-level `matches` are anchored at the visible position and keep it null. Comparison divergence only examines the current game's visible prefix, never its hidden continuation.

`matches` lists at most 50 occurrences (most recent games first before the response's own ordering), and a novelty card cites at most 50 evidence records. `sampleSize` and the novelty text still report full counts. Real pagination remains M0 contract work.

Revision 2026-12-01 (P15): `Position.elapsedMs` may be null; `Game.timing` may be `unknown`; `Game.eventId`, `Game.title` may be null; `Game.synthetic` is a boolean.

Revision 2026-11-30 (P09): added `ContextCard.trigger` and the `player_history` category; story cards replaced per-ply match cards. Response `version` stays 1 while this is a fixture-only contract.

The live revision protocol, persistent event schema, pagination, authentication, and production data endpoints remain M0 design work. Do not treat this small fixture contract as a complete production schema freeze.
