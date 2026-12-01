import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';

export function normalizedFen(fen) {
  // chess.js emits an en-passant square only if a legal capture exists.
  return new Chess(fen).fen().split(' ').slice(0, 4).join(' ');
}

export function positionIdentity(fen, digest = text => createHash('sha256').update(text).digest('hex')) {
  const normalized = normalizedFen(fen);
  return { key: digest(normalized), normalized };
}

export function validatePositions(game) {
  const board = new Chess();
  const positions = [{ ply: 0, san: null, uci: null, fen: board.fen(), key: positionIdentity(board.fen()).key, elapsedMs: 0 }];
  for (const san of game.moves.trim().split(/\s+/).filter(Boolean)) {
    const move = board.move(san);
    const ply = positions.length;
    positions.push({ ply, san: move.san, uci: `${move.from}${move.to}${move.promotion ?? ''}`, fen: board.fen(), key: positionIdentity(board.fen()).key, elapsedMs: ply * 5000 });
  }
  return positions;
}

export function buildFixture(source) {
  const players = new Map(source.players.map(p => [p.id, p]));
  const ids = new Set();
  const games = source.games.map(game => {
    if (ids.has(game.id)) throw new Error(`Duplicate game ID: ${game.id}`);
    ids.add(game.id);
    const white = players.get(game.whiteId), black = players.get(game.blackId);
    if (!white || !black) throw new Error(`Unresolved fixture identity: ${game.id}`);
    if (!source.evidence.some(e => e.id === game.evidenceId)) throw new Error(`Missing evidence: ${game.id}`);
    const { whiteId, blackId, moves, ...metadata } = game;
    return { ...metadata, white, black, positions: validatePositions(game), timing: 'synthetic', synthetic: true };
  });
  for (const relation of source.relationships) {
    if (!relation.playerIds.every(id => players.has(id)) || !source.evidence.some(e => e.id === relation.evidenceId)) throw new Error(`Invalid relationship: ${relation.id}`);
  }
  return { version: 1, event: source.event, currentGameId: source.currentGameId, games, evidence: source.evidence, relationships: source.relationships, coverage: source.coverage };
}

export function buildProjection(games, digest) {
  const positions = new Map(), occurrences = [], moves = new Map();
  for (const game of games) {
    const countedMoves = new Set();
    game.positions.forEach((position, index) => {
      const identity = positionIdentity(position.fen, digest);
      const prior = positions.get(identity.key);
      if (prior && prior.fenNorm !== identity.normalized) throw new Error(`Position hash collision: ${identity.key}`);
      positions.set(identity.key, { key: identity.key, fenNorm: identity.normalized });
      occurrences.push({ gameId: game.id, key: identity.key, ply: position.ply });
      if (!index) return;
      const from = positionIdentity(game.positions[index - 1].fen, digest).key;
      const moveKey = `${from}:${identity.key}:${position.uci}:${game.date}`;
      if (countedMoves.has(moveKey)) return;
      countedMoves.add(moveKey);
      const edge = moves.get(moveKey) ?? { from, to: identity.key, uci: position.uci, san: position.san, date: game.date, n: 0, w: 0, d: 0, b: 0 };
      edge.n++;
      if (game.result === '1-0') edge.w++;
      if (game.result === '1/2-1/2') edge.d++;
      if (game.result === '0-1') edge.b++;
      moves.set(moveKey, edge);
    });
  }
  return { positions: [...positions.values()], occurrences, moves: [...moves.values()] };
}

// A tiny deterministic source-record store used for the spike only. Rebuilding derived
// counts from replaced source records makes corrections idempotent on this small corpus.
export function upsertGames(existing, incoming) {
  const records = new Map(existing.map(g => [g.id, g]));
  for (const game of incoming) records.set(game.id, game);
  return [...records.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function queryMoves(games, key, asOf, excludeGameId) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error('An ISO asOf date is required');
  const eligible = games.filter(g => g.date < asOf && g.id !== excludeGameId);
  return buildProjection(eligible).moves.filter(m => m.from === key);
}
