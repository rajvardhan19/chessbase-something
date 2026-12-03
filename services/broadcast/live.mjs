import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseRound, TOUR_ID } from './lichess.mjs';

export async function atomicJson(path, value) {
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(value, null, 2));
  await rename(temporary, path);
}

/** PGNs are separated by blank lines after movetext, not the header/movetext gap. */
export class PgnFrames {
  constructor() { this.pending = ''; }
  push(text, end = false) {
    this.pending += text.replaceAll('\r', '');
    if (this.pending.length > 2_000_000) throw new Error('Broadcast frame exceeds size limit');
    const frames = [];
    for (;;) {
      const start = this.pending.indexOf('[Event ');
      if (start < 0) { if (this.pending.trim() && !(!end && '[Event '.startsWith(this.pending.trimStart()))) throw new Error('Unexpected stream payload'); if (!this.pending.trim()) this.pending = ''; break; }
      if (start) this.pending = this.pending.slice(start);
      const next = this.pending.indexOf('\n[Event ', 1);
      const complete = /\n\n(?=[^\[\s])[\s\S]*?(?:1-0|0-1|1\/2-1\/2|\*)(?:[ \t]*\n){2,}/.exec(this.pending);
      const boundary = complete ? complete.index + complete[0].length : next > 0 ? next : end ? this.pending.length : -1;
      if (boundary < 0) break;
      const frame = this.pending.slice(0, boundary).trim();
      this.pending = this.pending.slice(boundary);
      if (frame && !/(?:^|\s)(?:1-0|0-1|1\/2-1\/2|\*)\s*$/.test(frame)) throw new Error('Incomplete PGN frame; retaining the previous revision');
      if (frame) frames.push(frame);
      if (!this.pending.trim()) { this.pending = ''; break; }
    }
    return frames;
  }
}

export function revise(snapshot, pgn, round, observedAt) {
  const parsed = parseRound(pgn, round, {id: TOUR_ID}, observedAt);
  parsed.finished = parsed.result !== '*';
  const previous = snapshot.rounds.find(r => r.id === round.id);
  const sameMoves = previous && previous.positions.map(p => p.uci).join(' ') === parsed.positions.map(p => p.uci).join(' ');
  if (sameMoves && previous.result === parsed.result && previous.reportedDate === parsed.reportedDate && previous.sha256 === parsed.sha256) return null;
  let changedFromPly = 0;
  if (previous) {
    const common = Math.min(previous.positions.length, parsed.positions.length);
    while (changedFromPly < common && previous.positions[changedFromPly].uci === parsed.positions[changedFromPly].uci) changedFromPly++;
  }
  const correction = !!previous && (changedFromPly < previous.positions.length || previous.result !== '*' && previous.result !== parsed.result);
  parsed.revision = (previous?.revision ?? 0) + 1;
  parsed.change = {kind: correction ? 'correction' : previous ? 'update' : 'initial', changedFromPly};
  return {...snapshot, mode:'broadcast_stream', capturedAt:observedAt, defaultRoundId:round.id,
    rounds:[...snapshot.rounds.filter(r => r.id !== round.id), parsed]};
}

export class LiveStore {
  constructor(root) { this.root = root; }
  async initialize() {
    await mkdir(resolve(this.root, 'revisions'), {recursive:true});
    this.snapshot = JSON.parse(await readFile(resolve(this.root, 'latest.json'), 'utf8'));
    if (this.snapshot.tour.id !== TOUR_ID) throw new Error('Unexpected championship snapshot');
  }
  async status(state, roundId, detail = '') {
    await atomicJson(resolve(this.root,'feed.json'), {state, roundId, detail, updatedAt:new Date().toISOString()});
  }
  async accept(pgn, round, observedAt = new Date().toISOString()) {
    const next = revise(this.snapshot, pgn, round, observedAt);
    if (!next) return false;
    const record = next.rounds.find(r=>r.id===round.id);
    // Journal precedes pointer publication: a crash cannot publish an unrecorded revision.
    const name = `${round.id}-${record.revision}-${record.sha256}.json`;
    await writeFile(resolve(this.root,'revisions',name), JSON.stringify({observedAt, pgn, record},null,2), {flag:'wx'}).catch(async error => {
      if (error.code !== 'EEXIST') throw error;
      const stored = JSON.parse(await readFile(resolve(this.root,'revisions',name),'utf8'));
      if (stored.record.sha256 !== record.sha256) throw new Error('Revision journal conflict');
    });
    await atomicJson(resolve(this.root,'latest.json'),next);
    this.snapshot = next;
    return true;
  }
}

export async function consume(response, accept, signal) {
  if (!response.body) throw new Error('Missing broadcast stream body');
  const reader = response.body.getReader(), decoder = new TextDecoder(), frames = new PgnFrames();
  const abort = () => { void reader.cancel().catch(()=>{}); };
  signal?.addEventListener('abort', abort, {once:true});
  try {
    for (;;) {
      if (signal?.aborted) break;
      const {done,value} = await reader.read();
      if (signal?.aborted) break;
      for (const pgn of frames.push(done ? decoder.decode() : decoder.decode(value,{stream:true}),done)) await accept(pgn);
      if (done) break;
    }
  } finally { signal?.removeEventListener('abort',abort); await reader.cancel().catch(()=>{}); reader.releaseLock(); }
}

export function retryDelay(attempt, status, retryAfter, now = Date.now()) {
  const seconds = Number(retryAfter);
  const advertised = retryAfter ? (Number.isFinite(seconds) ? seconds*1000 : Math.max(0, Date.parse(retryAfter)-now)) : 0;
  return Math.max(status === 429 ? 60000 : Math.min(60000,1000*2**Math.min(attempt,6)), Number.isFinite(advertised) ? advertised : 0);
}
