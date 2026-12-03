# Continuous integration

The workflow in `.github/workflows/ci.yml` runs on pushes, pull requests, or manual dispatch after this repository is hosted on GitHub. No Git remote is configured in the current checkout, and no hosted run has been performed or claimed.

## Checks

| Job | Checks |
| --- | --- |
| Unit tests and production build | Node 24, Python 3.12, locked npm/Python installs, generated fixture drift, ingestion/API/web unit tests, TypeScript, Next.js production build |
| Browser journeys with fixture history | Installed Chromium, fresh API/web servers, all replay/creator journeys |
| Browser journeys with PostgreSQL history | Disposable PostgreSQL 17, history parity and repeated-position regressions, evidence API and provenance importer checks, fixture load, the same browser journeys |

The workflow uses read-only repository permissions, does not persist checkout credentials, cancels superseded runs, and retains browser reports/traces on failure for seven days. It does not deploy or contact data-source owners. The service password is a disposable CI-only value, not a production credential.

The database suites use `chess_api_test`, `chess_repetition_test`, `chess_evidence_api_test`, and `chess_provenance_test`. Browser data goes in `chess_ci` on the job's ephemeral PostgreSQL service. Do not point these jobs at an existing shared database. The Neo4j benchmark/reset suite is deliberately excluded.

## Run the same checks locally

```sh
npm run setup
npm test
npm run build
CI=1 E2E_BROWSER_CHANNEL=chrome npm run test:e2e
STORE_TESTS=1 .venv/bin/python -m unittest services.api.tests.test_postgres_parity services.api.tests.test_evidence -vf
npm run test:provenance
CI=1 HISTORY_BACKEND=postgres E2E_BROWSER_CHANNEL=chrome npm run test:e2e
```

The database checks and PostgreSQL browser command require the local PostgreSQL service. The browser PostgreSQL path requires an already-loaded fixture database with provenance; upgrade an older fixture database with `npm run db:provenance`. `npm run db:load` replaces the configured database's game data; use a dedicated disposable database when starting from scratch. The checks only reset their named test databases.

Omit `E2E_BROWSER_CHANNEL=chrome` to use Playwright's Chromium; install it first with `npx playwright install chromium`. CI installs Chromium and Linux dependencies with `npx playwright install --with-deps chromium`. Ports 3000 and 8000 must be free for `CI=1`; normal local runs may reuse servers but will reject the wrong backend.

## Verification on 2026-12-01

- Workflow YAML parses and declares both history backends. GitHub expression/action execution has not run on a hosted runner.
- Generated fixture files have no drift.
- `npm test`: 19 ingestion checks, 47 API checks, 10 web unit checks pass; optional database suites skip in this default command. TypeScript passes.
- PostgreSQL parity, repetition, and evidence API checks: 12/12 pass against isolated test databases. Provenance importer: 8/8 pass.
- Browser journeys: ten pass on PostgreSQL. The nine existing fixture journeys and new snapshot journey also pass, using installed Chrome with fresh servers.
- `npm run build`: passes; viewer, overlay, and icon routes compile and prerender.

The hosted environment uses Linux/Chromium/Node 24; local verification used macOS/Chrome/Node 25. A hosted run is still needed to verify that environment. Existing Starlette/httpx deprecation and Node type-stripping package warnings do not fail the tests and are not suppressed.

## Upstream references

Workflow setup follows [Playwright CI guidance](https://playwright.dev/docs/ci), [setup-node](https://github.com/actions/setup-node), [setup-uv](https://github.com/astral-sh/setup-uv), and the official [checkout](https://github.com/actions/checkout) and [artifact upload](https://github.com/actions/upload-artifact) actions. Dependency versions remain locked by the repository's lockfiles.

P16 adds `npm run test:bulk` to the PostgreSQL job. It covers the bulk CLI, atomic rollback, sparse-rollup maintenance, concurrent stale-delta rejection, and a 1,000-record streaming smoke load in isolated databases.

P19b adds `services.api.tests.test_story_budget` to the PostgreSQL parity step, using only `chess_story_budget_test`. It compares the bounded SQL selection against the unbounded in-memory reference with 95 fictional games.
