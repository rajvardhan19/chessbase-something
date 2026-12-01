import test from 'node:test';
import assert from 'node:assert/strict';
import { positionIdentity, validatePositions } from './core.mjs';
import { syntheticGame } from './corpus.mjs';
import { canonicalGame, contribution, delta, replay } from './projection.mjs';

const games = [3, 4, 5].map(index => syntheticGame(7, index));
const fixtureShape = (moves, extra = {}) => ({ id: 'g', date: '2025-01-01', known: '2025-01-02', result: '1-0', whiteId: 'w', blackId: 'b', source: 'test', ...extra, positions: validatePositions({ moves }).map(p => ({ ...p, fen: p.fen.split(' ').slice(0, 4).join(' ') })) });

test('synthetic games are deterministic per (seed, index) and dated after play', () => {
  assert.deepEqual(syntheticGame(7, 4), games[1]);
  assert.notDeepEqual(syntheticGame(8, 4).positions.map(p => p.key), games[1].positions.map(p => p.key));
  for (const game of games) assert.ok(game.known > game.date);
});

test('synthetic position keys equal the ingestion core identity', () => {
  for (const game of games) for (const position of game.positions) assert.equal(position.key, positionIdentity(position.fen).key);
});

test('replaying a stored record reproduces every position (correction path)', () => {
  for (const game of games) assert.deepEqual(replay(canonicalGame(game)).positions.map(p => p.key), game.positions.map(p => p.key));
});

test('content hash changes with moves or result, not with object identity', () => {
  const base = canonicalGame(games[0]);
  assert.equal(canonicalGame(structuredClone(games[0])).hash, base.hash);
  assert.notEqual(canonicalGame({ ...games[0], result: '0-1' === games[0].result ? '1-0' : '0-1' }).hash, base.hash);
  assert.notEqual(canonicalGame({ ...games[0], positions: games[0].positions.slice(0, -1) }).hash, base.hash);
});

test('repeated positions stay as occurrences; a game counts once per move', () => {
  const part = contribution(fixtureShape('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'));
  assert.equal(part.occurrences.length, 9);
  assert.equal(part.edges.length, 4);
  assert.ok(part.edges.every(edge => edge.n === 1 && edge.w === 1));
});

test('removing what was added nets to no aggregate change', () => {
  const game = fixtureShape('d4 Nf6 c4 e6');
  const change = delta({ add: [game], remove: [game] });
  assert.deepEqual(change.edges, []);
  assert.deepEqual(change.orphans, []);
});

test('a correction marks only positions unique to the old version as orphan candidates', () => {
  const change = delta({ add: [fixtureShape('d4 d5')], remove: [fixtureShape('e4 e5')] });
  assert.equal(change.orphans.length, 2);
  assert.ok(change.edges.some(edge => edge.uci === 'e2e4' && edge.n === -1));
  assert.ok(change.edges.some(edge => edge.uci === 'd2d4' && edge.n === 1));
});

test('a key that does not match its FEN is rejected before reaching a store', () => {
  const game = fixtureShape('e4');
  game.positions[1] = { ...game.positions[1], key: game.positions[0].key };
  assert.throws(() => contribution(game), /does not match/);
});
