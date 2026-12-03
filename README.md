# Continuum · Opening Universe

An interactive 3D opening map with exact-position transpositions, searchable openings, gold historic landmarks, and local bot practice. Open `/` or `/explore`. The map fills the viewport; selecting a node opens a compact preview, and **Play from here** launches a dedicated `/play` tab while preserving the original map. Use White openings / Black defenses to filter repertoire families; choosing Black also orients practice for Black. Scroll to zoom, drag to orbit, Shift-drag to pan, or select a position and choose Move closer. The standalone opening collection needs no API key or championship feed.

The starter collection contains 19 named Lichess CC0 opening lines, six illustrative transposition routes, and two sourced historic landmarks (Opera Game and Evergreen Game). The graph contains 103 positions and five convergences; it is intentionally not exhaustive. Historic continuations are revealed only on request. The practice opponent is a bounded local search bot, not Stockfish or an Elo-rated engine.

Earlier event-viewing work remains available at `/championship`, with the synthetic replay desk at `/demo` and creator overlay at `/overlay`.

**Legacy event-platform status:** the first demonstration runs locally on a synthetic fixture corpus, with in-memory or PostgreSQL history. Replay, evidence-backed context cards, historical comparison, and a local creator overlay have passed browser checks. The database spike and independent temporal review are complete; M0 still needs the production contract freeze and data-source decisions. See the [task ledger](docs/TASKS.md), [P09 review](docs/milestones/M1-first-demo-review.md), and [P10 review](docs/milestones/P10-temporal-review.md).

All players, games, relationships, and timings in the `/demo` replay fixture are fictional and labeled as such in the UI.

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

[GitHub Actions](.github/workflows/ci.yml) runs unit/type checks, a production build, PostgreSQL parity tests, and browser journeys for both backends. See the [CI runbook](docs/CI.md) for local equivalents and hosted-run status. Browser tests reject a reused API with the wrong backend; use `CI=1` to require fresh servers when ports 3000 and 8000 are free.

Replay bootstrap now returns metadata only; moves are fetched through the selected position, and historical-game requests share its cutoff. Recorded replays remain freely seekable. See the [API contract](packages/contracts/README.md).

After editing `data/fixtures/source.json`, run `npm run fixtures` and restart the API.

## Storage spike (optional, M0)

The demo does not need databases. To run Neo4j and PostgreSQL locally (Docker or Colima, plus Compose):

```sh
cp .env.example .env   # then set your own local passwords
docker compose --env-file .env -f infra/compose.yaml up -d --wait   # or: docker-compose ...
npm run test:stores    # correctness against both databases (wipes chess_test and local Neo4j data)
node services/ingestion/spike.mjs --games 20000 --reset   # synthetic import + latency benchmark
```

To serve history from PostgreSQL instead of the in-memory fixture:

```sh
npm run db:load                          # loads the fixture into the app database
HISTORY_BACKEND=postgres npm run dev
npm run test:e2e:postgres                # same browser journeys against the database
```

If the fixture database was loaded before P18, run `npm run db:provenance` once to add source/evidence metadata without resetting game data. Context cards now use this persisted evidence, and saved creator cards retain the original source snapshot. See the [P18 handoff](docs/milestones/P18-durable-evidence.md).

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
| `infra/` | Neo4j/PostgreSQL Compose config; PostgreSQL powers the optional database-backed demo |
| `docs/` | Decisions, licenses, source review, task ledger, milestone reports |

## Planning documents

- [Build plan](BUILD_PLAN.md): product scope, architecture, contracts, milestones, acceptance gates.
- [Decisions](docs/DECISIONS.md) and [license register](docs/LICENSES.md).
- [Agent task template](docs/AGENT_TASK_TEMPLATE.md) for bounded multi-agent assignments.

For an initial historical import into an empty staging database, use `npm run db:bulk -- --database NAME --input records.ndjson --metadata metadata.json`. The [ingestion runbook](services/ingestion/README.md) explains the format, atomic rollback, and incremental rollups.

## Real championship preview

Run `npm run championship:capture` and start the app with `npm run dev`, then open `/championship`. This separate page replays captured Gukesh–Sindarov broadcast games with attribution and date-verification notices. It is not an automatically updating live feed; historical intelligence is not connected yet. See [capture details](data/championship/README.md).

For the real-event pilot, `npm run championship:history` loads the reviewed 2024 match, and `npm run championship:watch` consumes live PGN revisions. Run these serially. The championship page shows feed status and retrospective exact-position cards; see the capture runbook for limits and source attribution.

### Chess connection atlas

Open `http://127.0.0.1:3000/explore` with the local dev server running. The atlas shows position transpositions from the reviewed historical corpus and a sourced player-opponent network. Drag to orbit, use +/− to zoom, and select a purple junction to compare actual move orders. Coverage is limited to imported records and the first ten moves, not all possible openings. See `docs/tasks/P21-connection-atlas.md`.
