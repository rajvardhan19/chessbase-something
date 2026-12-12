# Submission readiness verification — December 11, 2026

## Deployed demo

URL: https://theoria.up.railway.app

- `/api/explore/universe` reported `storage.backend: relate` and revision `continuum-complete:c56142e650fa8a74159e1e94f28ee0fdb8a2e8498b4e0b7bf52bb7a9eab3f51f`.
- Search for `d4 d5 Nf3 Nf6` selected the expected position in the live UI.
- Routes A and B reached the exact target in the live comparison UI, with different highlighted map paths.
- The route API returned three distinct routes. Independent chess.js replay verified each ending against the normalized target FEN.
- Live continuation selection opened a new position. Practice accepted `e6`, the bot replied `Bxf6`, and control returned to the player.
- API name search for Najdorf passed. Invalid FEN and negative pagination requests returned HTTP 400.
- The live layout was inspected at the browser's available 517 × 757 viewport. A requested desktop viewport override did not take effect; this check does not claim a fresh desktop-layout regression pass.

## Local checks

- `npm test`: passed. 17 ingestion tests, 37 Python tests, 15 web tests and 33 opening tests passed; two optional database tests were skipped. Type checking passed.
- `npm run build`: passed.
- Persistent store regenerated with 8,207 positions, 8,423 moves, 3,887 source lines and 41,990 occurrences. The 3,887 includes the 3,865 named openings plus supplemental source routes.
- Reopened the persistent directory read-only and queried position count and stored move relationships successfully.
- Reviewed tracked files and scanned 338 historical blobs for common credential patterns; no matches. This is a limited pattern review, not a security audit.

## Submission assets

- Public GitHub repository: https://github.com/rajvardhan19/chessbase-something
- Required topic `relate` and recommended `relate-neo4j-hackathon` verified.
- Root README contains setup commands, Relate rationale, persistent-store location, graph inspection queries, limits and AI/reuse disclosures.
- Store: `data/relate/openings/` (ephemeral process lock files excluded).
- Video: `docs/submission/theoria-demo.mp4`, approximately 84 seconds, captioned presentation using screenshots from the live demo. No third-party music or narration.
- Description: `docs/submission/ENTRY.md`.

## Submission confirmed

On December 11, 2026, Devpost displayed “Project submitted!” and the project page listed “Submitted to Relate by Neo4j Hackathon”.

- Project: https://devpost.com/software/theoria-connected-chess-openings
- Submission ID: 1345881
- Entrant: Rajvardhan Patil (solo)
- Video: https://youtu.be/Sh8HKvdDro4 (unlisted, 1:24)
- Public repository and persistent directory store included.

The submission was confirmed before the December 11, 2026, 9 p.m. Eastern deadline.
