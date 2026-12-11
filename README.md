> **Relate hackathon demo:** [Docker setup, persistent store and demo walkthrough](docs/HACKATHON_DEMO.md).

# Theoria opening universe

The home page and `/explore` are **one 3D opening universe**: all 3,865 named Lichess openings plus famous games and opening traps (about 8,200 positions) on a single canvas. Click an opening to light up its branch, with board, moves and practice in the side panel. Switch to White or Black perspective, or filter by first move. Search accepts names, ECO codes or moves (`e4 c5 Nf3`). Neo4j is the default graph backend, with White/Black repertoire filters, historic gold positions and practice in a separate tab. See [Neo4j setup and schema](services/openings/README.md). The earlier synthetic replay viewer remains at `/demo`.

# Chess Event Intelligence Platform

A chess viewing and research platform that connects live or replayed games to historical positions, player tendencies, and sourced professional relationships.

**Status:** the first demonstration runs locally on a synthetic fixture corpus. It covers replay with evidence-backed context cards, a historical comparison mini-board with first divergence, and a creator card queue with a local overlay preview. The M0 gate (database benchmark, production contract freeze, data-source decisions) is still open. See the [task ledger](docs/TASKS.md) and the [P09 review](docs/milestones/M1-first-demo-review.md).

All players, games, relationships, and timings in the demo are fictional and labeled as such in the UI.

## Run it

Requires Node 22+ (type stripping for web unit tests needs Node 22.18+), Python 3.12, and [`uv`](https://docs.astral.sh/uv/).

```sh
npm run setup   # npm ci, Python venv + locked API deps, generate fixtures
npm run dev     # API on 127.0.0.1:8000, viewer on http://127.0.0.1:3000
```

The overlay preview is at `/overlay`. Keep the replay desk open in the same browser.

## Check it

```sh
npm test              # ingestion, API, web unit tests, typecheck
npm run test:e2e      # browser journeys (starts or reuses both servers)
npm run build         # production build of the web app
```

For e2e, run `npx playwright install chromium` once, or use an installed Chrome with `E2E_BROWSER_CHANNEL=chrome npm run test:e2e`.

After editing `data/fixtures/source.json`, run `npm run fixtures` and restart the API.

## Storage spike (optional, M0)

The demo does not need databases. To run Neo4j and PostgreSQL locally (Docker or Colima, plus Compose):

```sh
cp .env.example .env   # then set your own local passwords
docker compose --env-file .env -f infra/compose.yaml up -d --wait   # or: docker-compose ...
npm run test:stores    # correctness against both databases — WIPES their local data
node services/ingestion/spike.mjs --games 20000 --reset   # synthetic import + latency benchmark
```

With Colima, use its context: `DOCKER_CONTEXT=colima`. Results are in [docs/milestones/storage-spike.md](docs/milestones/storage-spike.md).

## Layout

| Path | What it is |
| --- | --- |
| `apps/web/` | Next.js viewer, comparison, creator desk, overlay preview |
| `services/api/` | FastAPI fixture API and deterministic context engine ([README](services/api/README.md)) |
| `services/ingestion/` | chess.js fixture validation, position identity, projection spike |
| `packages/contracts/` | Shared TypeScript contract for API payloads ([README](packages/contracts/README.md)) |
| `data/fixtures/` | Authored synthetic corpus and generated outputs ([README](data/fixtures/README.md)) |
| `tests/e2e/` | Playwright journeys for the first demonstration |
| `infra/` | Optional Neo4j/PostgreSQL Compose config (not used by the demo yet) |
| `docs/` | Decisions, licenses, source review, task ledger, milestone reports |

## Planning documents

- [Build plan](BUILD_PLAN.md): product scope, architecture, contracts, milestones, acceptance gates.
- [Decisions](docs/DECISIONS.md) and [license register](docs/LICENSES.md).
- [Agent task template](docs/AGENT_TASK_TEMPLATE.md) for bounded multi-agent assignments.
