# Opening universe: Relate and optional Neo4j

The live hackathon demo and Docker image use Relate. See the root README for the credential-free setup. The code defaults to Neo4j only when no backend is configured. `OPENING_GRAPH_BACKEND=catalog` is an explicit offline preview for development/testing; a failed Neo4j read returns 503 and never silently switches sources. The frontend's Discover panel identifies the data source.

## Local setup

The repo already includes `neo4j-driver` and `infra/compose.yaml`. In the ignored root `.env`, retain your existing password and add:

```dotenv
NEO4J_URI=bolt://127.0.0.1:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-local-password
NEO4J_DATABASE=neo4j
OPENING_GRAPH_BACKEND=neo4j
```

Start your Docker engine, then:

```sh
docker compose --env-file .env -f infra/compose.yaml up -d neo4j
npm run openings:import
npm run dev
```

If using the existing Colima context, use `docker --context colima compose ...` without changing the global Docker context. Start Colima first if it is stopped. On this machine Compose is installed as a standalone command: `DOCKER_CONTEXT=colima docker-compose --env-file .env -f infra/compose.yaml up -d neo4j`. For an existing stopped service, `docker --context colima start chess-intelligence-neo4j-1` is sufficient. Compose also interpolates `POSTGRES_PASSWORD`; the existing root `.env` already contains that setting. For deployment, provide the server environment directly. Next.js launched independently reads `apps/web/.env.local`, whereas `npm run dev` and the importer explicitly load the ignored root `.env`. Do not commit credentials or use NEXT_PUBLIC_ variables.

Open `/explore` or `/`. The previous synthetic replay desk is preserved at `/demo`.

## Stored graph

```text
(:OpeningCatalog {id, activeRevision})
(:OpeningSnapshot {id})-[:CONTAINS]->(:UniversePosition {key})
(:OpeningSnapshot)-[:HAS_LINE]->(:OpeningLine)
(:OpeningLine)-[:REACHED {ply, fen, san, uci, moves}]->(:UniversePosition)
(:UniversePosition)-[:LEGAL_MOVE {revision, uci, san, lines}]->(:UniversePosition)
(:OpeningSnapshot)-[:ANNOTATES {names, stories}]->(:UniversePosition)
```

`UniversePosition.key` is normalized piece placement, side to move, castling rights and legally available en passant. It ignores clocks. Full occurrence FENs retain clocks for practice. Different knight squares never merge. There is one position per key across revisions; each line retains its ordered occurrences, so converging move orders are not lost.

Line metadata and historical-story text are stored as JSON properties; positions and legal-move edges are actual graph entities, not a serialized graph blob. Historical continuations live in sourced story records, with only the prefix through the landmark entering the map. The complete pinned Lichess CC0 catalog contains 3,865 named opening lines; six additional routes are explicitly illustrative, and two landmarks link their historical sources. White/Black selects viewing and playing perspective, not exclusive ownership of an opening.

All input is legally replayed before writing. Unique constraints protect ids. An import creates an immutable content-addressed snapshot in one managed transaction and publishes its id last. Repeat imports of the same catalog are idempotent. Old snapshots remain available to in-flight readers; corrections publish a new version without deleting unrelated graphs. Garbage collection is intentionally not automatic. This schema uses dedicated labels and does not rewrite the legacy event-storage schema. Do not run legacy benchmark reset commands against a database containing data you need to retain.

## API and queries

- `GET /api/explore?q=Najdorf&family=Sicilian%20Defense&page=0`: global search, exact family filtering and zero-based pagination. Loads at most 20 complete routes from Neo4j. Returns total/matching coverage, available families and the featured openings. Empty results return an empty graph; invalid input returns 400. No browser credentials.
  - `q` made only of moves (`e4 c5 Nf3`, `1. e4 c5 2. Nf3`, castling as `O-O` or `0-0`) matches lines that **begin** with that move order. If none do, it matches lines that contain the sequence anywhere (`Bb5`). Any other `q` matches names and ECO codes. `coverage.search` reports `moves`, `moves-anywhere`, `name` or `none`.
