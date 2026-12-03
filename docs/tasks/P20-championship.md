# P20 Real championship integration

User selected the current World Chess Championship on 2026-12-02. Target verified through Lichess: FIDE World Chess Championship 2026, Gukesh Dommaraju vs Javokhir Sindarov, tournament qfkdt8mn.

Status: recorded-snapshot preview implemented; live service and real historical intelligence remain IN PROGRESS.

Delivered: serial public metadata/PGN intake with optional study:read credential; legality/player validation; raw preservation and hashes; per-game attribution and change notices; atomic snapshot publication; separate championship page with server-filtered prefixes, result masking, source dates and discrepancy notices. Existing synthetic context/creator demonstration remains separate.

Initial capture: seven available games, all with PGN-date versus broadcast-schedule discrepancies. Preserve both values; do not silently correct dates, claim original publication times, or include them in historical statistics. No preparation-team relationship has been inferred.

Next: verify dates independently, import a reviewed pre-event historical corpus, consume live streams with persistent revisions and reconnection, integrate real-source evidence and creator cards, then deploy with operational checks. Current snapshot route is for local preview, not a production data service.

Verification: 3 broadcast adapter tests, 11 web unit tests, 57 API checks (18 optional skipped), TypeScript, production build, and all 15 local browser journeys passed. The championship browser test used the actual seven-game capture. In CI it skips when no local capture exists; adapter/serializer tests remain offline and deterministic.

## Live/history pilot delivered

Implemented a single-writer PGN stream consumer with bounded connection rotation, reconnect backoff, Retry-After handling, authentication failure state, and graceful shutdown. Valid full-game revisions are journaled before atomic snapshot publication. Duplicate updates are ignored; takebacks and corrections replace the full line. Incomplete/invalid frames retain the last good record. Snapshot capture/history import share the writer lock.

The 2024 Gukesh–Ding official broadcast corpus is imported separately: all 14 games passed legal-move, FIDE identity, completed-result, and schedule/date checks. Raw PGNs, source metadata, license attribution, and a review report are retained. Publication dates remain unknown, so the real-event cards explicitly use retrospective comparisons. Current championship date discrepancies remain unresolved and are not silently corrected.

Real-event UI now polls our local server, shows expiring feed status, offers “Follow latest received,” displays correction revisions, and presents exact historical-position cards with mini-board continuations. No prep-team, novelty, or comprehensive rarity claims are added. Creator persistence for real cards and the broader PostgreSQL corpus are still future work.

Validation: eight broadcast/stream tests, twelve web unit tests, TypeScript, sixteen full browser journeys plus the new correction/reconnect journey passed. Real anonymous streaming was smoke-tested for 15 seconds. Historical corpus browser checks use local attributed captures and skip in CI when those files are absent; deterministic unit tests require no network.

Final verification: production build passed after the live/history changes. Local preview and feed consumer were restarted. The provider currently selects Game 7 as its default; the worker retained its existing validated revision on duplicate receipt. The consumer is running locally, not installed as a supervised service.

### Championship viewing redesign — 2026-12-02

Replaced the source-record-first layout with a dedicated responsive viewing page: player strips around the board, replay play/pause and selectable speed, spoiler-preserving move navigation, and a Seen before panel with actual historical continuations. Opening matches are explicitly described as shared opening positions rather than rare discoveries. Historical exploration pauses autoplay and keeps its cursor separate. Source/date/coverage details are expandable; attribution remains visible in the footer. No clocks, evaluations, match scores, or editorial claims were fabricated.

Validation: TypeScript check passed; 12 web unit checks passed; all 4 championship browser checks passed, including new play/pause and 390px mobile overflow coverage. Visually inspected the local preview. Still needs reviewed key-moment commentary, richer historical coverage, and a verified match scoreboard before this is a complete championship destination.

### Story-led match room — 2026-12-02

The local championship page now opens at a source-guarded featured chapter in Game 7, rather than at the starting position. A compact ink/amber broadcast layout replaces the large introductory hero. Four record-based chapters cover the 4…Nc6 departure from 2024 Game 5, both kings castling queenside, the queen exchange, and en passant. Interactive chapter navigation, optional square highlights, before-move navigation, and an immediately visible historical mini-board connect prose to the actual positions.

Editorial content is factual move explanation, not GM-reviewed evaluation. Every chapter checks the supporting SAN prefix and disappears on a conflicting source revision. The historical opening chapter additionally requires the reviewed prior game, identical opening positions/moves, and its verified g8f6 continuation. Other games fall back to ordinary replay. Results remain hidden until the final position; chapter navigation intentionally previews the featured replay’s thematic milestones.

Validation: 13 web unit tests, TypeScript check, and 5 championship browser checks passed. Desktop visual inspection completed; mobile overflow and playback covered by the browser suite. Added a regression for selecting chapters, highlighted squares, before-move navigation, and opening the historical comparison. No engine evaluations, player clocks, or match scores were invented.

### Opening accuracy correction

Replaced the ambiguous “Same opening” headline with “The lines diverge at Black’s fourth move.” Independently replayed both stored records with chess.js: their FENs match through 4.Nf3 and differ after 4…Nc6 versus 4…Nf6. The reference card now explicitly says DIFFERENT CONTINUATION and identifies the exact last shared position. Lichess’s public opening table (https://raw.githubusercontent.com/lichess-org/chess-openings/master/c.tsv, C01) classifies the shared prefix as French Defense: Exchange Variation; that family label is not evidence of equivalent resulting positions.

Added a legal-move regression confirming the historical game is an exact match at ply 7 but not ply 8, while retaining the separately identified divergence reference. TypeScript, all 14 web unit tests, and the targeted featured-chapter browser test passed; corrected copy verified on screen.
