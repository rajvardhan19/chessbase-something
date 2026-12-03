# P10 Independent temporal story review

Milestone: M1 review, following P09 and P15. Assigned role: verification agent, with root integrator owning production fixes. Dependencies: fixture contract v1 and decisions D003, D007, D013.

Outcome: viewers receive only accurate, visible-time-eligible story cards, including when games revisit a position.

Ownership: reviewer may add `services/api/tests/test_temporal_review.py` and `docs/milestones/P10-temporal-review.md`. Review production code read-only and send findings to integrator. No database resets or unrelated edits.

Acceptance: exercise prefix invariance, repeated positions, stable same-ID cards, cutoff and relationship knowledge boundaries. Demonstrate any defect with a regression, then verify the integrator's fix on both history implementations where available. Document checks actually run and unresolved limits.

Verification: Python unittest suite, opt-in PostgreSQL parity suite on its dedicated test database, and relevant browser journeys. Handoff includes findings, reproduction, regression results, and outstanding gate status.
