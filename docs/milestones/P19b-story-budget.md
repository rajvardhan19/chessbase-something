# P19b Bounded story materialization

P19 slice: move exact story selection into PostgreSQL before fetching historical games. Status: DONE, 2026-12-02.

The context route supplies current participants and players connected by eligible relationships. PostgreSQL combines transposition and departure candidates in one query, selects each game's latest moment (departure wins same-ply ties; earliest occurrence wins within the trigger), then uses the existing feed order: latest ply, connection/player/history priority, and full card-ID lexical tie-break. The current-game prefix of that ID is constant and omitted from SQL ordering.

Only the top three historical moments are returned to the engine. Novelty is generated separately and can displace one of those cards under the existing three-card budget. Earlier limiting would be incorrect: it could suppress a newer moment or a higher-priority connection. Repeated-position suppression remains game-wide.

The PostgreSQL context path now materializes at most three story games in addition to at most 50 top-level match games (53 unique games maximum). The in-memory source remains an unbounded reference for parity verification. Both response sample counts and eligible counts remain exact; the cap is not applied to those aggregates.

This bounds returned candidate rows and game materialization, not PostgreSQL's internal candidate scan or sort work. Full histories of selected games are still loaded. Large-corpus query costs, statement budgets, and scalable provenance validation remain P19 work; representative measurement depends on P17/P12.

Verification: 53 non-database API tests passed. The PostgreSQL parity/evidence/story-budget suite passed all 16 tests, including 100 full-response comparisons on the 95-game corpus and the existing cutoff/repetition matrix. All 13 PostgreSQL browser journeys passed. Workflow YAML parsing and diff whitespace checks passed. CI includes the expanded suite; hosted execution remains pending a remote. No real source was adopted, no app corpus was reset, and no schema or dependency changed.
