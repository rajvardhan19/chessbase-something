"use client";

import { useEffect, useRef, useState } from "react";
import type { ContextCard, ContextResponse, Evidence, ReplayManifest, ReplayFrame, Game, Match, Perspective, ViewLevel } from "../../../../packages/contracts";
import { Board } from "./Board";
import { EvidenceDetails } from "./EvidenceDetails";
import { divergence, moveLabel } from "../lib/compare";
import { createSavedCard, snapshotEvidence, eligibleCard, emptyCreator, publishedCard, readCreator, savedKey, STORAGE_KEY, TIMELINE_KEY, type CreatorState, type SavedCard } from "../lib/creator";

type Tab = "context" | "history" | "creator";
const eyebrows: Record<ContextCard["category"], string> = { connection: "A connection worth exploring", player_history: "A player's own history", novelty: "A new chapter", history: "This position has a past" };

function Card({ card, evidence, saved, onSave, onExplore }: { card: ContextCard; evidence: Evidence[]; saved: boolean; onSave: () => void; onExplore: () => void }) {
  return <article className={`context-card ${card.category}`}>
    <div className="card-top"><span className="eyebrow">{eyebrows[card.category] ?? eyebrows.history}</span><span className="ply-label">{moveLabel(card.triggerPly)}</span></div>
    <h3>{card.title}</h3><p>{card.body}</p><p className="relevance">{card.relevance}</p>
    <div className="card-actions">{card.match && <button className="text-button" onClick={onExplore}>Explore the game</button>}<button className={`save-button ${saved ? "saved" : ""}`} onClick={onSave} disabled={saved}>{saved ? "✓ Saved" : "+ Save"}</button></div>
    <EvidenceDetails ids={card.evidenceIds} evidence={evidence} />
  </article>;
}

