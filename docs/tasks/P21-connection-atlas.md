# P21 — Chess connection atlas

Local prototype: `/explore`; API: `/api/explore`.

The user pivoted from match commentary to a spatial, interactive exploration of opening transpositions and player connections. The atlas has a perspective-projected 3D graph with drag orbit, zoom buttons/Alt-scroll, node selection and keyboard selection, first-move filters, depth control, junction highlighting, per-game route highlighting, an actual position board, and source links. Spatial proximity is a layout choice, not a chess similarity score.

Opening data comes from the reviewed 14-game 2024 World Championship corpus. The server legally replays each game’s first 20 plies with chess.js and rejects mismatched board records. Nodes merge by normalized piece placement, side to move, castling rights and legal en passant availability, ignoring move counters. A junction requires distinct move-order prefixes, not merely multiple games sharing an identical line. Current corpus yields 250 positions and two such junctions. It does not enumerate all legal possibilities, invent opening names, or claim broad historical coverage.

Player mode connects FIDE IDs from reviewed history and the captured championship records. Links mean played against, with individual source records. The local network is deliberately small (Gukesh, Ding, Sindarov). Captured source-date discrepancies remain visible in encounter details. No coaching, friendship or prep-team relationship is inferred.

Validation: 17 web unit tests passed, including genuine transpositions versus different knight placements, invalid-game exclusion, and position identity rights. Two atlas browser tests passed: orbit, node selection, route highlighting, player switching, first-move/depth filtering, mobile overflow. TypeScript passed. Visual inspection performed in the in-app browser.

Next: broaden the reviewed corpus; add authoritative opening taxonomy with provenance; support named-opening search and book-to-book transposition examples; improve large-graph layout and retrieval. No hosted deployment has been made.

Production build passed without warnings. Runtime snapshot paths are intentionally excluded from automatic bundle tracing; deployment must supply the reviewed corpus and snapshot files explicitly. Preview restarted after build for local exploration.
