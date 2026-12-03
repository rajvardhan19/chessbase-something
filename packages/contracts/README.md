# Replay contracts

`index.ts` defines the local fixture demonstration. All players, games, relationships, results, dates, and timings in this corpus are authored fiction and must be labeled in the UI. Fixture data is not evidence about real players.

API base: `/api` through the Next.js development proxy to FastAPI on loopback port 8000.

- `GET /health`: health and fixture mode.
- `GET /fixture`: metadata-only `ReplayManifest` version 2. Includes the registered replay, baseline cutoff, maximum released ply, initial cursor, and synthetic pacing. No moves, results, corpus, or evidence registry.
- `GET /replay?gameId=demo-current&ply=8&asOf=2026-01-15&perspective=as_known_then`: `ReplayFrame` version 2, containing only positions 0 through the requested ply. The result is `*` until the actual last recorded ply; `complete` stays false at a release ceiling below that ply.
- `GET /context`: `ContextResponse` version 1 with the same scope parameters. `gameId`, `ply`, and `asOf` are required; perspective defaults to `as_known_then`.
- `GET /games/{id}`: requires those same scope parameters. The registered current game returns only its visible prefix. Eligible prior games return full historical continuations from the active history backend. PostgreSQL historical games have four-field FENs, `elapsedMs: null`, and `timing: "unknown"`.

Only the registered replay ID can define a scope. In both perspectives, the exclusive cutoff cannot exceed the earlier of the current game's date and the event start date. Historical mode also requires publication before that cutoff; retrospective permits later reporting, never later games. All API responses carry `Cache-Control: no-store`.

The default recorded replay allows deliberate seeking through all recorded moves. A server-owned `visibility_ceiling(game_id)` callable supplied to `create_app` limits all scoped routes and the manifest. A query parameter cannot change that policy. Live ingestion, authenticated release schedules, and anti-cheating enforcement remain future work. The viewer discards mismatched frame/context responses, hides the previous board while seeking, and clears the overlay timeline until a matching frame arrives.

All unknown IDs return 404; malformed parameters return 422. Position occurrences may repeat in a game; historical counts count games once per next move, not repeated visits. Evidence publication and game date must both precede `asOf` in `as_known_then`. Relationship validity must include the current game's date; knownFrom must precede the cutoff for historical knowledge mode. Retrospective can show subsequently known relationships with a clear perspective label.

Cards are deterministic. A returned card's triggerPly must not exceed visiblePly. Cards come from story moments (D007): `trigger` is `transposition` (a historical game reaches this position by another move order), `departure` (this game leaves a line a participant or connected player played before), or `novelty` (the first observed move with zero eligible historical continuations, described as first seen in this fixture corpus). `category` is `connection`, `player_history`, `history`, or `novelty`. At most one card per historical game and three cards in total are returned, newest first. A card's content and ID do not change after it triggers. Avoid a novelty card when no eligible historical corpus exists.

`Match.firstDivergencePly` is the current-game ply whose move left the historical line. It is set only on departure cards, where that move is visible; top-level `matches` are anchored at the visible position and keep it null. Comparison divergence only examines the current game's visible prefix, never its hidden continuation.

`matches` lists at most 50 occurrences (most recent games first before the response's own ordering), and a novelty card cites at most 50 evidence records. `sampleSize` and the novelty text still report full counts. Real pagination remains M0 contract work.

Revision 2026-12-01 (P15): `Position.elapsedMs` may be null; `Game.timing` may be `unknown`; `Game.eventId`, `Game.title` may be null; `Game.synthetic` is a boolean.

Revision 2026-12-01 (P18): `ContextResponse.evidence` is a required array of source records referenced by the returned cards and matches, sorted by ID. PostgreSQL mode reads these from persisted evidence, including relationship-publication checks; it never fills missing records from the replay bundle. P13 removes the former `/fixture.evidence` registry; clients use the scoped context evidence. Missing or inconsistent game provenance returns 503. This remains an additive fixture-only contract revision, not a production API freeze.

Creator storage v3 retains a copy of the card's factual payload and referenced evidence at save time. Subsequent source edits affect new context responses, not that saved copy. Older v2 drafts migrate with their wording and selection intact but no invented source snapshot; the interface identifies missing metadata. Historical comparison captures its evidence when opened.

Revision 2026-11-30 (P09): added `ContextCard.trigger` and the `player_history` category; story cards replaced per-ply match cards. Response `version` stays 1 while this is a fixture-only contract.

The live revision protocol, persistent event schema, pagination, authentication, and production data endpoints remain M0 design work. Do not treat this small fixture contract as a complete production schema freeze.
