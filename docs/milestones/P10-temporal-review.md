# P10 Temporal story review

Independent review of the P09 story rules and P15 history abstraction, starting from commit `49ddc22`. Scope: visible-prefix invariance, stable story facts, game/evidence cutoffs, relationship timing, repeated-position semantics, and backend parity. Production code was not edited by the reviewer. **Status: resolved after the integrator's correction and independent recheck.**

## Finding and required correction

**P2 — Repeated historical positions can invent a transposition or departure.** Both history implementations originally evaluated each occurrence independently. A mismatching occurrence could produce a story even when another occurrence in the same historical game followed the exact current line.

Reproduction uses two authored games with identical legal moves:

```text
1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. e4 e5
```

- At visible ply 4, the historical starting-position occurrence caused a card claiming a different move order, although the historical game also reached the board after precisely the same four moves.
- At visible ply 5, the historical occurrence before `5.e4` caused a departure card contrasting historical `5.e4` with current `3.Nf3`, although the historical game also played `3.Nf3` from its matching occurrence.

The regression tests initially failed with those exact cards. The integrator corrected the game-level eligibility rule in both history implementations: a transposition requires no matching predecessor at any occurrence; a departure requires no matching continuation at any occurrence. Existing tie-breaking among eligible occurrences remains unchanged. This conservative rule avoids asserting that a historical game never followed a line it did follow.

The reviewer independently inspected both the Python occurrence checks and the SQL `NOT EXISTS` clauses. They apply the same game-level test, retain the shared eligibility window, and do not weaken relationship or cutoff filtering. No further blocking defect was found in the reviewed correction.

The new tests also require a genuine departure (`5.d4` after the same knight cycle) and the fixture's Mercer transposition to remain visible. Suppressing all repetition stories or all transpositions would not pass.

## Verification added

`services/api/tests/test_temporal_review.py` contains nine default tests and one opt-in database test:

- Compare complete responses with the replay game truncated at every visible ply; mutate its hidden result to `*`. Both perspectives and all five fixture games are covered.
- Compare every displayed card with its complete payload at the original trigger, verifying facts do not change with subsequent moves.
- Remove future games and later-published relationship evidence; historical responses must remain identical.
- Add a historical record whose source is published exactly on the exclusive cutoff; cards and aggregates must remain unchanged.
- Check relationship knowledge/validity boundaries remove the connection label without removing the historical position match.
- Reproduce false transposition and false departure from legal repeated positions.
- Preserve genuine departure and transposition moments.
- Compare 150 full context responses between the fixture and PostgreSQL backends: 25 plies, three cutoffs, and two perspectives.

The PostgreSQL check uses the existing served fixture database, first verifies its game IDs match the fixture, and sets `default_transaction_read_only = on` on every connection. It does not load, delete, or update any database records.

## Results

Before the production correction: seven default tests passed; the two repetition regressions failed. The optional read-only PostgreSQL test passed, confirming both backends agreed on the existing non-repeating fixture but not proving their semantics were correct for repeated positions.

After the correction: all nine default review tests pass. The reviewer reran the optional read-only PostgreSQL check and all 150 response comparisons pass. Separately, the integrator added and ran isolated PostgreSQL repetition regressions in `test_postgres_parity.py`: every ply of the identical repeated line produces no false story in either perspective, and an actual `5.d4` departure remains visible. The integrator reports all six opt-in PostgreSQL tests passing; the reviewer inspected those new tests without rerunning their database setup/reset steps.

Commands:

```sh
.venv/bin/python -m unittest services.api.tests.test_temporal_review -v
P10_READONLY_POSTGRES=1 .venv/bin/python -m unittest services.api.tests.test_temporal_review.ReadOnlyPostgresTemporalReview -v
```

No source ingestion or real-player claims were added. These checks cover the context response; the prerecorded `/fixture` and game routes still expose full replay data under D004, and P13 remains responsible for a server-side visible-time boundary. The read-only review verifies the existing tiny corpus, not production-scale performance or concurrent ingestion consistency; those remain outside P10.
