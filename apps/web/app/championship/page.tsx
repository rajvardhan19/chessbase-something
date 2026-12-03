'use client';
import { useEffect, useState } from 'react';
import './championship.css';
import { Board } from '../components/Board';
import type { ChampionshipView } from '../lib/championship';

export default function Championship() {
  const [data, setData] = useState<ChampionshipView | null>(null);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [ply, setPly] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [following, setFollowing] = useState(false);
  const [comparison, setComparison] = useState<string | null>(null);
  const [historyPly, setHistoryPly] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2000);
  const [poll, setPoll] = useState(0);
  useEffect(() => {const timer=setInterval(()=>setPoll(p=>p+1),5000);return ()=>clearInterval(timer);},[]);
  const [flipped, setFlipped] = useState(false);
  const visible = data && (following || (ply === null || data.round.visiblePly === ply)) && (!roundId || roundId === data.round.id) ? data : null;
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    const query = new URLSearchParams({ply: following ? 'latest' : ply === null ? 'featured' : String(ply)});
    if (roundId) query.set('round', roundId);
    fetch(`/api/championship?${query}`, {signal: controller.signal, cache: 'no-store'})
      .then(async r => {if (r.status === 422 && ply !== null && ply > 0) {setPly(0);setFollowing(false);}
        if (!r.ok) throw new Error('The championship snapshot is unavailable.'); return r.json() as Promise<ChampionshipView>;})
      .then(value => {if (!controller.signal.aborted) setData(value);})
      .catch(e => {if (e.name !== 'AbortError') setError(e.message);});
    return () => controller.abort();
  }, [roundId, ply, retry, poll, following]);
  useEffect(()=>{setComparison(null);},[roundId,ply,data?.round.revision]);
  const displayedPly=visible?.round.visiblePly ?? ply ?? 0;
  const selected=visible?.story?.reference?.game.id === comparison ? visible.story.reference : visible?.context.matches.find(m=>m.game.id===comparison);
  useEffect(() => {
    if (!playing || !visible || error) return;
    if (visible.round.visiblePly >= visible.round.maxPly) {setPlaying(false); return;}
    const timer = setTimeout(() => setPly(visible.round.visiblePly + 1), speed);
    return () => clearTimeout(timer);
  }, [playing, visible, speed, error]);
  function seek(next:number) {setPlaying(false);setFollowing(false);setPly(next);}

  const [showHighlights, setShowHighlights] = useState(true);
  const story = visible?.story?.active;
  const reference = visible?.story?.reference;
  const position = visible?.round.positions[displayedPly];
  const round = data?.round;
  const turn = position?.fen.split(' ')[1] === 'b' ? 'Black' : 'White';
  const name = (value:string) => value.replace('Sindarov, Javokhir','Javokhir Sindarov').replace('Gukesh D','Gukesh Dommaraju').replace('Ding, Liren','Ding Liren');
  const player = (color:'White'|'Black') => {
    const person = color === 'White' ? round?.white : round?.black;
    return <div className="match-player"><div className={`player-token ${color.toLowerCase()}`}>{color === 'White' ? '♔' : '♚'}</div><div><strong>{person ? name(person.name) : 'Loading player'}</strong><span>{color} pieces</span></div><span className="player-turn">{position && turn === color ? 'To move' : ''}</span></div>;
  };
  return <div className="championship-shell">
    <header className="champ-nav"><a className="brand" href="/championship">continuum<span>CHESS, IN CONTEXT</span></a><nav><a href="/championship" aria-current="page">Championship</a><a href="/explore">Explore the 3D atlas</a></nav></header>
    <main className="champ-main">
      <section className="broadcast-heading"><div><span className="eyebrow">WORLD CHAMPIONSHIP / MATCH ROOM</span><h1>{round ? `${name(round.white.name)} · ${name(round.black.name)}` : 'Championship match room'}</h1></div><span className="fixture-label">{error ? 'Feed unavailable · Last received data' : data?.feed ? `Feed: ${Date.now()-Date.parse(data.feed.updatedAt)>45000 ? 'stale' : data.feed.state}` : 'Recorded replay'}</span></section>
      {error && <div className="empty-state" role="alert"><p>{error}</p><button className="primary-button" onClick={() => setRetry(v => v+1)}>Retry</button></div>}
      {!data && !error && <div className="empty-state" role="status">Preparing the championship board…</div>}
      {data && <><div className="champ-toolbar"><label>Choose a game <select aria-label="Championship game" value={roundId ?? data.round.id} onChange={e => {setRoundId(e.target.value); seek(0);}}>{data.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><span>{following ? 'Latest received position' : data.story?.chapters.length ? 'Featured replay · Explore the game’s chapters' : 'Recorded replay · Explore move by move'}</span><button className="follow-button" onClick={()=>{setPlaying(false);setPly(displayedPly);setFollowing(v=>!v);}}>{following ? 'Stop following' : 'Follow latest received'}</button></div>
      <div className="champ-layout"><section className="champ-board" aria-label="Championship replay">
        {player(flipped ? 'White' : 'Black')}
        <div className="board-stage">{position ? <Board fen={position.fen} lastMove={position.uci} flipped={flipped} highlights={showHighlights ? story?.squares : []}/> : <div className="board-loading" role="status">Loading position…</div>}</div>
        {player(flipped ? 'Black' : 'White')}
        <div className="champ-controls"><button aria-label="Championship start" disabled={!displayedPly} onClick={() => seek(0)}>Start</button><button aria-label="Previous championship move" disabled={!displayedPly} onClick={() => seek(displayedPly-1)}>Back</button><button className="play-button" disabled={!visible || !data.round.maxPly || !!error} onClick={()=>{setFollowing(false);if(displayedPly===data.round.maxPly)setPly(0);setPlaying(v=>!v);}}>{playing ? 'Pause replay' : 'Play replay'}</button><button aria-label="Next championship move" disabled={!visible || displayedPly === visible.round.maxPly} onClick={() => seek(displayedPly+1)}>Next</button><button aria-label="Championship end" disabled={!visible || displayedPly === visible.round.maxPly} onClick={() => seek(data.round.maxPly)}>End</button></div>
        <div className="scrubber"><input aria-label="Championship position" type="range" min={0} max={data.round.maxPly} value={displayedPly} onChange={e => seek(Number(e.target.value))}/><div><span>{displayedPly ? `Move ${Math.ceil(displayedPly/2)} · ${position?.san ?? 'Loading'}` : 'Starting position'}</span><span>{displayedPly} / {data.round.maxPly} half-moves</span></div></div>
        <div className="board-options"><button aria-pressed={showHighlights} onClick={()=>setShowHighlights(v=>!v)}>Story highlights {showHighlights ? 'on' : 'off'}</button><button onClick={() => setFlipped(v => !v)}>Flip board</button><label>Replay speed <select aria-label="Replay speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value={4000}>0.5×</option><option value={2000}>1×</option><option value={1000}>2×</option></select></label></div>
        {visible?.round.complete && <div className="result-banner">Game result <strong>{visible.round.result}</strong><p>You’ve reached the end of this game.</p></div>}
        <details className="scoresheet" open><summary>Moves played <span>{displayedPly ? `Through move ${Math.ceil(displayedPly/2)}` : 'The story starts here'}</span></summary><div className="move-list">{visible?.round.positions.slice(1).map(p => <button className={p.ply===displayedPly?'current-move':''} key={p.ply} onClick={() => seek(p.ply)}>{p.ply % 2 ? `${Math.ceil(p.ply/2)}.` : ''} {p.san}</button>)}</div>{!displayedPly && <p>Press Play replay to watch the game unfold.</p>}</details>
      </section><aside className="champ-context">
        <div className="context-title"><span className="eyebrow">THE STORY OF THE GAME</span><span className="edition-label">RECORD-BASED ANALYSIS</span></div>
        <nav className="chapter-nav" aria-label="Game chapters">{data.story?.chapters.map((chapter,i)=><button key={chapter.ply} aria-current={displayedPly===chapter.ply ? 'step' : undefined} onClick={()=>seek(chapter.ply)}><span>{String(i+1).padStart(2,'0')}</span><strong>{chapter.label}</strong><small>Move {Math.ceil(chapter.ply/2)}</small></button>)}</nav>
        <article className="position-story"><span className="story-label">{story ? `CHAPTER ${(data.story?.chapters.findIndex(c=>c.ply===displayedPly) ?? 0)+1} / MOVE ${Math.ceil(displayedPly/2)}` : displayedPly ? 'BETWEEN CHAPTERS' : 'FROM THE BEGINNING'}</span><h2>{story?.title ?? (displayedPly ? `${Math.ceil(displayedPly/2)}${displayedPly%2 ? '.' : '…'} ${position?.san ?? '…'}` : 'Let the game unfold.')}</h2><p>{story?.body ?? (displayedPly ? `${turn} to move. Use the chapter timeline for an explained moment, or keep exploring the moves.` : 'Play the full game, or choose an explained chapter above.')}</p>{story && <div className="watch-for"><span>WHAT TO LOOK FOR</span><p>{story.takeaway}</p></div>}{story && <button className="compare-button" onClick={()=>seek(story.ply-1)}>See the position before this move</button>}{!displayedPly && <button className="primary-button" onClick={()=>{setFollowing(false);setPlaying(true);}}>Start watching</button>}</article>
        {reference && <section className="featured-reference"><div className="history-meta"><span>DIFFERENT CONTINUATION</span><span>WORLD CHAMPIONSHIP 2024 · GAME 5</span></div><h3>Gukesh vs Ding</h3><p className="branch-note">Exact match through 4.Nf3 only. After Black’s reply, these are different positions.</p><div className="reference-board"><Board fen={reference.game.positions[8].fen} lastMove={reference.game.positions[8].uci} small highlights={['g8','f6']}/><div><span>EARLIER GAME · AFTER 4…Nf6</span><strong>4…Nf6</strong><p>The g8-knight develops to f6.</p><span>CURRENT GAME · AFTER 4…Nc6</span><strong>4…Nc6</strong><p>The b8-knight develops to c6.</p></div></div><button className="compare-button" onClick={()=>{setPlaying(false);setComparison(reference.game.id);setHistoryPly(8);}}>Explore historical game</button><a className="reference-source" href={reference.game.source}>Original game</a></section>}
        <section className="history-section" hidden={!!reference}><div className="history-title"><h3>Seen before</h3><span>{visible?.context.matches.length ?? 0} matches shown</span></div>
        {visible?.context.matches.length ? <p className="history-intro">{displayedPly <= 12 ? 'A shared opening position. This is a starting point for comparison, not evidence of a rare move or shared preparation.' : 'These games reached the same position with the same side to move and the same castling and en passant rights.'}</p> : <p className="history-intro">{displayedPly < 4 ? 'Historical comparisons begin after the first two moves. Start the replay to discover them.' : 'No exact match in the reviewed collection at this position. That alone does not make the move a novelty.'}</p>}
        {visible?.context.matches.slice(0,1).map(match=><article className="history-match" key={match.game.id}><div className="history-meta"><span>WORLD CHAMPIONSHIP 2024</span><span>{match.game.name}</span></div><h3>{name(match.game.white.name)} <span>vs</span> {name(match.game.black.name)}</h3><p>{match.game.reportedDate} · Same position after move {Math.ceil(match.matchedPly/2)}</p><div className="historical-line"><span>What came next</span><strong>{match.game.positions.slice(match.matchedPly+1,match.matchedPly+5).map(p=>`${p.ply%2 ? `${Math.ceil(p.ply/2)}. ` : ''}${p.san}`).join('  ') || 'This was the final position.'}</strong></div><button className="compare-button" onClick={()=>{setPlaying(false);setComparison(match.game.id);setHistoryPly(match.matchedPly);}}>Explore historical game</button></article>)}
        </section>
        {selected && <section className="comparison" aria-label="Real historical comparison"><div className="comparison-top"><span className="eyebrow">THEN & NOW</span><button onClick={()=>setComparison(null)}>Close comparison</button></div><h3>{name(selected.game.white.name)} vs {name(selected.game.black.name)}</h3><p>{selected.game.name} · {selected.game.reportedDate}</p><Board fen={selected.game.positions[historyPly].fen} lastMove={selected.game.positions[historyPly].uci} small flipped={flipped}/><div className="comparison-controls"><button aria-label="Previous historical move" disabled={!historyPly} onClick={()=>setHistoryPly(p=>p-1)}>Back</button><span>{historyPly}: {selected.game.positions[historyPly].san ?? 'Start'}</span><button aria-label="Next historical move" disabled={historyPly===selected.game.positions.length-1} onClick={()=>setHistoryPly(p=>p+1)}>Next</button></div><p>{historyPly === selected.matchedPly ? 'This is the matching position. Step forward to explore the earlier continuation.' : `Exploring the historical game independently. The main board stays at move ${Math.ceil(displayedPly/2)}.`}</p><button className="compare-button" onClick={()=>setHistoryPly(selected.matchedPly)}>Return to matching position</button><a className="source-link" href={selected.game.source}>View original game</a></section>}
        {visible?.round.change?.kind === 'correction' && <p className="error-note">Source correction applied from ply {visible.round.change.changedFromPly}; revision {visible.round.revision}.</p>}
        <details className="source-details"><summary>Sources & coverage <span>{data.context.corpusSize} reviewed games</span></summary><h3>Retrospective historical context</h3><p>{data.context.corpus ?? 'No reviewed historical corpus is loaded.'}. Original publication times are not established. Matches do not establish preparation-team connections or rarity.</p><p>A connected feed describes the data connection, not whether a game is in progress. Last captured: {data.capturedAt}.</p>{visible && <><h3>Source and attribution</h3><a href={visible.round.source}>{visible.round.attribution.name} · {visible.round.name}</a><p>{visible.round.attribution.changes}</p><h3>Date verification</h3><p>PGN reports: {visible.round.reportedDate}<br/>Broadcast scheduled start: {visible.round.scheduledAt ?? 'Unavailable'}</p>{visible.round.issues.map(issue=><p className="error-note" key={issue}>{issue}</p>)}<p>First observed: {visible.round.observedAt}. This is not a verified original publication time.</p></>}</details>
      </aside></div><footer className="champ-footer"><span>Game records from Lichess broadcasts · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></span><a href="https://worldchampionship.fide.com/" target="_blank" rel="noreferrer">Official championship website</a></footer></>}
    </main>
  </div>;
}