export default function Home() {
  const [fixture, setFixture] = useState<ReplayManifest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [ply, setPly] = useState(8);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [flipped, setFlipped] = useState(false);
  const [perspective, setPerspective] = useState<Perspective>("as_known_then");
  const [level, setLevel] = useState<ViewLevel>("standard");
  const [tab, setTab] = useState<Tab>("context");
  const [context, setContext] = useState<ContextResponse | null>(null);
  const [contextError, setContextError] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ match: Match; triggerPly: number; perspective: Perspective; evidence: Evidence[] } | null>(null);
  const [historyPly, setHistoryPly] = useState(0);
  const [creator, setCreator] = useState<CreatorState>(emptyCreator);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [pastGames, setPastGames] = useState<Record<string, Game>>({});
  const [frame, setFrame] = useState<ReplayFrame | null>(null);
  const moveListRef = useRef<HTMLDivElement>(null);

  const asOf = fixture?.asOf || "";
  const visibleFrame = frame && frame.gameId === fixture?.currentGameId && frame.visiblePly === ply && frame.asOf === asOf && frame.perspective === perspective && frame.game.positions.length === ply + 1 && frame.game.positions.every((p, i) => p.ply === i) ? frame : null;
  const game: Game | undefined = visibleFrame?.game ?? (fixture ? { ...fixture.game, positions: [], result: "*", evidenceId: "" } : undefined);
  const maximum = fixture?.maxPly ?? 0;
  const position = visibleFrame?.game.positions[ply];
  const timeline = { gameId: fixture?.currentGameId || "", ply: visibleFrame ? ply : -1, perspective, asOf };
  const visibleContext = visibleFrame && context?.visiblePly === ply && context.gameId === game?.id && context.perspective === perspective && context.asOf === asOf ? context : null;
  const historyKey = (id: string) => `${fixture?.currentGameId}|${asOf}|${perspective}|${id}`;
  const historicalGame = visibleFrame && selection && ply >= selection.triggerPly && selection.perspective === perspective ? pastGames[historyKey(selection.match.gameId)] : undefined;
  const visibleSaved = creator.saved.filter(item => eligibleCard(item, timeline));
  const published = publishedCard(creator, timeline);
  const split = historicalGame && selection && game ? divergence(game, ply, selection.match, historicalGame) : null;

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(null);
    fetch("/api/fixture", { signal: controller.signal }).then(async r => {
      if (!r.ok) throw new Error(`API returned ${r.status}`);
      return r.json() as Promise<ReplayManifest>;
    }).then(value => {
      if (value.version !== 2 || !value.game || !Number.isInteger(value.maxPly) || value.maxPly < 0) throw new Error("The replay fixture is incomplete.");
      if (!controller.signal.aborted) { setFixture(value); setPly(value.initialPly); }
    }).catch(error => { if (error.name !== "AbortError") setLoadError("The replay service is unavailable. Start the API and try again."); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => { setCreator(readCreator()); setStorageReady(true); }, []);
  useEffect(() => {
    if (!storageReady) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(creator)); } catch { setStorageError(true); }
  }, [creator, storageReady]);
  useEffect(() => {
    if (!fixture) return;
    try { localStorage.setItem(TIMELINE_KEY, JSON.stringify({ gameId: fixture.currentGameId, ply: visibleFrame ? ply : -1, perspective, asOf })); } catch { setStorageError(true); }
  }, [fixture, visibleFrame, ply, perspective, asOf]);
  useEffect(() => {
    if (!fixture) return;
    const controller = new AbortController();
    setContextError(null);
    const query = new URLSearchParams({ gameId: fixture.currentGameId, ply: String(ply), asOf, perspective });
    const read = async (path: string) => {
      const response = await fetch(`/api/${path}?${query}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Replay returned ${response.status}`);
      return response.json();
    };
    Promise.all([read("replay"), read("context")]).then(([nextFrame, nextContext]: [ReplayFrame, ContextResponse]) => {
      if (!controller.signal.aborted) { setFrame(nextFrame); setContext(nextContext); }
    }).catch(error => { if (error.name !== "AbortError") setContextError("The replay position is temporarily unavailable. Try again."); });
    return () => controller.abort();
  }, [fixture, ply, asOf, perspective, reload]);
  useEffect(() => {
    if (!playing || !visibleFrame || !fixture) return;
    if (ply >= maximum) { setPlaying(false); return; }
    const timer = setTimeout(() => setPly(p => Math.min(p + 1, maximum)), Math.max(150, fixture.stepMs / speed));
    return () => clearTimeout(timer);
  }, [playing, ply, speed, visibleFrame, fixture, maximum]);
  useEffect(() => {
    if (!fixture || !visibleContext) return;
    const controller = new AbortController();
    const wanted = [...visibleContext.matches.map(match => match.gameId), ...(selection ? [selection.match.gameId] : [])];
    const query = new URLSearchParams({ gameId: fixture.currentGameId, ply: String(ply), asOf, perspective });
    for (const id of new Set(wanted)) {
      const key = `${fixture.currentGameId}|${asOf}|${perspective}|${id}`;
      fetch(`/api/games/${encodeURIComponent(id)}?${query}`, { signal: controller.signal })
        .then(r => r.ok ? r.json() as Promise<Game> : Promise.reject(new Error("Historical game unavailable")))
        .then(past => { if (!controller.signal.aborted) setPastGames(games => ({ ...games, [key]: past })); })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [fixture, visibleContext, selection, ply, asOf, perspective]);
  useEffect(() => { moveListRef.current?.scrollTo({ left: moveListRef.current.scrollWidth, behavior: "smooth" }); }, [ply]);

  function seek(next: number) { setPly(Math.max(0, Math.min(maximum, next))); setPlaying(false); }
  function explore(match: Match, triggerPly: number) {
    if (!visibleContext) return;
    setSelection({ match: structuredClone(match), triggerPly, perspective, evidence: snapshotEvidence(match.evidenceIds, visibleContext.evidence) }); setHistoryPly(match.matchedPly);
  }
  function save(card: ContextCard) {
    if (!game || !visibleContext) return;
    const item = createSavedCard(card, timeline, visibleContext.evidence);
    setCreator(state => state.saved.some(existing => savedKey(existing) === savedKey(item)) ? state : { ...state, saved: [...state.saved, item] });
  }
  function edit(key: string, field: "title" | "body", text: string) {
    setCreator(state => ({ ...state, saved: state.saved.map(item => savedKey(item) === key ? { ...item, [field]: text } : item) }));
  }

  if (!fixture || !game) return <main className="loading-shell"><div className="brand"><span className="brand-mark">♞</span> continuum</div><h1>{loadError ? "Let’s reconnect the board." : "Setting the board…"}</h1><p>{loadError || "Loading the replay and its historical context."}</p>{loadError && <button className="primary-button" onClick={() => setReload(r => r + 1)}>Try again</button>}<span className="fixture-label">Local synthetic demonstration</span></main>;

  return <div className="app-shell">
    <aside className="rail" aria-label="Workspace navigation"><a href="/" className="rail-logo" aria-label="Continuum home">♞</a>{([["context", "Replay desk", "▦"], ["history", "Historical games", "◷"], ["creator", "Creator desk", "✎"]] as const).map(([t, label, icon]) => <button key={t} className={`rail-item ${tab === t ? "active" : ""}`} title={label} aria-label={label} aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>{icon}</button>)}<div className="rail-bottom">C<span>LOCAL</span></div></aside>
    <div className="workspace">
      <header className="topbar"><a href="/" className="brand">continuum<span>CHESS IN CONTEXT</span></a><div className="topbar-actions"><a href="/championship">World Championship</a><span className="fixture-label">Synthetic demo</span><button className="subtle-button" onClick={() => setTab("creator")}>Creator desk <span className="count">{creator.saved.length}</span></button></div></header>
      <main>
        <section className="event-header"><div><div className="breadcrumb">REPLAY COLLECTION <span>/</span> OPENING CONNECTIONS</div><h1>Every position has a story.</h1><p>Follow the game. Discover what came before.</p></div><div className="view-select"><label htmlFor="view-level">Your view</label><select id="view-level" value={level} onChange={e => setLevel(e.target.value as ViewLevel)}><option value="simple">Simple</option><option value="standard">Standard</option><option value="deep">Deep</option></select></div></section>
        <div className="demo-notice"><span>DEMO CORPUS</span> All players, games, and team connections here are fictional. This replay demonstrates the experience, not a real event.</div>
        <div className="desk-grid">
          <section className="board-column" aria-label="Main replay board">
            <div className="game-heading"><div><span className="eyebrow">{fixture.event.name}</span><h2>{game.white.name} <span>vs</span> {game.black.name}</h2></div><div className="replay-badge">↺ Replay</div></div>
            <div className="player-strip"><div className="avatar dark-avatar">{game.black.name.split(" ").map(s => s[0]).join("")}</div><div><strong>{game.black.name}</strong><span>Black pieces</span></div><span className={`turn-label ${position?.fen.split(" ")[1] === "b" ? "on-turn" : ""}`}>{position?.fen.split(" ")[1] === "b" ? "To move" : ""}</span></div>
            {position ? <Board fen={position.fen} lastMove={position.uci} flipped={flipped} /> : <div className="board-loading" role="status" style={{ aspectRatio: "1", display: "grid", placeItems: "center" }}>Loading position…</div>}
            <div className="player-strip bottom-player"><div className="avatar light-avatar">{game.white.name.split(" ").map(s => s[0]).join("")}</div><div><strong>{game.white.name}</strong><span>White pieces</span></div><span className={`turn-label ${position?.fen.split(" ")[1] === "w" ? "on-turn" : ""}`}>{position?.fen.split(" ")[1] === "w" ? "To move" : ""}</span></div>
            <div className="replay-controls"><div className="transport"><button onClick={() => seek(0)} disabled={!ply} aria-label="Go to start">Ⅰ‹</button><button onClick={() => seek(ply - 1)} disabled={!ply} aria-label="Previous move">‹</button><button className="play-button" aria-label={playing ? "Pause replay" : "Play replay"} onClick={() => { if (ply === maximum) setPly(0); setPlaying(p => !p); }}>{playing ? "Ⅱ" : "▶"}</button><button onClick={() => seek(ply + 1)} disabled={ply === maximum} aria-label="Next move">›</button><button onClick={() => seek(maximum)} disabled={ply === maximum} aria-label="Go to end">›Ⅰ</button></div><div className="transport-options"><label className="sr-only" htmlFor="speed">Replay speed</label><select id="speed" value={speed} onChange={e => setSpeed(Number(e.target.value))}><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select><button className="subtle-button" onClick={() => setFlipped(f => !f)}>Flip board</button></div></div>
            <div className="scrubber"><input type="range" min={0} max={maximum} value={ply} onChange={e => seek(Number(e.target.value))} aria-label="Replay position" /><div><span>{ply === 0 ? "Starting position" : `${moveLabel(ply)} ${position?.san ?? "…"}`}</span><span>{ply} / {maximum} plies · Synthetic timing</span></div></div>
            <div className="move-list" ref={moveListRef} aria-label="Moves played">{ply === 0 ? <span className="muted">The first move is still to come.</span> : game.positions.slice(1, ply + 1).map(p => <button className={p.ply === ply ? "current-move" : ""} key={p.ply} onClick={() => seek(p.ply)} aria-label={`Go to ${moveLabel(p.ply)} ${p.san}`}><span>{moveLabel(p.ply)}</span>{p.san}</button>)}</div>
            {visibleFrame?.complete && <div className="result-banner">Replay complete <strong>{game.result === "*" ? "Unfinished fixture" : game.result}</strong></div>}
            {level === "deep" && position && <details className="position-details"><summary>Position details</summary><code>{position.fen}</code><p>Position key <code>{position.key}</code></p></details>}
          </section>
          <section className="insight-column" aria-label="Position intelligence">
            <div className="insight-heading"><div><span className="eyebrow">BEYOND THE BOARD</span><h2>Position intelligence</h2></div><span className="context-ply">{moveLabel(ply)} {position?.san}</span></div>
            <div className="tabs" role="tablist" aria-label="Intelligence views">{(["context", "history", "creator"] as const).map(t => <button key={t} role="tab" aria-selected={tab === t} aria-controls={`${t}-panel`} id={`${t}-tab`} className={tab === t ? "selected" : ""} onClick={() => setTab(t)}>{t === "context" ? "The story" : t === "history" ? "History" : "Creator desk"}{t === "creator" && creator.saved.length > 0 && <span>{creator.saved.length}</span>}</button>)}</div>
            <div className="cutoff-row"><span>Games before <strong>{asOf}</strong></span><label><span className="sr-only">Historical perspective</span><select value={perspective} onChange={e => { setPerspective(e.target.value as Perspective); setSelection(null); }}><option value="as_known_then">As known then</option><option value="retrospective">Retrospective</option></select></label></div>
            {perspective === "retrospective" && <p className="perspective-note">Later-reported connections may appear. Game statistics still use the displayed cutoff.</p>}
            <div role="tabpanel" id={`${tab}-panel`} aria-labelledby={`${tab}-tab`}>
              {tab !== "creator" && contextError && <div className="empty-state"><h3>Context is taking a break</h3><p>{contextError}</p><button className="text-button" onClick={() => setReload(r => r + 1)}>Retry</button></div>}
              {tab !== "creator" && !contextError && !visibleContext && <div className="context-loading" role="status"><div className="loading-line" /><div className="loading-line short" /><p>Finding the story in this position…</p></div>}
              {tab === "context" && visibleContext && <>
                <div className="section-caption"><span>{visibleContext.cards.length ? "Worth a closer look" : "Following the opening"}</span><span>{visibleContext.cards.length} insights</span></div>
                <div className="context-cards">{visibleContext.cards.map(card => <Card key={card.id} card={card} evidence={visibleContext.evidence} saved={visibleSaved.some(item => item.card.id === card.id)} onSave={() => save(card)} onExplore={() => card.match && explore(card.match, card.triggerPly)} />)}</div>
                {!visibleContext.cards.length && <div className="empty-state"><span className="empty-symbol">♘</span><h3>The story is still unfolding.</h3><p>Continue the replay to discover historical positions and connections. We’ll only surface what the evidence supports.</p></div>}
                {level !== "simple" && <div className="signal-box"><span className="signal-icon">◈</span><div><strong>Unexpected for this player?</strong><p>{visibleContext.playerSurprise.label}</p></div><span className="neutral-tag">Limited data</span></div>}
              </>}
              {tab === "history" && visibleContext && <><div className="section-caption"><span>Previously in this position</span><span>{visibleContext.sampleSize} games</span></div>{visibleContext.matches.length ? visibleContext.matches.map(match => { const past = pastGames[historyKey(match.gameId)]; if (!past) return <div className="history-game loading-game" key={`${match.gameId}-${match.matchedPly}`} role="status">Loading game…</div>; return <button className="history-game" key={`${match.gameId}-${match.matchedPly}`} onClick={() => explore(match, ply)}><span className="match-type">{match.type === "transposition" ? "Different move order" : "Exact position"}</span><strong>{past.white.name} <span>vs</span> {past.black.name}</strong><span>{past.date} · {past.result} · Explore game</span></button>; }) : <div className="empty-state"><h3>No matching games.</h3><p>No eligible games in this small fixture corpus reached the current position.</p></div>}<MoveDistribution context={visibleContext} /></>}
              {tab === "creator" && <div className="creator-desk"><div className="section-caption"><span>Your editorial queue</span><span>Saved on this device</span></div><p className="creator-intro">Save a story, make it yours, then select it for your overlay. Evidence stays attached.</p>{storageError && <p className="error-note">Browser storage is unavailable. Changes last only for this session.</p>}{!visibleSaved.length && <div className="empty-state"><span className="empty-symbol">✎</span><h3>Start with a story worth telling.</h3><p>Save a card from The story tab to prepare your commentary. Cards ahead of this replay position stay hidden.</p><button className="text-button" onClick={() => setTab("context")}>Explore the story</button></div>}{visibleSaved.map(item => { const key = savedKey(item), selected = creator.publishedKey === key; return <div className="editor-card" key={key}><div className="card-top"><span className="eyebrow">Creator wording</span><span className="neutral-tag">{selected ? "Selected" : "Draft"}</span></div><label>Headline<input value={item.title} maxLength={160} onChange={e => edit(key, "title", e.target.value)} /></label><label>Commentary<textarea rows={3} maxLength={800} value={item.body} onChange={e => edit(key, "body", e.target.value)} /></label><div className="card-actions"><button className="primary-button" disabled={!item.title.trim() || !item.body.trim()} onClick={() => setCreator(s => ({ ...s, publishedKey: s.publishedKey === key ? null : key }))}>{selected ? "Withdraw from overlay" : "Select for overlay"}</button><button className="text-button muted" onClick={() => setCreator(s => ({ publishedKey: s.publishedKey === key ? null : s.publishedKey, saved: s.saved.filter(c => savedKey(c) !== key) }))}>Remove</button></div><EvidenceDetails ids={item.card.evidenceIds} evidence={item.evidence} saved /></div>; })}<div className="overlay-preview"><div className="section-caption"><span>Overlay preview</span><a href="/overlay" target="_blank" rel="noreferrer">Open preview</a></div>{published ? <OverlayCard item={published} /> : <div className="overlay-empty">Nothing selected. Your audience sees no card.</div>}<p className="footnote">Local browser preview only. Production OBS publishing arrives in a later milestone.</p></div></div>}
            </div>
            {historicalGame && selection && <section className="comparison" aria-label="Historical game comparison"><div className="comparison-top"><span className="eyebrow">THEN AND NOW</span><button className="text-button" onClick={() => setSelection(null)}>Return to replay</button></div><h3>{historicalGame.white.name} <span>vs</span> {historicalGame.black.name}</h3><p className="comparison-meta">{historicalGame.date} · {selection.match.type === "transposition" ? "Same position, different move order" : "Exact position match"}</p><Board fen={historicalGame.positions[historyPly].fen} lastMove={historicalGame.positions[historyPly].uci} small /><div className="comparison-controls"><button className="subtle-button" onClick={() => setHistoryPly(p => Math.max(0, p - 1))} disabled={historyPly === 0} aria-label="Previous historical move">‹ Previous</button><strong>{moveLabel(historyPly)} {historicalGame.positions[historyPly].san}</strong><button className="subtle-button" onClick={() => setHistoryPly(p => Math.min(historicalGame.positions.length - 1, p + 1))} disabled={historyPly === historicalGame.positions.length - 1} aria-label="Next historical move">Next ›</button></div><div className="comparison-note" role="status">{split?.kind === "diverged" ? <p>The lines split at <strong>{moveLabel(split.currentPly)} {split.currentSan}</strong> in this game; the earlier game played <strong>{moveLabel(split.historicalPly)} {split.historicalSan}</strong>. <button className="text-button" onClick={() => setHistoryPly(split.historicalPly)}>Show on mini-board</button></p> : split?.kind === "following" ? <p>This game has repeated the earlier game&apos;s next {split.moves === 1 ? "move" : `${split.moves} moves`} so far.</p> : split?.kind === "historical_ended" ? <p>The earlier game&apos;s record ends at {moveLabel(split.historicalPly)}; there is nothing further to compare.</p> : <p>This game has not moved past the shared position yet.</p>}<p>The main replay stays independent.</p></div>{level === "deep" && <div className="line-comparison"><p><strong>Current game</strong> {game.positions.slice(1, ply + 1).map(p => p.san).join(" ")}</p><p><strong>Historical game</strong> {historicalGame.positions.slice(1, historyPly + 1).map(p => p.san).join(" ")}</p></div>}<EvidenceDetails ids={selection.match.evidenceIds} evidence={selection.evidence} /></section>}
            <div className="coverage-note"><span>ⓘ</span><p>{visibleContext?.coverage || fixture.coverage} <button className="text-button" onClick={() => setLevel("deep")}>Inspect the details</button></p></div>
          </section>
        </div>
        <footer><span>continuum <span className="footer-dot">·</span> Every move, in context.</span><span>Fixture prototype <span className="footer-dot">·</span> No live feed connected</span></footer>
      </main>
    </div>
  </div>;
}

function MoveDistribution({ context }: { context: ContextResponse }) {
  return <section className="distribution"><h3>What came next</h3><p>Historical frequency, not engine quality.</p>{context.nextMoves.length ? context.nextMoves.map(move => <div className="distribution-row" key={move.uci}><strong>{move.san}</strong><div className="distribution-bar"><span style={{ width: `${context.sampleSize ? Math.min(100, move.games / context.sampleSize * 100) : 0}%` }} /></div><span>{move.games} {move.games === 1 ? "game" : "games"}</span></div>) : <p className="muted">No recorded continuation at this cutoff.</p>}</section>;
}

function OverlayCard({ item }: { item: SavedCard }) {
  return <div className="overlay-card"><span className="eyebrow">CONTINUUM · CREATOR COMMENTARY</span><h3>{item.title}</h3><p>{item.body}</p><small>Fictional demonstration · {item.card.evidenceIds.length} evidence {item.card.evidenceIds.length === 1 ? "record" : "records"}</small><EvidenceDetails ids={item.card.evidenceIds} evidence={item.evidence} saved /></div>;
}
