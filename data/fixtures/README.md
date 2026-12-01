# Authored demonstration corpus

Every player, event, relationship, date, timing, and result in this directory is fictional. The lines are legal chess move sequences authored to exercise transpositions, novelty, player history, and exclusion of future knowledge. Short lines with assigned results are test records, not complete historical games.

`source.json` is the editable source. Run `npm run fixtures` to validate moves using chess.js and regenerate `demo.json` plus `graph.json`. Generated positions include all plies. No TWIC, FIDE, or real broadcast data has been imported.

The position key is SHA-256 of legal normalized FEN. Full normalized FEN is verified alongside keys; deliberate collisions are rejected. The fixture graph uses daily move aggregates, separate ordered occurrences, and game-level move counts. It is a measurement artifact, not a frozen production Neo4j schema.

Relationship evidence is an authored scenario with invented publication dates, deliberately labeled as such. The later relationship tests retrospective knowledge. It must never appear as evidence about a real person.