- `GET /api/explore/universe`: the **whole catalog at once** for the landing view. It is a slim Neo4j read (positions with depth, moves with SAN, names and stories; no per-line routes), about 960 KB, or 175 KB gzipped, for 8,017 positions. `services/openings/universe.mjs` lays it out as a radial tree:
  - Radius grows with the square root of ply depth, and each branch's angle is proportional to the positions beneath it.
  - Each position belongs to its own opening family, or else its nearest named ancestor's.
  - Transpositions (8,228 moves − 8,016 tree edges = 212) are separate cross-links.
  - Each featured opening is pinned once, at its shallowest position.

  The result is cached in the server process per catalog revision and `LAYOUT_VERSION`. Failure is an explicit 503, never a silent switch to the bundled catalog.
- `GET /api/explore/neighbors?fen=<encoded FEN>`: parameterized outgoing legal-move query, limited to 64 results. Invalid FEN returns 400; unavailable database returns 503.

Example in Neo4j Browser:

```cypher
MATCH (c:OpeningCatalog {id:'continuum-complete'})
MATCH (a:UniversePosition)-[m:LEGAL_MOVE]->(b:UniversePosition)
WHERE m.revision=c.activeRevision
RETURN a,m,b LIMIT 100;
```

`/` and `/explore` are **one explorer**: every stored position and move on a 3D canvas. The old 20-route "detailed map" was removed on 2026-12-04; its inspector, practice link, historic replay and discovery list moved into the side panel. Code: `apps/web/app/explore/page.tsx` and `apps/web/app/components/universe/` (`model.ts` pure graph helpers, `UniverseCanvas.tsx`, `Inspector.tsx`).
- **Glow.** Clicking a position lights up its branch: the moves from the start plus every continuation, transpositions included. Clicking a family label or list row lights up the family. Search lights its matches. Hovering a family in the list previews it. Everything else dims; Esc or clicking empty space clears.
- **Side panel.** One search box takes names, ECO codes or moves (prefix from the start, else anywhere along a line). A selected position shows:
  - the board, names and ECO, moves;
  - other move orders reaching it, and the named lines continuing from it;
  - **Play from here**;
  - for historic games, the story with **Reveal original game**.

  With nothing selected, the panel lists the families, historic landmarks and junctions.
- **Perspective.** ♔ White and ♚ Black flip the board and set the practice side. They also light up that side's opening families, which is approximate: `sideOf` in `universe.mjs` uses name words (Defense, Declined, Countergambit → Black; Attack, System, Opening → White), else the side that made the move reaching the family's first named position.
- **First-move filter.** All paths, 1.e4, 1.d4, 1.Nf3 or 1.c4 dims everything outside that branch; it combines with the perspective.
- **3D.** Orthographic projection over a bowl, with deeper plies lower; yaw 0 and pitch 0 is the flat top-down view.
  - Plain drag pans. Right-drag or Alt-drag rotates, as do the ⟲/⟳ and tilt buttons and Shift+arrow keys.
  - Scroll or +/− zooms; **Top view** flattens; **Show everything** refits.
  - The canvas exposes `data-yaw`, `data-pitch`, `data-pan` and `data-lit` for tests.
- **Labels.** Featured openings, historic games and the selection are always labelled (nudged apart, kept on screen). Families appear by size where they fit, named lines inside a lit branch next, and any named position once zoomed in.
- **Links.** `#position=<key>`, `#family=<name>` and `#moves=<SAN>` select and fly to the target; old `#view=map&…` links map onto these. The practice page links back with `#position=`.

`/api/explore` (20-route pages) and `/api/explore/neighbors` remain as APIs; the UI no longer pages. The complete catalog has 8,017 positions and 8,228 move edges. The neighbor endpoint is available for a future node-centered expansion interaction. Stored coordinates are presentation metadata, not chess evidence. The canvas renderer and its 3D projection are frontend code, not Neo4j.

## Validation

```sh
npm run test:openings
npm run typecheck
npm run build
E2E_BROWSER_CHANNEL=chrome npm run test:openings:e2e
OPENING_E2E_BACKEND=neo4j E2E_BROWSER_CHANNEL=chrome npm run test:openings:e2e
NEO4J_TESTS=1 node --env-file=.env --test services/openings/neo4j.test.mjs
```

