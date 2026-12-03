import { Chess } from 'chess.js';
import { createHash } from 'node:crypto';
export const TOUR_ID = 'qfkdt8mn';
export const LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/';
const validId = id => typeof id === 'string' && /^[A-Za-z0-9]{8}$/.test(id);

export function client({ token = '', userAgent = 'ContinuumChess/0.1 (championship research preview)', fetchImpl = fetch } = {}) {
  return async path => {
    if (!path.startsWith('/api/broadcast/')) throw new Error('Unsupported broadcast endpoint');
    const response = await fetchImpl(`https://lichess.org${path}`, { redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': userAgent, ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    if (response.status === 429) throw Object.assign(new Error('Lichess rate limit: stop requests and wait at least 60 seconds before retrying.'), {status:429, retryAfter:response.headers.get('Retry-After')});
    if (response.status === 401 || response.status === 403) throw Object.assign(new Error('Broadcast access denied. Configure LICHESS_API_TOKEN with study:read only.'), {status:response.status});
    if (!response.ok) throw new Error(`Broadcast request failed (${response.status})`);
    const text = await response.text();
    if (Buffer.byteLength(text) > 2_000_000) throw new Error('Unexpectedly large championship response');
    return text;
  };
}

export function parseRound(pgn, round, tour, observedAt, {tourId = TOUR_ID, playerIds = ['14205483', '46616543']} = {}) {
  if (!validId(round.id) || tour.id !== tourId) throw new Error('Unexpected championship identity');
  if ((pgn.match(/^\[Event /gm) ?? []).length !== 1) throw new Error('Expected one championship game');
  const board = new Chess();
  board.loadPgn(pgn);
  const headers = board.getHeaders();
  const ids = [headers.WhiteFideId, headers.BlackFideId].sort();
  if (ids.join(',') !== [...playerIds].sort().join(',')) throw new Error('Unexpected championship players');
  if (headers.Variant && headers.Variant !== 'Standard') throw new Error('Unsupported chess variant');
  if (headers.SetUp === '1' || headers.FEN) throw new Error('Custom initial positions are not supported');
  const moves = board.history({ verbose: true });
  const replay = new Chess();
  const positions = [{ ply: 0, san: null, uci: null, fen: replay.fen() }];
  for (const move of moves) {
    const played = replay.move(move.lan);
    positions.push({ ply: positions.length, san: played.san, uci: played.lan, fen: replay.fen() });
  }
  const reportedDate = (headers.UTCDate ?? headers.Date ?? '').replaceAll('.', '-');
  const scheduledAt = Number.isFinite(round.startsAt) ? new Date(round.startsAt).toISOString() : null;
  const issues = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportedDate) || !Number.isFinite(Date.parse(reportedDate)) || new Date(reportedDate).toISOString().slice(0, 10) !== reportedDate) issues.push('Invalid PGN date');
  if (scheduledAt && reportedDate !== scheduledAt.slice(0, 10)) issues.push('PGN date differs from the broadcast schedule; excluded from historical statistics pending review.');
  const result = headers.Result ?? '*';
  if (!['*', '1-0', '0-1', '1/2-1/2'].includes(result)) throw new Error('Invalid game result');
  if (round.finished && result === '*') issues.push('Finished broadcast has no final PGN result');
  const source = `https://lichess.org/broadcast/-/-/${round.id}`;
  return {
    id: round.id, name: round.name, source, scheduledAt, reportedDate,
    observedAt, synthetic: false, issues, eligibleForHistory: false,
    white: { name: headers.White, fideId: headers.WhiteFideId },
    black: { name: headers.Black, fideId: headers.BlackFideId },
    positions, result, finished: round.finished === true,
    sha256: createHash('sha256').update(pgn).digest('hex'),
    attribution: { name: 'Lichess broadcasts', url: source, license: LICENSE, changes: 'Moves validated and normalized with chess.js; commentary and clock annotations omitted from the displayed board. Source dates retained without correction.' },
  };
}

export async function capture({ request = client(), now = () => new Date().toISOString() } = {}) {
  const tournamentRaw = await request(`/api/broadcast/${TOUR_ID}`);
  const tournament = JSON.parse(tournamentRaw);
  if (tournament.tour?.id !== TOUR_ID || !Array.isArray(tournament.rounds)) throw new Error('Invalid championship metadata');
  const rounds = [], raw = [];
  // One request at a time. Include completed rounds and the provider's default round;
  // a scheduled future round is not misrepresented as an ongoing game.
  for (const round of tournament.rounds.filter(r => r.finished || r.id === tournament.defaultRoundId)) {
    if (!validId(round.id)) throw new Error('Invalid round identifier');
    const pgn = await request(`/api/broadcast/round/${round.id}.pgn?clocks=false&comments=false`);
    const observedAt = now();
    rounds.push(parseRound(pgn, round, tournament.tour, observedAt));
    raw.push({ id: round.id, pgn });
  }
  if (!rounds.length) throw new Error('No available championship games');
  const capturedAt = now();
  return { tournamentRaw, raw, snapshot: {
    version: 1, mode: 'recorded_snapshot', capturedAt,
    tour: { id: TOUR_ID, name: tournament.tour.name, url: `https://lichess.org/broadcast/-/${TOUR_ID}`, officialUrl: 'https://worldchampionship.fide.com/' },
    defaultRoundId: rounds.some(r => r.id === tournament.defaultRoundId) ? tournament.defaultRoundId : rounds.at(-1).id,
    schedule: tournament.rounds.map(r => ({ id: r.id, name: r.name, startsAt: r.startsAt ?? null, finished: r.finished === true })),
    rounds,
  } };
}
