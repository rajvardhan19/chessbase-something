'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {HistoricReplay} from '../components/PlayPosition';
import type {HistoricStory} from '../lib/opening-types';
import {PositionGlyph} from '../components/PositionGlyph';
import {Board} from '../components/Board';
import type {ConnectionGraph} from '../lib/opening-types';
import './explore.css';
import {UniverseView,type OpenTarget} from '../components/UniverseView';
type Atlas={coverage:{totalLines:number;namedLines:number;matchedLines:number;page:number;pages:number;overview:boolean;families:string[];featured?:string[];search?:string};storage:{backend:string;revision:string};repertoireSides:Record<string,'white'|'black'>;annotations:Record<string,{names:string[];stories:HistoricStory[]}>;graph:ConnectionGraph;collection:string;players:{id:string;name:string;games:string[]}[];encounters:{from:string;to:string;games:{id:string;name:string;source:string;date:string;issues:string[];collection:string}[]}[]};
const colors=['#c5cbd0','#c1ac89','#dca963','#91a8ae'];
const starts=['e4','d4','Nf3','c4'];
const clean=(s:string)=>s.replace('Gukesh D','Gukesh Dommaraju').replace('Ding, Liren','Ding Liren').replace('Sindarov, Javokhir','Javokhir Sindarov');
const notation=(moves:string[])=>moves.map((m,i)=>`${i%2===0?`${Math.floor(i/2)+1}. `:''}${m}`).join(' ');
export default function Explore(){
 const [data,setData]=useState<Atlas|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [catalogQuery,setCatalogQuery]=useState(''),[family,setFamily]=useState(''),[page,setPage]=useState(0),[loading,setLoading]=useState(false);
 const [hovered,setHovered]=useState('');
 const [selected,setSelected]=useState(''),[repertoire,setRepertoire]=useState<'all'|'white'|'black'>('all');
 const [depth,setDepth]=useState(40),[branch,setBranch]=useState('all'),[spotlight,setSpotlight]=useState(false),[routeId,setRouteId]=useState('');
 const [rotation,setRotation]=useState({yaw:-.22,pitch:.3}),[zoom,setZoom]=useState(1),[showHelp,setShowHelp]=useState(false),[camera,setCamera]=useState({x:0,y:0});
 const [discover,setDiscover]=useState(false),[replay,setReplay]=useState<HistoricStory|null>(null),[search,setSearch]=useState('');
 const flight=useRef<number|null>(null);
 // Whole universe (every opening on one canvas) is the landing view; the detailed map shows a page of routes.
 const [view,setView]=useState<'universe'|'map'>('universe'),[focusKey,setFocusKey]=useState('');
 const pendingSelection=useRef('');
 useEffect(()=>{const h=new URLSearchParams(location.hash.slice(1)),fam=h.get('family')??'',moves=h.get('moves')??'',position=h.get('position')??'';
  if(h.get('view')==='map'||fam||moves){setView('map');setFamily(fam);setCatalogQuery(fam?'':moves);pendingSelection.current=position;}else if(position)setFocusKey(position);},[]);
 useEffect(()=>()=>{if(flight.current!==null)cancelAnimationFrame(flight.current);},[]);
 function stopFlight(){if(flight.current!==null){cancelAnimationFrame(flight.current);flight.current=null;}}
 const drag=useRef<{x:number;y:number;yaw:number;pitch:number;pan:boolean;cameraX:number;cameraY:number;moved:boolean;nodeId:string|null}|null>(null);
 useEffect(()=>{const c=new AbortController();setLoading(true);const timer=setTimeout(()=>{fetch('/api/explore?'+new URLSearchParams({q:catalogQuery,family,page:String(page)}),{signal:c.signal}).then(async r=>{if(!r.ok)throw new Error((await r.json()).detail);return r.json() as Promise<Atlas>;}).then(d=>{setData(d);setDepth(d.graph.maxPly);const want=pendingSelection.current;pendingSelection.current='';setSelected(want&&d.graph.nodes.some(n=>n.id===want)?want:'');setRouteId('');setError('');setLoading(false);}).catch(e=>{if(e.name!=='AbortError'){setError(e.message);setLoading(false);}});},250);return()=>{clearTimeout(timer);c.abort();};},[retry,catalogQuery,family,page]);
 const graph=data?.graph;
 const allowedGames=useMemo(()=>new Set(graph?.games.filter(g=>(branch==='all'||g.positions[1]?.san===branch)).map(g=>g.id)),[graph,branch,repertoire,data]);
 const nodes=useMemo(()=>graph?.nodes.filter(n=>n.depth<=depth&&n.games.some(g=>allowedGames.has(g)))??[],[graph,depth,allowedGames]);
 const nodeIds=useMemo(()=>new Set(nodes.map(n=>n.id)),[nodes]);
 const edges=useMemo(()=>graph?.edges.filter(e=>nodeIds.has(e.from)&&nodeIds.has(e.to)&&e.games.some(g=>allowedGames.has(g)))??[],[graph,nodeIds,allowedGames]);
 const current=nodes.find(n=>n.id===selected);
 useEffect(()=>{function escape(e:KeyboardEvent){if(e.key==='Escape'){setSelected('');setDiscover(false);setSearch('');}}window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[]);
 const annotation=current?data?.annotations[current.id]:undefined;
 const landmarks=Object.entries(data?.annotations??{}).filter(([,a])=>a.stories.length);
 const namedNodes=Object.entries(data?.annotations??{}).filter(([id,a])=>a.names.some(n=>n.toLowerCase().includes(search.toLowerCase())));
 function visit(id:string){if(data?.annotations[id]?.stories.length)setRepertoire('all');setBranch('all');setDepth(graph?.maxPly??40);setSelected(id);setRouteId('');setSearch('');setDiscover(false);}
 const routes=current?.routes.filter(r=>allowedGames.has(r.gameId))??[];
 const uniqueRoutes=routes.filter((r,i)=>routes.findIndex(other=>other.moves.join(' ')===r.moves.join(' '))===i);
 const transpositions=nodes.filter(n=>new Set(n.routes.filter(r=>allowedGames.has(r.gameId)).map(r=>r.moves.join(' '))).size>1);
 const transposeIds=new Set(transpositions.map(n=>n.id));
 const game=graph?.games.find(g=>g.id===routeId);
 const routeNodes=new Set(game?.positions.slice(0,depth+1).map(p=>p.fen.split(' ').slice(0,4).join(' '))??[]);
 function project(p:{x:number;y:number;z:number}){const x=p.x*Math.cos(rotation.yaw)+p.z*Math.sin(rotation.yaw);const z=-p.x*Math.sin(rotation.yaw)+p.z*Math.cos(rotation.yaw);const y=p.y*Math.cos(rotation.pitch)-z*Math.sin(rotation.pitch);const zz=p.y*Math.sin(rotation.pitch)+z*Math.cos(rotation.pitch);const scale=1100/(1100+zz)*zoom;return{x:500+x*scale+camera.x,y:350+y*scale+camera.y,z:zz,scale};}
 const projected=new Map(nodes.map(n=>[n.id,project(n)]));
 const visibleLabels=new Set<string>();
 const labelBoxes:{x:number;y:number;width:number}[]=[];
 // Featured openings are always labelled; where a position has several names the featured one is shown.
 const featuredNames=new Set(data?.coverage.featured??[]);
 const preferredName=(names?:string[])=>names?.find(n=>featuredNames.has(n))??names?.[0];
 const isFeatured=(id:string)=>!!data?.annotations[id]?.names.some(n=>featuredNames.has(n));
 const labelPriority=(id:string)=>id===selected?100:isFeatured(id)?95:data?.annotations[id]?.stories.length?90:data?.annotations[id]?.names.length?70:transposeIds.has(id)?50:10;
 for(const n of [...nodes].sort((a,b)=>labelPriority(b.id)-labelPriority(a.id))){
  const a=data?.annotations[n.id],p=projected.get(n.id)!;
  if(!(a?.stories.length||a?.names.length||transposeIds.has(n.id)||n.id===selected||n.depth<=1))continue;
  const label=a?.stories[0]?.title??preferredName(a?.names)??(n.depth===0?'START':transposeIds.has(n.id)?'TRANSPOSITION':n.label);
  const box={x:p.x,y:p.y-24,width:label.length*6.8+16};
  if(n.id!==selected&&!isFeatured(n.id)&&labelBoxes.some(b=>Math.abs(b.y-box.y)<25&&Math.abs(b.x-box.x)<(b.width+box.width)/2))continue;
  visibleLabels.add(n.id);labelBoxes.push(box);
 }

 function pick(id:string){if(drag.current?.moved)return;setSelected(id);setRouteId('');}
 function focusNode(id:string){setSelected(id);setRouteId('');setDiscover(false);}
 function approach(){if(!current)return;stopFlight();const p=project(current),nextZoom=Math.min(4,Math.max(1.6,zoom*1.5)),ratio=nextZoom/zoom,target={x:-(p.x-500-camera.x)*ratio,y:-(p.y-350-camera.y)*ratio};
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setCamera(target);setZoom(nextZoom);return;}
  const start=performance.now(),origin={...camera},oldZoom=zoom;
  function frame(now:number){const t=Math.min(1,(now-start)/750),ease=t*t*(3-2*t);setZoom(oldZoom+(nextZoom-oldZoom)*ease);setCamera({x:origin.x+(target.x-origin.x)*ease,y:origin.y+(target.y-origin.y)*ease});if(t<1)flight.current=requestAnimationFrame(frame);else flight.current=null;}
  flight.current=requestAnimationFrame(frame);
 }
 function reset(){stopFlight();setRotation({yaw:-.22,pitch:.3});setZoom(1);setCamera({x:0,y:0});}
 // From the universe: a family opens its routes; a position opens the lines through its move order and selects it.
 function openFromUniverse(target:OpenTarget){
  reset();setSearch('');setBranch('all');setRepertoire('all');setRouteId('');setDiscover(false);
  setFamily(target.family??'');setCatalogQuery(target.family?'':target.moves??'');setPage(0);pendingSelection.current=target.position??'';setRetry(n=>n+1);setView('map');
  const hash=new URLSearchParams({view:'map',...(target.family?{family:target.family}:target.moves?{moves:target.moves}:{}),...(target.position?{position:target.position}:{})});
  history.replaceState(null,'','#'+hash.toString());
 }
 function switchView(next:'universe'|'map'){setView(next);setFocusKey('');history.replaceState(null,'',next==='map'?'#view=map':location.pathname);}
 function firstMoveColor(id:string){const n=graph?.nodes.find(n=>n.id===id);const first=n?.routes.find(r=>allowedGames.has(r.gameId))?.moves[0];return colors[Math.max(0,starts.indexOf(first??'e4'))];}
 return <div className="atlas-shell depth-shell">
  <header className="atlas-header"><a className="atlas-brand" href="/">Knightspace<span>OPENING UNIVERSE</span></a><div className="view-switch" role="group" aria-label="Explorer view"><button aria-pressed={view==='universe'} onClick={()=>switchView('universe')}>Whole universe</button><button aria-pressed={view==='map'} onClick={()=>switchView('map')}>Detailed map</button></div>{view==='map'&&<><div className="opening-search"><input aria-label="Find in visible routes" placeholder="Find in current view…" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<div className="opening-results">{namedNodes.length?namedNodes.slice(0,7).map(([id,a])=><button key={id} onClick={()=>visit(id)}>{a.names.join(' / ')}</button>):<p>No named position in this view. Search the full catalog below.</p>}</div>}</div><button className="discover-toggle" aria-expanded={discover} onClick={()=>setDiscover(v=>!v)}>✦ Discover</button></>}</header>
  {view==='universe'?<UniverseView onOpen={openFromUniverse} focusKey={focusKey}/>:error?<div className="atlas-error" role="alert"><h1>The map needs its game collection.</h1><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>Try again</button></div>:!data?<div className="atlas-error" role="status">Building the position space…</div>:<div className="atlas-workspace">
   <main className="atlas-stage">
    <section className="catalog-navigator" aria-label="Full opening catalog"><strong className="catalog-heading">Browse all {data.coverage.namedLines.toLocaleString()} opening lines</strong><p className="catalog-explanation">The detailed map shows {data.graph.games.length} {data.graph.games.length===1?'route':'routes'} at a time. Search by name, ECO code or moves, choose a family, or switch to Whole universe to see every line at once.</p><input aria-label="Search all openings" placeholder="Name, ECO or moves (e4 c5 Nf3)…" value={catalogQuery} onChange={e=>{setCatalogQuery(e.target.value);setPage(0);setBranch('all');}}/><select aria-label="Opening family" value={family} onChange={e=>{setFamily(e.target.value);setPage(0);setBranch('all');}}><option value="">All opening families</option>{data.coverage.families.map(f=><option key={f}>{f}</option>)}</select><div><button aria-label="Previous opening routes" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>←</button><span role="status">{loading?'Loading…':`${data.coverage.overview?'Overview · ':''}${data.graph.games.length} routes · ${data.coverage.matchedLines.toLocaleString()} matches · ${data.coverage.page+1}/${data.coverage.pages}`}</span><button aria-label="Next opening routes" disabled={data.coverage.page+1>=data.coverage.pages||loading} onClick={()=>setPage(data.coverage.page+1)}>→</button></div><details className="visible-route-directory"><summary>Opening routes in this view ({data.graph.games.length})</summary>{data.graph.games.map(g=><button key={g.id} onClick={()=>visit(g.positions.at(-1)!.fen.split(' ').slice(0,4).join(' '))}>{g.name}</button>)}</details></section>
    <div className="atlas-intro"><span className="atlas-kicker">EVERY MOVE OPENS ANOTHER WORLD.</span><h1>Step beyond the board.</h1><p>{data.coverage.namedLines.toLocaleString()} named opening lines · {nodes.length} visible positions · {transpositions.length} transpositions · {landmarks.length} historic landmarks</p></div>
    <div className="repertoire-controls" role="group" aria-label="Opening repertoire"><button aria-pressed={repertoire==='all'} onClick={()=>{setRepertoire('all');setSelected('');setRouteId('');}}>All openings</button><button aria-pressed={repertoire==='white'} onClick={()=>{setRepertoire('white');setSelected('');setRouteId('');}}>♔ White perspective</button><button aria-pressed={repertoire==='black'} onClick={()=>{setRepertoire('black');setSelected('');setRouteId('');}}>♚ Black perspective</button></div>
    <div className="branch-controls" role="group" aria-label="First move filter"><button aria-pressed={branch==='all'} onClick={()=>{setBranch('all');setRouteId('');}}>All paths</button>{starts.map((move,i)=><button style={{'--path-color':colors[i]} as React.CSSProperties} key={move} aria-pressed={branch===move} onClick={()=>{setBranch(move);setRouteId('');}}><i/>1.{move}</button>)}</div>
    {!nodes.length&&<p className="empty-shelf" role="status">No lines match these filters. Choose All paths or another opening family.</p>}
    <div className="space-canvas">
     <svg viewBox="0 0 1000 700" aria-label="Interactive 3D opening position map" role="group" onPointerDown={e=>{if(e.button!==0)return;stopFlight();drag.current={x:e.clientX,y:e.clientY,...rotation,pan:e.shiftKey,cameraX:camera.x,cameraY:camera.y,moved:false,nodeId:(e.target as Element).closest('[data-node]')?.getAttribute('data-node')??null};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{const d=drag.current;if(!d||e.buttons!==1)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>5)d.moved=true;if(d.moved){if(d.pan){const rect=e.currentTarget.getBoundingClientRect();const scale=1000/rect.width;setCamera({x:d.cameraX+dx*scale,y:d.cameraY+dy*scale});}else setRotation({yaw:d.yaw+dx*.006,pitch:Math.max(-1.2,Math.min(1.2,d.pitch+dy*.006))});}}} onPointerUp={e=>{const d=drag.current;if(d&&!d.moved){if(d.nodeId){pick(d.nodeId);}else{setSelected('');}}}} onWheel={e=>{stopFlight();setZoom(z=>Math.max(.45,Math.min(4,z*Math.exp(-e.deltaY*.001))));}}>
      <defs><radialGradient id="space-light"><stop stopColor="#283c59" stopOpacity=".45"/><stop offset="1" stopColor="#0b101b" stopOpacity="0"/></radialGradient><filter id="node-glow"><feGaussianBlur stdDeviation="4"/></filter></defs>
      <ellipse cx="500" cy="350" rx="490" ry="320" fill="url(#space-light)"/>
      <g aria-hidden="true" pointerEvents="none">{Array.from({length:100},(_,i)=>{const p=project({x:((i*137)%1600)-800,y:((i*193)%1200)-600,z:((i*211)%1200)-450});if(p.scale<=0||p.scale>8)return null;return <circle key={i} cx={p.x} cy={p.y} r={(i%5===0?1.1:.5)*p.scale} fill="#d4c8b0" opacity={.08+(i%4)*.04}/>;})}</g>
      <>
       {edges.map(e=>{const a=projected.get(e.from)!,b=projected.get(e.to)!;const chosen=routeId&&e.games.includes(routeId);return <line key={e.from+'>'+e.to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={chosen?'#f4d691':firstMoveColor(e.to)} strokeWidth={chosen?2.8:1.1} opacity={routeId?chosen?.95:.07:spotlight?.16:.35}/>;})}
       {[...nodes].sort((a,b)=>projected.get(b.id)!.z-projected.get(a.id)!.z).map(n=>{const p=projected.get(n.id)!;const junction=transposeIds.has(n.id),active=n.id===selected;const historic=data.annotations[n.id]?.stories[0];const named=preferredName(data.annotations[n.id]?.names);const r=(historic?12:named?8:junction?8:n.depth===0?9:3.7)*Math.max(.6,p.scale);return <g key={n.id} data-node={n.id} data-historic={historic?historic.id:undefined} role="button" onPointerEnter={()=>setHovered(n.id)} onPointerLeave={()=>setHovered('')} tabIndex={0} aria-label={`${historic?`Historic position: ${historic.title}. `:named?`${named}. `:''}${junction?'Transposition: ':''}${n.depth===0?'Starting position':`After ${Math.ceil(n.depth/2)}${n.depth%2?'.':'…'} ${n.label}`}, ${n.games.filter(g=>allowedGames.has(g)).length} paths`} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();focusNode(n.id);}}} transform={`translate(${p.x},${p.y})`} opacity={routeId&&!routeNodes.has(n.id)?.18:spotlight&&!junction&&!active?.2:1}>
        <title>{historic?`${historic.title} · ${historic.players} · ${historic.year}. ${historic.description}`:named??(junction?'Different move orders meet here.':n.label)}</title>{historic&&<><circle className="historic-aura" r={r+17} fill="#e8b65f" opacity=".2" filter="url(#node-glow)"/><circle r={r+9} fill="none" stroke="#e8b65f" opacity=".6"/></>}
        {(junction||active)&&<circle r={r+9} fill={active?'#f4d691':'#bf9bff'} opacity=".28" filter="url(#node-glow)"/>}
        {active&&<circle r={r+7} fill="none" stroke="#f4d691" strokeWidth="1.4"/>}
        <circle r={Math.max(r,14)} fill="transparent"/><circle r={r} fill={historic?'#dfb96b':active?'#f5e7c8':junction?'#b8abd9':firstMoveColor(n.id)} fillOpacity=".65" stroke={active?'#fff3d9':'#c3c8cc'} strokeWidth=".8"/>{(named||historic)&&(zoom>=1.3||active||hovered===n.id)&&<PositionGlyph fen={n.fen} size={Math.max(34,Math.min(70,40*p.scale))} gold={!!historic}/>}{historic&&<text y="4" textAnchor="middle" fill="#342718" fontSize="12">✦</text>}{visibleLabels.has(n.id)&&<text y={-r*1.8-12} textAnchor="middle" className="node-label">{historic?`✦ ${historic.title}`:named??(n.depth===0?'START':junction?'TRANSPOSITION':n.label)}</text>}
       </g>;})}
      </>
     </svg>
    </div>
    <div className="atlas-view-tools"><button aria-label="Zoom out" onClick={()=>setZoom(z=>Math.max(.45,z-.15))}>−</button><span>{Math.round(zoom*100)}%</span><button aria-label="Zoom in" onClick={()=>setZoom(z=>Math.min(4,z+.2))}>+</button><button onClick={reset}>Reset view</button><button aria-expanded={showHelp} onClick={()=>setShowHelp(v=>!v)}>How to explore</button></div>
    {showHelp&&<div className="atlas-help">Drag to orbit in 3D. Scroll or use +/− to move closer. Shift + drag to pan. Select a position, then use Move closer to approach it. Select a node to inspect it. Tab and Enter select nodes using the keyboard. White and Black choose board orientation and your playing side. Every opening contains moves by both sides. Search the full catalog or choose a family to travel beyond this bounded view. Transposition counts apply to routes loaded in this view. Spatial distance is for layout, not chess similarity.</div>}
    <div className="atlas-bottom"><><label>Path depth <input aria-label="Opening depth" type="range" min="4" max={graph?.maxPly??40} step="1" value={depth} onChange={e=>{setDepth(Number(e.target.value));setRouteId('');}}/><strong>{depth/2} moves</strong></label><button className={spotlight?'active':''} aria-pressed={spotlight} onClick={()=>setSpotlight(v=>!v)}>Highlight junctions</button></><span className="orbit-hint">DRAG TO ORBIT · SELECT TO EXPLORE</span></div>
   </main>
   {current&&<aside className="atlas-inspector" aria-label="Position preview"><button className="close-preview" aria-label="Close position preview" onClick={()=>setSelected('')}>×</button>
    <><div className="inspector-eyebrow">POSITION INSPECTOR</div>{current?<><h2>{annotation?.stories[0]?.title??annotation?.names[0]??(transposeIds.has(current.id)?'Different routes. Same position.':current.depth===0?'Where every game begins.':'One position in the opening.')}</h2><p className="inspector-lede">{uniqueRoutes.length} distinct move {uniqueRoutes.length===1?'order':'orders'} · {new Set(routes.map(r=>r.gameId)).size} paths in this view</p><Board fen={current.fen} small flipped={repertoire==='black'}/><button className="approach-position" onClick={approach}>Move closer to this position</button><a className="universe-primary play-from-node" target="_blank" rel="noopener noreferrer" href={`/play?${new URLSearchParams({fen:current.fen,title:annotation?.stories[0]?.title??annotation?.names[0]??'Explore your continuation',side:repertoire==='black'?'b':repertoire==='white'?'w':''}).toString()}`}>Play from here ↗</a><p className="new-tab-note">Opens a playing tab · your universe stays here</p><details className="position-details"><summary>Story, routes & sources</summary>{annotation?.stories.map(story=><article className="gold-story" key={story.id}><span>✦ HISTORIC POSITION · {story.year}</span><h3>{story.title}</h3><p>{story.players}<br/>{story.place}</p><p>{story.description}</p><p className="continuation-hidden">The original continuation is hidden. Try your own move first.</p><button onClick={()=>setReplay(story)}>Reveal original game</button><a href={story.source} target="_blank" rel="noreferrer">Historical source</a></article>)}<p className="identity-note">Same pieces, side to move, castling rights and legal en passant availability. Move counters are ignored.</p><h3>How they got here</h3><div className="route-list">{uniqueRoutes.map((r,i)=>{const g=graph!.games.find(g=>g.id===r.gameId)!;return <button key={r.gameId+':'+r.ply} aria-pressed={routeId===r.gameId} onClick={()=>setRouteId(routeId===r.gameId?'':r.gameId)}><span>ROUTE {i+1} · {g.name}</span><strong>{notation(r.moves)||'Starting position'}</strong><small>{g.id.startsWith('opening-')?'Opening catalog line':g.id.startsWith('route-')?'Illustrative legal move order':`${clean(g.white)} vs ${clean(g.black)}`}</small><em>{routeId===r.gameId?'Path highlighted':'Highlight this route'}</em></button>;})}</div><details className="atlas-evidence"><summary>Lines & sources</summary>{routes.map(r=>{const g=graph!.games.find(g=>g.id===r.gameId)!;return <p key={r.gameId+':'+r.ply}><a href={g.source} target="_blank" rel="noreferrer">{g.name}{g.date?` · ${g.date}`:''}</a><br/>{g.id.startsWith('opening-')?'Lichess opening names · CC0':g.id.startsWith('route-')?'Illustrative legal route; not an attributed game':`${clean(g.white)} vs ${clean(g.black)}`}</p>;})}</details></details></>:<div className="inspector-empty"><h2>Select a position.</h2><p>Choose a glowing junction to see different move orders meet at the same board.</p></div>}
</>
   </aside>}
   {discover&&<section className="discovery-panel" aria-label="Discover positions"><button className="close-preview" aria-label="Close discovery" onClick={()=>setDiscover(false)}>×</button>    <div className="gold-destinations"><h3>✦ Historic landmarks</h3>{landmarks.map(([id,a])=><button key={id} onClick={()=>visit(id)}>{a.stories[0].title}<span>{a.stories[0].year}</span></button>)}</div><div className="junction-shortcuts"><h3>Discover a junction</h3>{transpositions.length?transpositions.slice(0,20).map((n,i)=><button key={n.id} onClick={()=>focusNode(n.id)} aria-pressed={selected===n.id}>Junction {i+1}<span>After move {Math.ceil(n.depth/2)}</span></button>):<p>No distinct move orders meet within these filters. Try all paths or a deeper opening.</p>}</div>    <div className="atlas-coverage"><span>ABOUT THIS OPENING UNIVERSE</span><p className="graph-backend">Data source: {data.storage.backend==='neo4j'?'Neo4j graph':'Offline catalog preview'}</p><p>The complete pinned Lichess named-opening catalog, plus illustrative transposition routes and two historic landmarks. Each view loads at most 20 complete routes. Search names or ECO codes, choose a family, or browse pages. This is opening theory, not a database of every played game. Gold marks a sourced historical story; purple marks different move orders reaching the same exact position.</p><a href="https://github.com/lichess-org/chess-openings">Opening names: Lichess · CC0</a><p>Each historic story links its own source. No championship feed or account is required.</p></div>
   </section>}
  </div>}
 {replay&&<HistoricReplay key={replay.id} story={replay} onClose={()=>setReplay(null)}/>}
 </div>;
}