The last command is a real database integration test. It creates an isolated catalog id and checks round-trip fidelity, duplicate-import behavior, outgoing moves and correction publication. It intentionally retains its small test snapshots instead of deleting shared positions. It requires an available Neo4j server; an ordinary test run explicitly skips it. Offline browser tests run the production build at port 3107 with catalog mode, and do not verify Neo4j connectivity.

Verified locally on 2026-12-03: starter import (103 positions, 105 move edges, 27 lines), eight isolated checks, real Neo4j round-trip integration, five production-browser journeys in Neo4j mode, four offline browser journeys, TypeScript and production build. No external API key is needed for this starter corpus.

## Reproducible catalog and next scale boundaries

`data/openings/lichess/` contains all five upstream TSV files and CC0 license at commit `48a8c0e733facfdc9a3723fe882e51ec28014074`. `npm run openings:catalog` deterministically builds `complete.json`, including SHA-256 file hashes, stable content-derived line ids, ECO codes, pinned source links and the separately sourced landmark records. `npm run openings:import` validates every legal move and publishes this full catalog. The original `catalog.json` remains a small regression fixture; set `OPENING_CATALOG_ID=continuum-starter` explicitly only when testing that old snapshot. The default is `continuum-complete`. No API key is required.

This is broad named-opening coverage, not all possible positions, all transpositions, or a historical-games database. Search currently uses a server-local immutable catalog index and reads the selected routes from Neo4j. Deploy that index and its matching imported snapshot together. The importer uses a single atomic transaction sized for this catalog, with a 120-second write timeout; do not use it as a million-game importer.

Next implementation stages for a public platform:

1. Node-centered expansion with revision-pinned cursors, adjacent routes and back/forward navigation; GPU rendering and level-of-detail only after measuring view limits.
2. Separately licensed game ingestion with source manifests, duplicate detection, reviewed player identities, resumable staging batches and atomic publication. Never infer player relationships from shared openings alone.
3. Derived statistics with explicit corpus/sample counts, date/rating/time-control filters and incremental aggregation; opening names alone do not establish popularity or novelty.
4. Saved repertoires and user accounts, engine workers with resource quotas, accessible keyboard routes, mobile usability, rate limiting, cache invalidation, observability, backups/restore tests and load testing before public launch.

### Iconic positions to try

`data/openings/landmarks.json` adds 7 famous games and 7 opening traps to the original 2 historic games (Opera, Evergreen). Each pauses at `landmarkPly`, just before its famous move (`keyMove`). The panel's "Try these" section lists them, the map marks games in gold ✦ and traps in teal ⚑, and **Play from here** starts you as the side to move.

- **Famous games:**
  - Immortal Game (1851)
  - Gold Coins Game (1912)
  - Peruvian Immortal (1934)
  - Game of the Century (1956)
  - Fischer–Spassky game 6 (1972)
  - Deep Blue–Kasparov game 6 (1997)
  - Kasparov's Immortal (1999)
- **Opening traps:** Légal, Elephant, Lasker, Noah's Ark, Fishing Pole, Fool's Mate, Scholar's Mate.

Game scores are facts taken from each linked Wikipedia article's game score, checked 2026-12-04. Descriptions are original and article prose is not reproduced. `npm run openings:catalog` merges the file into `complete.json`; re-run `npm run openings:import` to publish a new Neo4j revision.

`services/openings/landmarks.test.mjs` checks that:
- every line replays legally;
- the stored key move is the one played after the pause;
- the description names the side actually to move;
- the documented mates are checkmate;
- each story sits at its exact position in the compiled catalog.

These are curated illustrations, not a games database; adding opening names does not manufacture historical evidence.

Verified 2026-12-04 (one explorer):
- opening unit tests: universe completeness; every drawn path and every transposition move replayed with chess.js; family, ECO, story and side data; move search; a live Neo4j `universe()` round-trip;
- web unit tests for `model.ts`: branches through transpositions, move walking, name/ECO/move search, first-move and side masks;
- browser journeys, 11/11 in catalog mode and 12/12 in Neo4j mode: painting every line; selection glow and inspector with practice; Black perspective; first-move filter; search; historic replay; pan, rotate and Top view; links including old `#view=map`; explicit failure; mobile; catalog and neighbor APIs.

