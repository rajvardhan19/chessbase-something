// Store-independent derivation of a game's contribution to the position projection.
// PostgreSQL holds canonical game records; Neo4j and the PostgreSQL aggregate tables
// receive the same deltas, so a correction removes the old contribution exactly once.
import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';
import { identityFields, positionKey } from './corpus.mjs';

const RESULT_FIELD = { '1-0': 'w', '1/2-1/2': 'd', '0-1': 'b' };

/** Canonical record: what makes two imports of one game "the same". */
export function canonicalGame(game) {
  const moves = game.positions.slice(1).map(p => p.uci).join(' ');
  const meta = { evidenceId: game.evidenceId ?? null, eventId: game.eventId ?? null, title: game.title ?? null };
  const content = [game.date, game.known, game.result, game.whiteId, game.blackId, game.source, meta.evidenceId, meta.eventId, meta.title, moves].join('|');
  return { id: game.id, date: game.date, known: game.known, result: game.result, whiteId: game.whiteId, blackId: game.blackId, source: game.source, synthetic: !!game.synthetic, ...meta, moves, hash: createHash('sha256').update(content).digest('hex') };
}

/** Rebuild positions from a stored record (used for corrections; slower than generation). */
export function replay(record) {
  const board = new Chess();
  const at = ply => { const fen = identityFields(board.fen()); return { ply, fen, key: positionKey(fen) }; };
  const positions = [{ ...at(0), uci: null, san: null }];
  for (const uci of record.moves ? record.moves.split(' ') : []) {
    const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    positions.push({ ...at(positions.length), uci: move.lan, san: move.san });
  }
  return { ...record, positions };
}

/**
 * Derived rows for one game: positions (key → normalized FEN), ordered occurrences
 * (repeated positions kept), and next-move edges counted once per game per (from, uci).
 * `known` is the first date the game was publicly available; it gates "as known then".
 */
export function contribution(game) {
  const positions = new Map(), occurrences = [], edges = new Map();
  const result = RESULT_FIELD[game.result];
  game.positions.forEach((position, index) => {
    const fen = identityFields(position.fen);
    if (positionKey(fen) !== position.key) throw new Error(`Position key does not match FEN at ${game.id}:${position.ply}`);
    occurrences.push([position.ply, position.key, position.uci, position.san]);
    positions.set(position.key, fen);
    if (!index) return;
    const from = game.positions[index - 1].key, id = `${from}|${position.uci}`;
    if (!edges.has(id)) edges.set(id, { from, to: position.key, uci: position.uci, san: position.san, day: game.date, known: game.known, n: 1, w: +(result === 'w'), d: +(result === 'd'), b: +(result === 'b') });
  });
  return { positions, occurrences, edges: [...edges.values()] };
}

/**
 * Batch delta. `add` and `remove` are games with positions; removed contributions
 * are subtracted. Positions merge across the batch; a key with two FENs is a collision.
 */
export function delta({ add = [], remove = [] }) {
  const positions = new Map(), edges = new Map(), occurrences = [];
  const addEdge = (edge, sign) => {
    const id = `${edge.from}|${edge.uci}|${edge.day}|${edge.known}`;
    const into = edges.get(id) ?? { ...edge, n: 0, w: 0, d: 0, b: 0 };
    for (const field of ['n', 'w', 'd', 'b']) into[field] += sign * edge[field];
    edges.set(id, into);
  };
  for (const [sign, games] of [[1, add], [-1, remove]]) {
    for (const game of games) {
      const part = contribution(game);
      for (const [key, fen] of part.positions) {
        if (positions.has(key) && positions.get(key) !== fen) throw new Error(`Position hash collision: ${key}`);
        positions.set(key, fen);
      }
      if (sign > 0) occurrences.push({ gameId: game.id, date: game.date, known: game.known, rows: part.occurrences });
      for (const edge of part.edges) addEdge(edge, sign);
    }
  }
  // Positions only the removed versions reached may now be unreferenced; stores delete
  // those without occurrences so a corrected projection equals a fresh rebuild.
  const added = new Set(add.flatMap(game => game.positions.map(p => p.key)));
  const orphans = [...new Set(remove.flatMap(game => game.positions.map(p => p.key)))].filter(key => !added.has(key));
  return { positions, occurrences, orphans, edges: [...edges.values()].filter(edge => edge.n || edge.w || edge.d || edge.b) };
}

/** Fixture games (built by core.buildFixture) in the store's game shape. */
export function fromFixture(fixture) {
  const published = new Map(fixture.evidence.map(item => [item.id, item.publishedAt]));
  return fixture.games.map(game => ({
    id: game.id, date: game.date, known: published.get(game.evidenceId) ?? game.date, result: game.result,
    whiteId: game.white.id, blackId: game.black.id, source: 'authored-fixture', synthetic: true,
    evidenceId: game.evidenceId, eventId: game.eventId, title: game.title,
    positions: game.positions.map(p => ({ ply: p.ply, uci: p.uci, san: p.san, fen: identityFields(p.fen), key: p.key })),
  }));
}
