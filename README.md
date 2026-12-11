# Theoria — connected chess openings with Relate

Explore 3,865 named openings as one graph. Compare different move orders that reach the same position, replay their paths, and choose legal continuations directly on the board.

**[Try the live demo](https://theoria.up.railway.app)** · [Judge walkthrough](docs/HACKATHON_DEMO.md) · [Graph schema and queries](services/openings/README.md) · [84-second captioned demo](docs/submission/theoria-demo.mp4)

## Use case

Chess openings are usually taught as separate sequences. Transpositions connect those sequences: different move orders can arrive at exactly the same position. Theoria lets players see those connections, compare how they got there, and practice what comes next. The current map contains 8,207 positions, 8,423 moves and 149 opening families, plus sourced historic games and traps.

## How it uses Relate

- **Mode: persistent directory store**, opened read-only by the web server. This makes the graph inspectable, portable and reproducible without a database service or API key.
- Positions connect through `LEGAL_MOVE` relationships. Opening lines connect to ordered occurrences, which connect to positions. Occurrences preserve the different paths into a shared position.
- Embedded `@relate/relate` 1.6.0 runs graph queries inside the Next.js server. The universe, outgoing moves and route comparison read the stored graph. A bundled search index selects catalog lines; its revision must match the database.
- Import validates legal chess moves, commits a staged graph, closes and reopens it, and checks counts and content fingerprints. The runtime never silently substitutes mock data if the database fails.
- Position identity includes pieces, turn, castling rights and legal en passant. Move counters are excluded from opening identity; full occurrence FENs remain available for replay.

## Setup and run

### Docker

```sh
docker build -t theoria-relate .
docker run --rm -p 3000:3000 theoria-relate
```

Open http://localhost:3000. No Neo4j Aura, PostgreSQL, paid service or LLM key is required. The image regenerates and verifies its persistent store during the build.

### Node.js

Requires Node.js 22.18+ and npm.

```sh
npm ci
npm run openings:import:relate -- data/openings/complete.json data/relate/openings
OPENING_GRAPH_BACKEND=relate RELATE_DATABASE_PATH="$PWD/data/relate/openings" npm run dev --workspace apps/web
```

Open http://localhost:3000. The import command verifies and reuses a matching existing store. For a different catalog revision, use a new destination directory.

## Where the data lives

The committed persistent graph is **[`data/relate/openings/`](data/relate/openings/)**. Copy the entire closed directory, including its manifest, nodes, relationships and WAL files. It is not a single `.rl` file. `theoria-manifest.json` records the catalog revision, counts and SHA-256 fingerprints. The reproducible input is `data/openings/complete.json`.

Inspect it after `npm ci`:

```sh
node --input-type=module <<'JS'
import {Database} from '@relate/relate';
const db = Database.open('data/relate/openings', {readOnly: true});
const conn = db.connect();
try {
  console.log(conn.query('MATCH (p:Position) RETURN count(p) AS positions').rows);
  console.log(conn.query('MATCH (a:Position)-[m:LEGAL_MOVE]->(b:Position) RETURN m.san AS move LIMIT 10').rows);
} finally { conn.close(); db.close(); }
JS
```

Docker stores the same graph revision at `/app/data/relate/openings`. The live backend can be checked at [`/api/explore/universe`](https://theoria.up.railway.app/api/explore/universe): `storage.backend` must be `relate`.

## Try the connected-context workflow

1. Search `d4 d5 Nf3 Nf6` and select the matching position.
2. Click **Other ways to reach here**.
3. Replay routes A and B, then use **Go to target**. Both reach the same exact position, while the map highlights their distinct paths.
4. Close the comparison. Focus or hover a continuation arrow to highlight its branch; select it to move there.
5. Use **Play from here** to practice against the local bot.

Route comparison returns up to eight distinct catalog routes from at most 256 stored occurrences. It does not enumerate every possible chess history. Line counts are catalog coverage, not game frequencies or win rates. The bot is a small local practice engine, not Stockfish.

## Validation

```sh
npm run test:openings
npm run test:web
npm run typecheck
npm run build
```

The full `npm test` also checks the earlier Python fixture API and requires the environment installed by `npm run setup`. Browser regression instructions are in the [opening service guide](services/openings/README.md).

## Sources, reuse and AI disclosure

Opening names and move sequences come from the pinned [Lichess chess-openings](https://github.com/lichess-org/chess-openings) CC0 catalog; its license is retained in `data/openings/lichess/COPYING.txt`. Historic games and traps carry individual source metadata. The separate legacy championship datasets retain CC BY-SA attribution and are not used by this opening demo. See [source review](docs/SOURCE_REVIEW.md) and [license register](docs/LICENSES.md).

The 3D explorer, catalog and earlier Neo4j integration were built before the Relate-specific work and are disclosed as reused project code. The Relate contribution adds persistent import and verification, read-only embedded queries, exact stored-route comparison with synchronized replay, and linked continuation arrows. Repository history starts November 30, 2026; the Relate integration was committed December 10, 2026.

OpenAI Codex assisted with coding, debugging, tests, documentation and submission preparation. The application itself is deterministic and makes no LLM calls. It uses Relate, chess.js, Next.js, React and TypeScript; the optional older backend uses neo4j-driver. Railway hosts the live demo.

The earlier event-platform prototype and broader roadmap are retained as [legacy documentation](docs/LEGACY_DEMO.md) and [BUILD_PLAN.md](BUILD_PLAN.md); they are not claims about the hackathon demo's feature set.