Verified 2026-12-04: full catalog import into local Neo4j (3,873 total routes including supplements), bounded-read and publication integration tests, catalog pagination coverage, production build and six browser journeys in real Neo4j mode. The browser suite covers search, family paging, practice, historical replay, explicit failure, mobile width and neighbor queries.

## Theoria internet deployment (Railway + Neo4j Aura)

The web branding is Theoria (renamed from Knightspace on 2026-12-04; the Git branch `codex/knightspace-deploy` keeps its old name). Database catalog ids stay unchanged to preserve existing imports. The explorer draws the whole catalog from `/api/explore/universe`; `/api/explore` still serves 20-route pages for API clients and remains the health check below.

The root `Dockerfile` builds a standalone Next.js service, runs as the unprivileged Node user, binds `0.0.0.0:$PORT`, and includes an explicit import command. `.dockerignore` excludes local environment files and credentials. Configure the Railway service health check as `/api/explore`, so an empty/unavailable graph fails readiness instead of producing a false successful deployment. New Railway services no longer accept the legacy `railway.json` configuration; service settings must be configured explicitly. This deployment serves `/`, `/explore`, `/play` and opening APIs; the legacy Python championship demo is not part of this container.

1. Sign in to Railway and Neo4j Aura. Create an Aura database and save its supplied credentials securely. Use its `neo4j+s://` URI; a laptop's `bolt://127.0.0.1` cannot serve a cloud deployment.
2. Supply server-only runtime variables in Railway: `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`, `NEO4J_DATABASE=neo4j`, `OPENING_GRAPH_BACKEND=neo4j`. Keep `OPENING_CATALOG_ID=continuum-complete` or omit it. Never commit the credentials or use `NEXT_PUBLIC_` names.
3. Before the first web deployment's readiness check, import the catalog using this image as a one-off job with command `node scripts/import-openings.mjs` and the Aura environment. Alternatively run the importer locally with Aura credentials provided through a secure environment. Imports publish atomically and preserve unrelated data. Do not run the legacy benchmark reset scripts.
4. Deploy the repository using the root Dockerfile. Generate a Railway public domain targeting the injected `PORT`, then verify `/api/explore`, global search, historic replay, and `/play` from the public URL. Set a custom domain only after ownership and DNS are available.

Account authentication, plan selection and cloud credentials are not included in the repository. This preparation does not itself establish a public deployment or domain availability.

## Persistent Relate importer

Install the locked dependencies with `npm ci`, then run:

```sh
npm run openings:import:relate
# Optional explicit source and destination directory:
npm run openings:import:relate -- data/openings/complete.json .runtime/relate/openings-v2
node --test services/openings/relate.test.mjs
```

The importer uses embedded `@relate/relate` 1.6.0; no Neo4j server, credentials,
PostgreSQL, or model API key is required. `RELATE_DATABASE_PATH` can set the default
output directory. Paths passed on the command line take precedence. This is a
**directory store**, not a single `.rl` file; copy the entire closed directory.

The default persistent store is `.runtime/relate/openings` (ignored by Git).
`theoria-manifest.json` inside it records catalog revision, schema version, counts,
and SHA-256 fingerprints of graph content. The reproducible catalog source remains
`data/openings/complete.json`; line metadata retains its source and license.
A submission artifact must separately include the closed store or demonstrate it.

The importer validates every catalog line through the existing chess.js compiler,
then builds a fresh sibling staging directory in a transaction. It checkpoints,
closes, reopens read-only, and compares every position, move, line and occurrence
against the compiled source before renaming the directory to its destination.
Repeating the same import verifies and reuses the store without adding records.
A different catalog revision, schema, or corrupted graph is rejected; use a new
versioned directory to import an updated catalog. Existing stores are never erased.
An adjacent `.import-lock` directory prevents concurrent importer runs. After a
hard crash, confirm no importer is running before manually removing its stale lock;
normal failures clean their staging directory and lock automatically.

Schema:

```text
(Catalog)-[:HAS_LINE]->(OpeningLine)-[:HAS_OCCURRENCE]->(PositionOccurrence)
(PositionOccurrence)-[:AT_POSITION]->(Position)
(Position)-[:LEGAL_MOVE {uci, san, lines}]->(Position)
```

