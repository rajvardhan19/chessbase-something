// Deterministic synthetic corpus for storage and latency spikes. NOT chess statistics:
// move "popularity" is a hash ranking with Zipf-like weights, concentrated in the opening
// and spreading out with depth, so early positions are shared and later ones mostly unique.
import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';

export const SYNTHETIC_SOURCE = 'synthetic-corpus-v1';

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

export const identityFields = fen => fen.split(' ').slice(0, 4).join(' ');
export const positionKey = fenNorm => createHash('sha256').update(fenNorm).digest('hex');

// Zipf exponent by ply: near-deterministic main lines early, broad choice later.
const concentration = ply => Math.max(0.35, 2.4 - ply * 0.07);

function pick(moves, fenNorm, ply, random) {
  const ranked = moves.map(move => ({ move, rank: fnv1a(`${fenNorm}|${move}`) })).sort((a, b) => a.rank - b.rank);
  const s = concentration(ply);
  const weights = ranked.map((_, i) => 1 / (i + 1) ** s);
  let target = random() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < ranked.length; i++) if ((target -= weights[i]) <= 0) return ranked[i].move;
  return ranked.at(-1).move;
}

const DAY = 86_400_000;
const START = Date.UTC(2019, 0, 1), SPAN_DAYS = 7 * 365;

/** One game, determined only by (seed, index): shards can be generated independently. */
export function syntheticGame(seed, index, players = 2000) {
  const random = mulberry32(fnv1a(`${seed}:${index}`));
  const board = new Chess();
  const target = Math.max(20, Math.min(160, Math.round(80 + (random() + random() + random() - 1.5) * 50)));
  let fenNorm = identityFields(board.fen());
  const positions = [{ ply: 0, uci: null, san: null, fen: fenNorm, key: positionKey(fenNorm) }];
  // Verbose move generation is ~15x slower in chess.js; pick by SAN, then play it.
  // Draw rules (repetition, 50 moves) are not adjudicated: lengths are synthetic anyway.
  for (let legal = board.moves(); positions.length <= target && legal.length; legal = board.moves()) {
    const move = board.move(pick(legal, fenNorm, positions.length - 1, random));
    fenNorm = identityFields(board.fen());
    positions.push({ ply: positions.length, uci: move.lan, san: move.san, fen: fenNorm, key: positionKey(fenNorm) });
  }
  const roll = random();
  const result = board.isCheckmate() ? (board.turn() === 'w' ? '0-1' : '1-0') : roll < 0.37 ? '1-0' : roll < 0.67 ? '1/2-1/2' : '0-1';
  const day = Math.floor(random() * SPAN_DAYS);
  const iso = offset => new Date(START + offset * DAY).toISOString().slice(0, 10);
  // First publicly known 1–7 days after play, like a weekly game bulletin.
  const date = iso(day), known = iso(day + 1 + Math.floor(random() * 7));
  const white = Math.floor(random() * players), black = (white + 1 + Math.floor(random() * (players - 1))) % players;
  return { id: `syn-${seed}-${String(index).padStart(7, '0')}`, date, known, result, whiteId: `syn-player-${white}`, blackId: `syn-player-${black}`, source: SYNTHETIC_SOURCE, synthetic: true, positions };
}

export function* syntheticGames({ count, seed = 1, start = 0, players = 2000 }) {
  for (let index = start; index < start + count; index++) yield syntheticGame(seed, index, players);
}
