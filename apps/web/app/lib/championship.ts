import { storyChapters } from './championship-story.ts';
export interface ChampionshipRound {
  id: string; name: string; source: string; scheduledAt: string | null; reportedDate: string;
  observedAt: string; issues: string[]; white: {name: string; fideId: string}; black: {name: string; fideId: string};
  positions: {ply: number; san: string | null; uci: string | null; fen: string}[];
  revision?: number; change?: {kind: string; changedFromPly: number};
  result: string; finished: boolean; attribution: {name: string; url: string; license: string; changes: string};
}
export interface ChampionshipSnapshot {
  version: number; mode?: string; capturedAt: string; defaultRoundId: string;
  schedule?: {startsAt: number | null}[];
  tour: {id: string; name: string; url: string; officialUrl: string}; rounds: ChampionshipRound[];
}
export interface HistoryCorpus {title: string; mode: string; games: (ChampionshipRound & {eligibleForHistory: boolean; review: {mode: string; publishedAt: string | null}})[]}
export interface FeedStatus {state: string; roundId: string | null; detail: string; updatedAt: string}
export function championshipView(snapshot: ChampionshipSnapshot, roundId: string | null, requestedPly: string | null, corpus?: HistoryCorpus, feed?: FeedStatus) {
  const round = snapshot.rounds.find(r => r.id === (roundId ?? snapshot.defaultRoundId));
  if (!round) throw new Error('Unknown round');
  const maxPly = round.positions.length - 1;
  const starts = (snapshot.schedule ?? []).map(r => r.startsAt).filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  const cutoff = starts.length ? new Date(Math.min(...starts)).toISOString().slice(0,10) : null;
  const identity = (fen: string) => fen.split(' ').slice(0,4).join(' ');
  const historicalReference = corpus?.games.find(g =>
    g.id === '57VhOk8z' && g.eligibleForHistory && !g.issues.length &&
    g.review.mode === 'retrospective_only' && cutoff && g.reportedDate < cutoff &&
    g.positions[8]?.uci === 'g8f6' && g.positions[8]?.san === 'Nf6' &&
    round.positions.length > 7 && g.positions.length > 8 &&
    round.positions.slice(0,8).every((p,i) => p.uci === g.positions[i].uci && identity(p.fen) === identity(g.positions[i].fen))
  );
  const chapters = storyChapters(round).filter(c => !c.historicalId || historicalReference);
  const featuredPly = chapters[0]?.ply ?? 0;
  const ply = requestedPly === 'featured' ? featuredPly : requestedPly === 'latest' ? maxPly : requestedPly === null ? 0 : Number(requestedPly);
  if (requestedPly !== null && requestedPly !== 'latest' && requestedPly !== 'featured' && !/^\d+$/.test(requestedPly) || !Number.isSafeInteger(ply) || ply < 0 || ply > maxPly) throw new Error('Invalid replay position');
  const activeChapter = chapters.find(c => c.ply === ply) ?? null;
  const matches = !corpus || !cutoff || ply < 4 ? [] : corpus.games
    .filter(g => g.eligibleForHistory && g.review.mode === 'retrospective_only' && !g.issues.length && g.reportedDate < cutoff && g.id !== round.id)
    .flatMap(game => {const index=game.positions.findIndex(p => identity(p.fen) === identity(round.positions[ply].fen));return index < 0 ? [] : [{game,matchedPly:index}];})
    .sort((a,b)=>b.game.reportedDate.localeCompare(a.game.reportedDate)||a.game.id.localeCompare(b.game.id)).slice(0,3);
  const heartbeat = feed ? Date.parse(feed.updatedAt) : NaN;
  const status = feed ? {...feed, state: !Number.isFinite(heartbeat) || Date.now()-heartbeat > 45000 || heartbeat > Date.now()+5000 ? 'stale' : feed.state} : null;
  return {
    story: {
      chapters: chapters.map(c => ({ply:c.ply, label:c.label})), active: activeChapter,
      reference: activeChapter?.historicalId && historicalReference ? {game:historicalReference, matchedPly:7} : null,
    },
    version: 1, mode: snapshot.mode ?? 'recorded_snapshot', feed: status,
    context: {mode: 'retrospective_only', corpus: corpus?.title ?? null, corpusSize: corpus?.games.length ?? 0, cutoff, matches}, capturedAt: snapshot.capturedAt, tour: snapshot.tour,
    rounds: snapshot.rounds.map(r => ({id: r.id, name: r.name})),
    round: { id: round.id, name: round.name, source: round.source, scheduledAt: round.scheduledAt,
      reportedDate: round.reportedDate, observedAt: round.observedAt, issues: round.issues,
      white: round.white, black: round.black, attribution: round.attribution,
      revision: round.revision ?? 0, change: round.change ?? null, maxPly, visiblePly: ply, positions: round.positions.slice(0, ply + 1),
      complete: ply === maxPly && round.finished, result: ply === maxPly ? round.result : '*' },
  };
}
export type ChampionshipView = ReturnType<typeof championshipView>;
