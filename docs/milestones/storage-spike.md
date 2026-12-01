# P11 — M0 storage spike: PostgreSQL vs Neo4j for position history

Run 2026-11-30 by Claude Code (integrator). Raw results: [storage-spike-20000.json](storage-spike-20000.json) (both stores) and [storage-spike-100000.json](storage-spike-100000.json) (PostgreSQL only; see why below).

**Outcome:** move statistics and position history go in PostgreSQL (D009, accepted by the owner). All lookups are far inside the 100 ms warm target at 100k games on a small VM. Keep every occurrence (D011). Use daily aggregates with both played and first-known dates, and add monthly rollups only for popular moves (D010).

## What was measured

**Corpus.** Deterministic synthetic games from `services/ingestion/corpus.mjs`, **not chess statistics**. Each game is a legal chess.js line. Move "popularity" is a per-position hash ranking with Zipf-like weights: concentrated in the opening and spreading with depth, so early positions are shared and deep ones mostly unique. Game lengths average about 79 plies. Dates span 2019–2025, and each game becomes "known" 1–7 days after play. A real corpus will have different branching, a longer date span, and wider publication lags (P17).

**Schema (same logical model in both stores).**
- Canonical game records with a content hash.
- Positions: SHA-256 of normalized FEN, with the FEN stored and compared on write.
- Ordered occurrences at every ply, repeated positions kept.
- Next-move aggregates per `(from position, move, played day, first-known day)`, counting a game once per move.

**Queries.** Exclusive cutoff 2024-07-01, "as known then" perspective:
- *nextMoves:* counts and results of each continuation from a position.
- *recentGames:* latest 20 eligible games that reached it.
- *nextMovesRollup* (PostgreSQL only): monthly rollup by first-known month plus the cutoff month's daily rows.

**Position classes.** 20 each:
- *early:* most frequent positions at ply ≤ 6, including the start.
- *middle:* ply 16–30, seen in 2–50 games.
- *rare:* ply ≥ 40, seen once.
- *absent:* random keys.

**Cold and warm.** Cold = one pass per key after restarting both databases and dropping the VM page cache; that also checkpoints Neo4j for the disk figure. Warm = 2 warm-up passes, then 5 measured passes. Latency is measured in the Node client: driver, Colima port forward, and query. It excludes FastAPI and HTTP.

**Environment.** Apple M4 host (16 GiB). Colima VM: 2 CPUs, 4 GiB, Ubuntu 24.04. PostgreSQL 17.12 with `shared_buffers` 512 MB. Neo4j 5.26.28 Community with 1 GB heap and 1 GB page cache. Node 25.2.1; drivers `pg` 8.23.1 and `neo4j-driver` 6.3.2.

## Correctness (both stores, live)

`npm run test:stores` passes 11 checks on the authored fixture plus a synthetic batch:

- Same projection in both stores.
- Transposed move orders merge into one position.
- Next-move counts equal an independent reference at exact cutoffs (day before, on, and after play/publication), in both perspectives.
- Publication date gates "as known then" only.
- Re-import is a no-op.
- A correction changes counts exactly once, and restoring the original returns the projection to its starting state, positions included.
- Repeated positions keep separate occurrences but count a game once.
- A forged hash collision aborts the batch with no change.
- Rollup equals daily aggregates at month boundaries.
- The two stores agree on synthetic early, middle, and absent positions.

## Results at 20,000 games (both stores)

1.60M occurrences, 1.43M positions, 1.57M daily move rows.

| | PostgreSQL | Neo4j |
| --- | --- | --- |
| Import (store time only) | 44 s | 407 s, slowing (second half about 2× the first per game) |
| Disk | 0.98 GB | 1.14 GB store + 1.97 GB transaction logs |
| Warm p95, nextMoves early / middle / rare / absent | 6.9 / 0.3 / 0.9 / 0.3 ms | 17 / 2.1 / 2.1 / 1.7 ms |
| Warm p95, recentGames early / middle / rare / absent | 0.3 / 0.2 / 0.2 / 0.2 ms | 14 / 1.1 / 1.0 / 0.9 ms |
| Cold pass, slowest nextMoves early | 622 ms | 1,397 ms |
| Cold pass, slowest recentGames early | 13 ms | 446 ms |

