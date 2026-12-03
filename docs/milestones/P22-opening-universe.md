# P22 — Standalone opening universe

The home route and `/explore` now open the position universe. The earlier synthetic replay desk is preserved at `/demo`; championship viewing is no longer the home experience.

## Delivered

- Perspective-projected 3D graph with orbit, zoom, first-move/depth filters, keyboard-selectable nodes, highlighted routes, and label collision suppression.
- 19 exact named opening lines selected from the Lichess CC0 opening catalog, plus six explicitly illustrative legal transposition routes. Committed input data makes `/api/explore` independent of local history imports and external accounts.
- 103 positions and five convergences. Identity includes pieces, turn, castling rights and legal en passant; clocks are ignored. Every source line is legally replayed before graph construction.
- Gold landmarks at the Opera Game before 10.Nxb5 and Evergreen Game before 19.Rad1. Each has a source link, independent summary, and explicit reveal control for original-game replay. Historical fame does not imply engine-optimal play.
- Play from any node, as either side, against a Web Worker local bot. Legal destinations, promotions, undo turn, reset, resign and terminal states are supported. Practice history starts at the selected position.
- Responsive map and practice dialog. The player network is deferred.

## Limits and next steps

This is a curated starter graph, not all possible openings or transpositions. The local bot uses bounded search (one ply or up to three plies); it is not Stockfish and has no claimed Elo. Sessions and explored continuations are not persisted. Practice moves do not expand the shared graph. A stronger engine, larger reviewed collection, richer spatial navigation and saved explorations are subsequent work.

## Verification

20 web unit tests passed, including every graph edge and every route's resulting identity, landmark alignment, historical mating endings and bot legality/mate/terminal/budget behavior. Browser checks cover history reveal, opening search, orbit, multiple routes, actual worker reply, undo, return to map, and mobile width. TypeScript and the production build passed. All 17 combined opening-universe and legacy replay browser tests passed.

## Full-screen exploration update

The graph now fills the viewport with floating search, filters and camera controls. No inspector is open on arrival. Selecting a node opens a dismissible compact board preview; story and route evidence expand on request. Discover exposes historic destinations and transpositions without a fixed sidebar.

Play from here opens `/play?fen=…&title=…` in a separate tab using a normal link with opener isolation. The dedicated practice page validates the FEN before rendering. The original universe tab retains camera, filters and selected node. Returning through the practice-page button opens an explorer view selecting the original position via its URL fragment; it does not manipulate the other tab. External chess-platform handoffs are not implemented.

Four updated browser journeys passed: full-viewport canvas and discovery, exact-FEN new-tab practice with a real bot reply and undo, preservation of the original map and selection, mobile sizing, and invalid-link handling.

## Spatial navigation and repertoire filters

The Interstellar reference describes the desired sense of vastness and discovery, not literal books or shelves. The final implementation uses a dark, open spatial field with perspective particles, actual FEN board thumbnails revealed on hover/selection or closer zoom, scroll-to-zoom, Shift-drag panning, and an animated approach toward a selected position. Reduced-motion users receive an immediate camera transition. Reset restores the original camera. No library scenery or book-shaped nodes are included.

All openings / White openings / Black defenses filters use explicit editorial metadata in the catalog (8 White lines, 11 Black defense lines). A category describes the named repertoire family, not ownership of a position or whose turn it is. The full legal route includes both players' moves. Historical records and illustrative transposition bridges remain in All openings. Search respects the category and the first-move filter intersects it. Choosing Black flips the preview and passes Black as the default practice side; the FEN turn is unchanged, so the bot plays first when appropriate.

Validation: 21 web tests and six browser journeys passed, including Black-side orientation, exact FEN transfer, bot-first play, category switching, camera approach and reset. TypeScript passed. The renderer remains a perspective-projected SVG scene; this is a foundation for the desired spatial experience, not an infinite or exhaustive chess universe.
