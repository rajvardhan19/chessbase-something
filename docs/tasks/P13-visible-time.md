# P13 Server visible time boundary

Owner: root integrator. Status: DONE (fixture integration). Dependencies: P10, P15, P18. Preserve existing uncommitted work.

Outcome: replay clients receive only the requested visible prefix and eligible historical games, rather than downloading future current-game moves/results or an entire fixture corpus.

Contract revision: `/fixture` becomes a metadata-only replay manifest (version 2); `/replay` returns a scoped game prefix; `/context` and `/games/{id}` require the same replay game ID, ply, cutoff, and perspective. Only the registered replay game can define a scope. Cutoffs cannot exceed the replay event's baseline, even in retrospective mode; later relationship reporting remains explicitly allowed in retrospective mode. The internal history engine can retain wider research queries, but public replay endpoints cannot use them to bypass the baseline.

Server policy: default replay allows deliberate seeking anywhere in the recorded game. An optional server-owned maximum ply restricts manifest, frame, context, and current-game endpoint responses. This is an integration seam for live release policy, not a live feed implementation or authentication system. All replay API responses use no-store caching.

Ownership: API boundary/serializer, shared contracts, viewer replay loading, API/browser tests, documentation. No database schema, source rights, or deployment changes.

Acceptance: no raw fixture corpus; no future current-game positions/results; no unscoped game retrieval; future or unpublished historical games excluded; replay-ID/cutoff/ply bypass attempts rejected; same rules with fixture and PostgreSQL; stale frame/context responses cannot put a later board or overlay onto an earlier cursor; replay controls and comparison still work.

Verification: unit/API boundary tests, PostgreSQL parity, full browser journeys on both backends, request-payload inspection tests, TypeScript and production build. Document deliberate replay seeking and live-policy limitations.

Completed and verified: [P13 milestone](../milestones/P13-visible-time.md).
