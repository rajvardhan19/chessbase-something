# P14 Continuous integration

Milestone: repository integration tooling. Owner: root integrator. Dependencies: P09 browser suite and P15 PostgreSQL parity tests.

Outcome: pushes and pull requests can run locked installation, fixture drift checks, unit tests, type checks, production build, and browser journeys for both history backends.

Ownership: `.github/workflows/ci.yml`, Playwright configuration and backend-identity smoke check, task ledger, README, and CI runbook. No application feature or source-permission changes.

Acceptance: read-only workflow permissions; fresh CI servers; ephemeral PostgreSQL data; fixture and database browser jobs; retained failure traces. Existing developer servers must not silently substitute a different history backend. No deployment or remote push.

Verification: run underlying checks locally, validate workflow syntax where tooling is available, and report hosted execution separately. No Git remote is currently configured, so a hosted green run cannot yet be claimed.
