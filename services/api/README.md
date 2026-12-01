# Fixture API

Run from the repository root after generating fixtures and installing `requirements.txt` into `.venv`:

```sh
.venv/bin/python -m uvicorn services.api.app:app --host 127.0.0.1 --port 8000
```

The API is read-only and loads `data/fixtures/demo.json` once per process. Restart after regenerating it. `/docs` describes query validation. Missing fixture data returns 503 on data routes; `/health` reports whether it exists.

The context engine verifies normalized board fields alongside the position key, counts each historical game once per continuation, applies exclusive game/source cutoffs, and checks relationship validity and publication dates. Top-level `matches` are anchored at the visible current position, so their `firstDivergencePly` is null: future continuation differences are not exposed, and different earlier move orders are labeled transpositions instead.

Context cards are story moments (see D007 in `docs/DECISIONS.md`): transposition joins, departures from a participant's or connected player's line, and the first novelty. Only plies up to the visible ply are read. Departure cards set `firstDivergencePly` to the visible ply that left the line. `MIN_STORY_PLY` and `CARD_BUDGET` in `context.py` are the tunable thresholds.

All source records are authored fiction. `/fixture` and `/games/{id}` intentionally expose prerecorded fixture data. The UI can prevent accidental spoilers but this is not a secure live feed and offers no anti-cheating boundary. Authentication, production persistence, ingestion, pagination, engine analysis, and live revisions are not implemented here.

Run behavior checks:

```sh
.venv/bin/python -m unittest discover -s services/api/tests -v
```

The isolated tests use symbolic board identities to exercise temporal and aggregation behavior; legal move generation is verified by the separate ingestion tests.
