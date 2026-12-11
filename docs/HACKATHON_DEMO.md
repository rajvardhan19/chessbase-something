# Theoria — Relate hackathon demo

Explore chess openings as connected positions. Compare distinct move orders that
reach the same exact position, replay their paths, and select legal continuations
from linked board arrows.

## Run the packaged demo

```sh
docker build -t theoria-relate .
docker run --rm -p 3000:3000 theoria-relate
```

Open http://localhost:3000. No Aura, PostgreSQL or LLM credentials are required.
The image imports and verifies the catalog during its build, then runs the web
server as the unprivileged `node` user. Relate opens the resulting immutable
**directory store** at `/app/data/relate/openings` read-only. The directory includes
`theoria-manifest.json`, with catalog revision, counts and fingerprints.
The graph survives application restarts and is reproduced on each image build.
There is no runtime database download or network database dependency.

To inspect/extract the persistent graph without starting the web server:

```sh
docker create --name theoria-artifact theoria-relate
docker cp theoria-artifact:/app/data/relate/openings ./theoria-relate-store
docker rm theoria-artifact
```

Use the Relate Node package or CLI to inspect the extracted directory. See
[the opening service documentation](../services/openings/README.md) for queries
and the non-Docker workflow.

## Demo sequence

1. Open the universe: 3,865 named opening lines, plus sourced historic/trap routes.
2. Search `d4 d5 Nf3 Nf6`, then select the result.
3. Click **Other ways to reach here**. Compare two source-line prefixes.
4. Replay A and B. The board and coloured map paths follow the moves; both
   reach the same pieces, side to move, castling rights and legal en passant.
5. Hover or keyboard-focus a continuation arrow. Its graph branch lights up.
6. Select a continuation, then **Play from here** for the local practice bot.

The route API returns at most eight distinct routes from at most 256 stored
occurrences. Each returned route is legally replayed and checked against stored
positions. No claim is made that these are all possible chess histories.

## Deployment configuration

The Docker image defaults to:

- `OPENING_GRAPH_BACKEND=relate`
- `RELATE_DATABASE_PATH=/app/data/relate/openings`
- `HOSTNAME=0.0.0.0`, `PORT=3000`

On Railway, set the first two explicitly: existing service variables override
Docker defaults. Keep one replica for the demo. Health check: `/api/explore`.
After deployment, `/api/explore/universe` must report `storage.backend: relate`.
Verify route comparison, arrows and practice at the public HTTPS address.

To roll back, redeploy the previous successful image and restore its
`OPENING_GRAPH_BACKEND=neo4j` configuration. The Aura instance is not modified by
this release. The new graph is packaged rather than stored on a writable volume;
this demo does not persist user-created annotations or accounts.

## Submission boundaries

The 3D universe and source catalog predate the Relate integration. New work:
persistent Relate import and verification, read-only web queries, exact stored-route
comparison with synchronized replay, and linked continuation arrows.

This is a deterministic graph application, not an LLM agent. The practice bot is
local and limited, not Stockfish. Catalog line counts are not game frequencies;
no win-rate or engine-strength claims are displayed. Source metadata and licenses
are preserved with opening lines; source-line names can describe later moves.

The live demo is https://theoria.up.railway.app. The inspectable persistent store is
committed at `data/relate/openings/`; the root README explains how to query it.
The Devpost entry also needs the public repository with topic `relate`, a description,
AI/reuse disclosures, and participant eligibility details. Submission is a separate
step from deployment; do not infer submission from a working demo.
