'use client';
// Side panel of the universe: search, the selected opening (board, moves, routes, practice,
// historic story) and, with nothing selected, families, landmarks and junctions.
import {useState} from 'react';
import {RouteComparison,type RouteHighlight} from './RouteComparison';
import {ContinuationBoard,type ContinuationPreview} from './ContinuationBoard';
import {Board} from '../Board';
import type {HistoricStory} from '../../lib/opening-types';
import {notation,type SearchResult,type UniverseData,type UniverseModel} from './model';

export type Selection={kind:'node';node:number}|{kind:'family';family:number}|null;
export type Perspective='all'|'white'|'black';
type Props={data:UniverseData;model:UniverseModel;colors:string[];selection:Selection;perspective:Perspective;query:string;results:SearchResult;
 onContinuationPreview:(value:ContinuationPreview)=>void;onRouteHighlight:(value:RouteHighlight|null)=>void;onQuery:(q:string)=>void;onSelect:(s:Selection,fly?:boolean)=>void;onPreview:(family:number)=>void;onReplay:(story:HistoricStory)=>void};

const sideLabel=(side:'w'|'b')=>side==='w'?"White's opening":"Black's opening";
const fenOf=(key:string)=>`${key} 0 1`;

export function Inspector({data,model,colors,selection,perspective,query,results,onQuery,onSelect,onPreview,onReplay,onRouteHighlight,onContinuationPreview}:Props){
 const [showAll,setShowAll]=useState(false),[compare,setCompare]=useState(false);
 const title=(i:number)=>i===0?'Starting position':model.names(i)[0]??`${data.nodes.family[i]>=0?data.families[data.nodes.family[i]].name:'Opening'} · unnamed position`;
 const nodeButton=(i:number,extra?:string)=><button key={i} className="universe-row" onClick={()=>onSelect({kind:'node',node:i},true)}>
  <i style={{background:data.nodes.family[i]>=0?colors[data.nodes.family[i]]:'#d9d2bf'}}/><span className="row-main"><strong>{title(i)}</strong><code>{notation(model.path(i))||'Starting position'}</code></span><span className="row-meta">{extra??(data.nodes.name[i]>=0?data.ecos[data.nodes.name[i]]:'')}</span></button>;
 const familyButton=(fi:number)=>{const f=data.families[fi],other=perspective!=='all'&&f.side!==(perspective==='white'?'w':'b');return <button key={f.name} className={`universe-row family-row${other?' other-side':''}`} onClick={()=>onSelect({kind:'family',family:fi},true)} onPointerEnter={()=>onPreview(fi)} onPointerLeave={()=>onPreview(-1)} onFocus={()=>onPreview(fi)} onBlur={()=>onPreview(-1)}>
  <i style={{background:colors[fi]}}/><span className="row-main"><strong>{f.name}</strong></span><span className="row-meta">{f.lines}</span></button>;};

 let body:React.ReactNode;
 if(results.kind!=='empty'){
  if(results.kind==='moves'){const complete=results.matched===results.requested;
   body=<section aria-label="Search results"><h3>{complete?'This move order':'As far as the catalog goes'}</h3>{nodeButton(results.node,`${results.matched} ${results.matched===1?'move':'moves'}`)}
    {!complete&&<p className="universe-note">No catalogued line continues after {results.matched} of your {results.requested} moves.</p>}</section>;}
  else if(results.kind==='moves-anywhere')body=<section aria-label="Search results"><h3>Lines that play {results.moves.join(' ')} · {results.nodes.length}{results.nodes.length>=60?'+':''}</h3>{results.nodes.length?results.nodes.map(i=>nodeButton(i)):<p className="universe-note">No catalogued line plays these moves.</p>}</section>;
  else body=<section aria-label="Search results">{results.families.length>0&&<><h3>Families · {results.families.length}</h3>{results.families.map(familyButton)}</>}
   <h3>Openings · {results.nodes.length}{results.nodes.length>=60?'+':''}</h3>{results.nodes.length?results.nodes.map(i=>nodeButton(i)):<p className="universe-note">No opening name or ECO code matches “{query}”. Try moves, e.g. e4 c5.</p>}</section>;
 }else if(selection?.kind==='node'){
  const i=selection.node,names=model.names(i),fam=data.nodes.family[i]>=0?data.families[data.nodes.family[i]]:null,story=data.landmarks.find(l=>l.node===i)?.story;
  const below=model.namedBelow(i),routes=model.routesInto(i),eco=data.nodes.name[i]>=0?data.ecos[data.nodes.name[i]]:'';
  // A "try it" moment starts you as the side to move, so you play the key move yourself.
  const side=story?data.nodes.key[i].split(' ')[1]:perspective==='black'?'b':perspective==='white'?'w':'';
  const play=`/play?${new URLSearchParams({fen:fenOf(data.nodes.key[i]),title:story?.title??names[0]??'Explore your continuation',side})}`;
  body=<article className="universe-inspector" aria-label="Selected opening">
   <div className="inspector-top"><span className="inspector-eyebrow">{fam?`${fam.name.toUpperCase()} · ${sideLabel(fam.side)} (approximate)`:'THE START'}</span><button className="close-preview" aria-label="Clear selection" onClick={()=>onSelect(null)}>×</button></div>
   <h2>{story?.title??title(i)}</h2>{names.length>1&&<p className="universe-aka">Also: {names.slice(1).join(' · ')}</p>}{eco&&<p className="universe-eco">ECO {eco}</p>}
   <code className="universe-moves">{notation(model.path(i))||'Starting position'}</code>
   <ContinuationBoard node={i} data={data} model={model} flipped={perspective==='black'} onPreview={onContinuationPreview} onSelect={node=>onSelect({kind:'node',node},true)}/>
   <a className="universe-primary" target="_blank" rel="noopener noreferrer" href={play}>Play from here ↗</a><p className="universe-note">Opens a playing tab · your universe stays here</p>
   {story&&(story.kind==='trap'
    ?<section className="gold-story trap-story" aria-label="Opening trap"><span>⚑ OPENING TRAP</span><h3>{story.title}</h3><p>{story.description}</p><p className="continuation-hidden">The answer is hidden. Try your move first.</p><button onClick={()=>onReplay(story)}>Reveal the trap</button><a href={story.source} target="_blank" rel="noreferrer">Source</a></section>
    :<section className="gold-story" aria-label="Historic story"><span>✦ HISTORIC POSITION · {story.year}</span><h3>{story.title}</h3><p>{story.players}{story.place?<><br/>{story.place}</>:null}</p><p>{story.description}</p><p className="continuation-hidden">The original continuation is hidden. Try your own move first.</p><button onClick={()=>onReplay(story)}>Reveal original game</button><a href={story.source} target="_blank" rel="noreferrer">Historical source</a></section>)}
   {data.storage.backend==='relate'&&<><button className="universe-primary" aria-expanded={compare} onClick={()=>setCompare(v=>!v)}>{compare?'Close route comparison':'Other ways to reach here'}</button>{compare&&<RouteComparison fen={fenOf(data.nodes.key[i])} flipped={perspective==='black'} onHighlight={onRouteHighlight}/>}</>}
   {data.storage.backend!=='relate'&&routes.length>1&&<section aria-label="Move orders"><h3>Reached by {routes.length} move orders</h3>{routes.map(r=><code key={r.join(' ')} className="universe-route">{notation(r)}</code>)}</section>}
   <section aria-label="Continuations"><h3>{below.length} named {below.length===1?'line continues':'lines continue'} from here</h3>{(showAll?below:below.slice(0,40)).map(n=>nodeButton(n))}{below.length>40&&<button className="text-link" onClick={()=>setShowAll(v=>!v)}>{showAll?'Show fewer':`Show all ${below.length}`}</button>}</section>
   <p className="universe-source">Opening names: <a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noreferrer">Lichess chess-openings · CC0</a>. Same pieces, side to move, castling and legal en passant; move counters ignored.</p>
  </article>;
 }else if(selection?.kind==='family'){
  const f=data.families[selection.family],members:number[]=[];for(let i=0;i<model.N;i++)if(data.nodes.family[i]===selection.family&&data.nodes.name[i]>=0)members.push(i);
  members.sort((a,b)=>data.nodes.depth[a]-data.nodes.depth[b]||(title(a)<title(b)?-1:1));
  body=<article className="universe-inspector" aria-label="Selected family">
   <div className="inspector-top"><span className="inspector-eyebrow">OPENING FAMILY · {sideLabel(f.side)} (approximate)</span><button className="close-preview" aria-label="Clear selection" onClick={()=>onSelect(null)}>×</button></div>
   <h2>{f.name}</h2><p className="universe-eco">{f.lines} named lines · starts {notation(model.path(f.root))}</p>
   <Board fen={fenOf(data.nodes.key[f.root])} small flipped={perspective==='black'}/>
   <button className="universe-primary" onClick={()=>onSelect({kind:'node',node:f.root},true)}>Light up its first position</button>
   <section aria-label="Lines in this family"><h3>Lines in this family</h3>{(showAll?members:members.slice(0,60)).map(n=>nodeButton(n))}{members.length>60&&<button className="text-link" onClick={()=>setShowAll(v=>!v)}>{showAll?'Show fewer':`Show all ${members.length}`}</button>}</section>
  </article>;
 }else{
  const junctions=model.junctions(),games=data.landmarks.filter(l=>l.story.kind!=='trap').sort((a,b)=>a.story.year.localeCompare(b.story.year)||a.title.localeCompare(b.title)),traps=data.landmarks.filter(l=>l.story.kind==='trap');
  body=<>
   <section aria-label="Opening families"><h3>Families · {data.families.length}</h3><div className="universe-list">{data.families.map((_,fi)=>familyButton(fi))}</div></section>
   <section aria-label="Try these"><h3>✦ Famous games · {games.length}</h3>{games.map(l=><button key={l.story.id} className="universe-row" onClick={()=>onSelect({kind:'node',node:l.node},true)}><i className="gold-dot"/><span className="row-main"><strong>{l.title}</strong><code>{l.story.players} · {l.story.year}</code></span></button>)}
    <h3>⚑ Opening traps · {traps.length}</h3>{traps.map(l=><button key={l.story.id} className="universe-row" onClick={()=>onSelect({kind:'node',node:l.node},true)}><i className="trap-dot"/><span className="row-main"><strong>{l.title}</strong><code>{data.nodes.family[l.node]>=0?data.families[data.nodes.family[l.node]].name:'Opening'} · {data.nodes.key[l.node].split(' ')[1]==='w'?'White':'Black'} to move</code></span></button>)}
   </section>
   <section aria-label="Junctions">
    <h3>Junctions · {junctions.length}</h3><p className="universe-note">Positions reached by more than one move order.</p>{junctions.slice(0,12).map(i=>nodeButton(i,`${model.routesInto(i).length} routes`))}</section>
   <p className="universe-source">Data: {data.storage.backend==='neo4j'?'Neo4j graph':data.storage.backend==='relate'?'Relate embedded graph':'offline catalog preview'} · names from <a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noreferrer">Lichess chess-openings (CC0)</a>, plus {games.length} famous games and {traps.length} opening traps, each linked to its source. Opening theory, not a database of every game played.</p>
  </>;
 }
 return <aside className="universe-panel" aria-label="Opening explorer panel">
  <h2 className="universe-title">All {data.totals.namedLines.toLocaleString()} openings</h2>
  <p className="universe-counts">{data.totals.positions.toLocaleString()} positions · {data.totals.moves.toLocaleString()} moves · {data.totals.families} families</p>
  {perspective!=='all'&&<p className="universe-perspective" role="status">Lighting up openings defined by {perspective==='white'?"White's":"Black's"} moves (approximate: by name and move order).</p>}
  <input aria-label="Search openings" placeholder="Name, ECO or moves (e4 c5 Nf3)…" value={query} onChange={e=>onQuery(e.target.value)}/>
  <div className="universe-body">{body}</div>
 </aside>;
}
