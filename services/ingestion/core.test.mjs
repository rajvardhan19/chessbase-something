import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { buildFixture, buildProjection, normalizedFen, positionIdentity, queryMoves, upsertGames, validatePositions } from './core.mjs';

const source = JSON.parse(readFileSync(new URL('../../data/fixtures/source.json', import.meta.url), 'utf8'));
const fixture = buildFixture(source);
const current = fixture.games.find(g => g.id === 'demo-current');
const historical = fixture.games.find(g => g.id === 'demo-mercer');

test('different move orders merge at the same position', () => {
  assert.notEqual(current.positions[5].key, historical.positions[5].key);
  assert.equal(current.positions[8].key, historical.positions[8].key);
  assert.equal(normalizedFen(current.positions[8].fen), normalizedFen(historical.positions[8].fen));
});
test('position identity ignores counters but preserves side and castling', () => {
  const start = new Chess().fen();
  assert.equal(positionIdentity(start).key, positionIdentity(start.replace('0 1', '7 20')).key);
  assert.notEqual(positionIdentity(start).key, positionIdentity(start.replace(' w ', ' b ')).key);
  assert.notEqual(positionIdentity(start).key, positionIdentity(start.replace('KQkq', '-')).key);
});
test('only legal en passant affects position identity, including pinned pawns', () => {
  const legal = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';
  assert.notEqual(positionIdentity(legal).key, positionIdentity(legal.replace('d6', '-')).key);
  const pinned = 'k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';
  assert.equal(positionIdentity(pinned).key, positionIdentity(pinned.replace('d6', '-')).key);
});
test('hash collisions fail explicitly instead of silently merging nodes', () => {
  assert.throws(() => buildProjection([current], () => 'collision'), /hash collision/);
});
test('each legal ply including initial position has an occurrence', () => {
  const graph = buildProjection(fixture.games);
  assert.equal(graph.occurrences.length, fixture.games.reduce((n, g) => n + g.positions.length, 0));
  assert.equal(graph.moves.reduce((n, m) => n + m.n, 0), fixture.games.reduce((n, g) => n + g.positions.length - 1, 0));
});
test('repeated positions remain separate occurrences but moves count games once', () => {
  const game = { ...current, positions: validatePositions({moves: 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'}) };
  const graph = buildProjection([game]);
  assert.equal(graph.occurrences.filter(o => o.key === game.positions[0].key).length, 3);
  assert.equal(graph.moves.find(m => m.from === game.positions[0].key).n, 1);
});
test('reimport is a no-op and a corrected source replaces old derived moves', () => {
  const first = upsertGames([], fixture.games);
  assert.deepEqual(upsertGames(first, fixture.games), first);
  const corrected = { ...current, positions: validatePositions({ moves: 'e4 e5' }) };
  const changed = upsertGames(first, [corrected]);
  assert.equal(changed.length, first.length);
  assert.equal(buildProjection(changed).occurrences.length, buildProjection(first).occurrences.length - current.positions.length + 3);
  assert.deepEqual(upsertGames(changed, [corrected]), changed);
});
test('exact-day cutoff excludes current and future games, including same-day boundary', () => {
  const key = current.positions[0].key;
  assert.equal(queryMoves(fixture.games, key, '2026-01-15', current.id).reduce((n, m) => n + m.n, 0), 3);
  assert.equal(queryMoves(fixture.games, key, '2025-11-10', current.id).reduce((n, m) => n + m.n, 0), 1);
  assert.throws(() => queryMoves(fixture.games, key, undefined), /ISO asOf/);
});
test('illegal moves and unresolved identities are rejected', () => {
  assert.throws(() => validatePositions({moves:'e5'}));
  assert.throws(() => buildFixture({...source, players: []}), /Unresolved/);
});
