# Theoria — connected chess openings

## Tagline
Different move orders. One connected chess universe. Powered by an inspectable, embedded Relate graph.

## Inspiration
Chess players learn opening sequences, but the connections between them are often hidden. A different move order can reach the same position. Theoria makes that relationship visible and lets players compare the routes before choosing their next move.

## What it does
Theoria maps 3,865 named openings into 8,207 positions and 8,423 move edges. Search by name, ECO code or moves; explore opening families, historic positions and traps; compare stored routes into an exact position; replay their paths; choose a legal continuation from board arrows; and practice against a local bot.

## How we built it
Relate runs embedded in the Next.js server using persistent directory mode. The graph connects opening lines to ordered occurrences, occurrences to exact positions, and positions through LEGAL_MOVE edges. Queries supply the universe, outgoing moves and alternative routes. Ordered occurrences preserve histories even when their final positions merge.

The importer legally replays input, builds a staged graph transactionally, closes and reopens it read-only, then verifies counts and content fingerprints before publication. The web adapter checks the catalog revision and fails explicitly if its graph is unavailable. The committed store is at data/relate/openings and can be inspected with the README's Cypher examples.

The client uses React, TypeScript and a canvas map; chess.js verifies moves and positions. Railway serves the Docker-packaged application. No paid API, LLM key or separate database service is needed.

## Challenges
A transposition must preserve the side to move, castling rights and legal en passant, not just piece placement. We also needed to preserve each source line's ordered occurrences and prove that both replayed routes arrive at the requested position. Reproducible persistence required validating the reopened graph rather than trusting a successful write.

## Accomplishments
The running application connects visual exploration to an actual persistent Relate graph. Players can replay two distinct histories to one verified target and continue directly into practice. Judges can clone the project, inspect the stored graph, or rebuild it from the pinned catalog without credentials.

## What we learned
A graph can merge equivalent states while preserving the paths that produced them. Explicit occurrence nodes and legal replay make that distinction inspectable instead of relying on an opening name or visual similarity.

## What's next
Broader route coverage, richer repertoire tools and more accessible exploration controls, with the same explicit distinction between catalog coverage and real-game statistics.

## Reused code and AI disclosure
The earlier 3D explorer, source catalog, practice bot and Neo4j backend predate the Relate integration and are reused. The repository begins November 30, 2026; the Relate integration was committed December 10. Relate-specific work adds persistent import and verification, read-only embedded queries, exact stored-route comparison with synchronized replay, and linked continuation arrows.

OpenAI Codex assisted coding, debugging, tests, documentation and submission preparation. The runtime is deterministic and makes no LLM calls. Third-party components include Relate, chess.js, Next.js, React, TypeScript and optional neo4j-driver. Lichess chess-openings data is CC0, with notices preserved; historical landmarks retain source references. Separate legacy broadcast data has CC BY-SA attribution and is not used by this demo.

## Limitations
Comparison returns up to eight routes from 256 stored occurrences; it is not an exhaustive history search. Catalog line counts are not game frequency or win rates. The practice bot is not Stockfish or Elo-rated. The demo does not save accounts or user annotations.

## Links
- Demo: https://theoria.up.railway.app
- Repository: https://github.com/rajvardhan19/chessbase-something
- Walkthrough: docs/HACKATHON_DEMO.md
- Captioned demo video: https://youtu.be/Sh8HKvdDro4 (84 seconds, unlisted)
- Devpost project: https://devpost.com/software/theoria-connected-chess-openings

## Submission state
Submitted successfully on December 11, 2026. Devpost displayed “Project submitted!” and “Submitted to Relate by Neo4j Hackathon”.

Project: https://devpost.com/software/theoria-connected-chess-openings
Submission ID: 1345881. Solo entry. Video: https://youtu.be/Sh8HKvdDro4 (unlisted).