Position keys are normalized FEN strings including side to move, castling rights,
and legal en passant. Move counters are omitted only from identity; each occurrence
retains its original full FEN, ply, SAN and UCI. Order occurrences by `ply` to replay
an opening. `LEGAL_MOVE.lines` means catalog membership, never game popularity.
Historic/trap lines preserve their full original metadata and PGN, while their graph
occurrences stop at the compiler's selected landmark, matching the existing app.

Example inspection from the repository root:

```sh
node --input-type=module <<'JS'
import {Database} from '@relate/relate';
const db = Database.open('.runtime/relate/openings', {readOnly:true});
const conn = db.connect();
try {
  console.log(conn.query('MATCH (p:Position) RETURN count(p) AS positions').rows);
  console.log(conn.query('MATCH (l:OpeningLine) RETURN l.id AS id LIMIT 5').rows);
} finally { conn.close(); db.close(); }
JS
```

The importer is independent of the web server. See below to enable Relate for
application queries; the live hackathon deployment uses Relate.

## Run the explorer with Relate

After importing, run from the repository root:

```sh
OPENING_GRAPH_BACKEND=relate \
RELATE_DATABASE_PATH="$PWD/.runtime/relate/openings" \
npm run dev --workspace apps/web
```

For the production browser regression suite:

```sh
npm run build
OPENING_E2E_BACKEND=relate \
RELATE_DATABASE_PATH="$PWD/.runtime/relate/openings" \
npm run test:openings:e2e
```

`RELATE_DATABASE_PATH` is required for web mode; use an absolute directory path.
No Aura credentials are needed. The web adapter opens the store read-only and
queries actual Position, LEGAL_MOVE and occurrence relationships. Source metadata
is used to reconstruct labels and legally replay historic stories. It does not
substitute compiled catalog topology for a database query.

Universe, filtered opening routes and continuation endpoints support Relate.
Search uses the bundled catalog index, so the reader checks its revision against
the database and returns an error on mismatch. Import an updated catalog to a new
path and restart the web process to switch revisions. Do not replace a directory
while the application has it open. Missing stores, unsupported schemas and query
failures return HTTP 503 rather than falling back to catalog mode.

The live Railway deployment was verified on December 11, 2026 with `storage.backend: relate`. Set the backend and persistent path explicitly when deploying.

## Exact route comparison (Relate)

Select a position and click **Other ways to reach here**. Choose two distinct
catalog prefixes, replay either with the step controls, and follow its blue (A)
or amber (B) path and current-position ring on the universe map. Source-line names
may describe a continuation beyond the selected position; they are not a claim
that the current board already has that opening classification.

`GET /api/explore/routes?fen=...` is Relate-only. It examines up to 256 stored
occurrences and returns at most eight distinct UCI prefixes. Every returned prefix
is legally replayed from the initial position; all stored FENs, SANs, position keys
and ply indices must agree. The ending must match the requested normalized FEN.
This is a bounded catalog search, not enumeration of all legal chess histories.
Move counters may differ; repetition/draw-claim histories are not equated.
Invalid FEN returns 400; unavailable databases or invalid stored routes return 503.

A reproducible comparison position is:
`rnbqkb1r/ppp1pppp/5n2/3p4/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 1`.
The current catalog supplies prefixes including `d4 d5 Nf3 Nf6`,
`Nf3 d5 d4 Nf6`, and `d4 Nf6 Nf3 d5`.

## Linked continuation arrows

The selected-position board draws the outgoing moves already loaded from the graph.
Each SAN is legally replayed with chess.js and its resulting normalized FEN must
match the edge's destination before an arrow is shown. Hover or keyboard-focus an
arrow or move-list button to highlight that edge and its descendants on the map;
click, Enter or Space selects its destination. The move list remains usable when
arrows are hidden. Arrow coordinates rotate with Black perspective. Promotion
choices have distinct curved paths and explicit SAN/UCI labels; castling arrows
show the king's move and en-passant arrows show the capturing pawn's move.

All arrows have equal width. They encode catalog continuations, not game frequency,
win probability or engine strength. A position with no catalog edges may still have
legal chess moves. Comparison replay and move preview keep separate state: leaving
a continuation restores the active route-comparison highlight.
