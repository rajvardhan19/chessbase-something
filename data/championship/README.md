# Championship captures

Target selected by the user on 2026-12-02: the ongoing World Chess Championship. Verified through the Lichess official broadcast listing as FIDE World Chess Championship 2026, Gukesh Dommaraju vs Javokhir Sindarov. Tournament ID: `qfkdt8mn`.

Run `npm run championship:capture` from the repository root. It fetches tournament metadata and available completed/default rounds sequentially, validates moves with chess.js, preserves raw PGNs and their SHA-256 hashes, writes attribution, and atomically updates `latest.json`. Capture outputs are gitignored. No app database is changed. The website reads this snapshot at `/championship`, using `/api/championship` for filtered prefixes.

This is a recorded preview, not live streaming. Scheduled future rounds are not treated as ongoing games. The initial capture contains seven games. Every game's PGN date disagreed with its broadcast schedule; both are retained and shown. None of these captures is admitted to historical statistics. Observation time is not original publication time. Preparation-team relationships have not been imported or inferred.

Source: https://lichess.org/broadcast/-/qfkdt8mn
Official event: https://worldchampionship.fide.com/
Broadcast-game license declaration: https://database.lichess.org/#broadcasts
License: CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/

Attribution and changes are recorded per game and in each capture directory. Raw PGNs retain headers; display data normalizes moves and omits commentary/clocks. Photos and article text are not imported. Adapted game data remains subject to the broadcast source's license. No license is assigned to the application's source code by this data integration.

The public metadata and round-PGN requests returned HTTP 200 without credentials on this check. Official endpoint specs nevertheless list OAuth `study:read`; optional `LICHESS_API_TOKEN` supports that permission if required. Set it through the server environment, never browser code. `LICHESS_USER_AGENT` can identify the deployed app/contact. Stop after 429 and wait at least a minute before retrying; the capture command deliberately does not retry in a tight loop.

Next work: independently resolve schedule/PGN discrepancies, import a reviewed pre-event corpus, implement a persistent broadcast stream consumer with correction/reconnect handling, and connect the real event to the context/creator workflow. This preview is not yet a production event service.

## Streaming and historical pilot (P20 follow-up)

- `npm run championship:watch` consumes the selected current/default round as a PGN stream. `-- --round ROUND_ID` pins a verified round; `-- --seconds 15` makes a bounded smoke run. Capture, history import, and watching share a single-writer lock. Do not run them concurrently. If a process crashes, verify the recorded PID is no longer running before removing `writer.lock`.
- Accepted revisions are written under `revisions/` before the atomic latest snapshot update. Corrections and takebacks replace the complete move sequence; duplicates do not advance the revision. Invalid frames leave the last validated game unchanged. Raw source dates remain unchanged.
- Reconnection uses increasing backoff, at least 60 seconds after a 429 and respects longer Retry-After values. 401/403 stops with an authentication-required status. Connections rotate after two minutes so round selection can refresh. Metadata is requested before opening each stream; one network request is active at a time in the worker.
- `feed.json` records connected/reconnecting/disconnected/authentication status. Consumer heartbeat expires after 45 seconds in the served view. The page polls the local endpoint every five seconds, never the provider. “Follow latest received” follows validated updates; transport connection does not establish zero latency or that an unfinished game is currently being played.
- `npm run championship:history` imports the official 2024 Gukesh–Ding match (`n3yHJI5Y`) into a separate attributed history file. All 14 games passed move legality, expected FIDE identities, completed results, and PGN date versus broadcast schedule checks. Raw records and a review report are retained in `history-2024/`. This is a narrow retrospective corpus, not a comprehensive professional-game database. Original publication dates remain null.
- Real-event context now shows exact normalized board matches from reviewed earlier games, limited to three cards, with a mini-board for continuations. Cutoff uses the current championship's scheduled start. No preparation relationships, statistical rarity, novelty, or as-known-then claims are made. Broad historical coverage and integration into the persisted creator workflow remain future work.

A 15-second authenticated-free streaming smoke check succeeded and was stopped intentionally; the consumer is not a managed background service yet. Production deployment needs supervision, graceful restart/lock recovery, disk quotas, durable storage/backups, and source correction review. The file-backed pilot does not replace the PostgreSQL historical pipeline.