**Why Neo4j writes slowed.** Daily aggregates become parallel `MOVE` relationships between the same two positions. The start position's most popular move already had 10,017 of them, and each `MERGE` into a hot edge scans them. A relationship-property index on `(uci, played, known)` made no difference: 17.9 s per 500 games with and without it, against 1.3–2.2 s for PostgreSQL. A different Neo4j model, such as a node per move with date arrays, was not tried. Since D009 moves these statistics out of Neo4j, it isn't needed.

The 100k run therefore measured PostgreSQL only; at the observed rate, Neo4j would have needed roughly 1.5 hours of import.

## Results at 100,000 games (PostgreSQL)

8.00M occurrences, 7.05M positions, 7.74M daily move rows. The most popular single move has 17,621 daily rows; this saturates near (days in span × publication-lag values).

| Table | Size |
| --- | --- |
| move_daily | 2.45 GB |
| occurrences (with position index) | 1.58 GB |
| positions | 1.42 GB |
| games | 0.06 GB |
| monthly rollup (all moves) | 1.23 GB |
| rollup correction index on move_daily | 0.72 GB |
| **Database total** | **6.75 GB** (4.8 GB without the rollup) |

| Query, p50 / p95 ms | early | middle | rare | absent |
| --- | --- | --- | --- | --- |
| nextMoves, warm | 2.8 / 10.0 | 0.5 / 0.6 | 0.5 / 0.7 | 0.5 / 0.5 |
| nextMovesRollup, warm | 1.0 / 1.5 | 0.6 / 0.6 | 0.6 / 0.9 | 0.6 / 0.6 |
| recentGames, warm | 0.5 / 0.6 | 0.5 / 0.5 | 0.5 / 0.5 | 0.5 / 0.5 |
| nextMoves, cold pass (slowest of 20) | 188 | 1.3 | 3.1 | 1.1 |
| nextMovesRollup, cold pass (slowest of 20) | 5.2 | 2.9 | 1.4 | 1.5 |
| recentGames, cold pass (slowest of 20) | 15 | 1.6 | 3.1 | 0.9 |

The rollup built in 32 s and matched daily aggregates on every sampled key.

**Import throughput degraded with size.** The first 10k games took 20 s; the last 10k took about 400 s, roughly 20× slower. Position keys are random SHA-256 values, so three B-tree indexes take random inserts: positions, occurrences-by-position, and move aggregates. Once they outgrow the 512 MB buffer and 4 GiB VM, each insert costs disk I/O. Total import was 24 minutes. Incremental live ingestion (a few games per minute) is unaffected. Bulk historical loads need a path that loads without secondary indexes and builds them afterwards (P16).

## Retention (occurrence depth)

| Share of the 100k corpus | Value |
| --- | --- |
| Occurrences beyond ply 40 | 49.5% |
| Occurrences beyond ply 80 | 12.2% |
| Positions that appear only beyond ply 40 | 56.1% |

A ply-40 cap would roughly halve storage. It would also make "first seen in our database" and exact-position lookup false or unknowable for any later position; the build plan forbids that cap silently. D011 keeps everything.

Rough extrapolation, assuming linear growth at about 48 KB per game without the rollup: 1M games ≈ 48 GB, 4M games ≈ 190 GB. Treat this as a sizing hint only: synthetic branching, no real-corpus measurement, and index overhead varies.

## Decisions taken

- **D009** (owner): PostgreSQL for move statistics and position history; Neo4j for the people/evidence graph.
- **D010** (integrator): daily aggregates keyed by played and first-known day; monthly rollups for popular moves only.
- **D011** (integrator, revisit at hosting budget): keep every occurrence at every ply.

## Limitations

- The corpus is synthetic. A real corpus spanning decades, with wide publication lags, will have far more daily rows per popular move. That is the case the rollup is for; re-measure in P17.
- 100k games on a 2-CPU / 4 GiB VM is well below a launch corpus. Latency stayed flat for non-early classes from 20k to 100k, and early-position p95 grew from 6.9 to 10 ms.
- Client-side latency only; no concurrency or load test (M9).
- The rollup is rebuilt in bulk here; incremental maintenance in `apply()` is P16.
- Neo4j's default transaction-log retention used 1.97 GB at 20k games. Set a retention policy before Neo4j holds production data.
- Neo4j at 100k and alternative Neo4j position models were not measured (moot after D009).

## Reproduce

```sh
docker-compose --env-file .env -f infra/compose.yaml up -d --wait     # with Colima: DOCKER_CONTEXT=colima
npm run test:stores                                                     # wipes local data
node services/ingestion/spike.mjs --games 20000 --reset                 # both stores
node services/ingestion/spike.mjs --games 100000 --reset --stores postgres
```
