'use client';
import {useEffect,useState} from 'react';
import {Board} from '../Board';
import {notation} from './model';
export type RouteHighlight={keys:string[];color:string;ply:number};
type Route={id:string;name:string;source:string;license:string;positions:{key:string;fen:string;uci:string;san:string;ply:number}[]};
type Result={target:string;routes:Route[];revision:string};
export function RouteComparison({fen,flipped,onHighlight}:{fen:string;flipped:boolean;onHighlight:(value:RouteHighlight|null)=>void}){
 const [data,setData]=useState<Result|null>(null),[error,setError]=useState(''),[pair,setPair]=useState([0,1]),[active,setActive]=useState(0),[ply,setPly]=useState(0),[attempt,setAttempt]=useState(0);
 useEffect(()=>{const controller=new AbortController();setData(null);setError('');onHighlight(null);
  fetch('/api/explore/routes?'+new URLSearchParams({fen}),{signal:controller.signal}).then(async r=>{const value=await r.json();if(!r.ok)throw new Error(value.detail);return value;}).then(value=>{setData(value);setPair([0,1]);setActive(0);setPly(0);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
  return()=>{controller.abort();onHighlight(null);};
 },[fen,attempt,onHighlight]);
 const route=data?.routes[pair[active]],color=active===0?'#79cfff':'#f3b96c';
 useEffect(()=>{if(route)onHighlight({keys:route.positions.map(p=>p.key),color,ply});},[route,color,ply,onHighlight]);
 if(error)return <section aria-label="Route comparison"><p role="alert">{error}</p><button onClick={()=>setAttempt(n=>n+1)}>Retry routes</button></section>;
 if(!data)return <p role="status">Finding verified routes in Relate…</p>;
 if(data.routes.length<2)return <section aria-label="Route comparison"><h3>Other ways to reach here</h3><p>No second distinct route found in this bounded catalog search. This does not mean no other move order exists.</p></section>;
 return <section className="route-comparison" aria-label="Route comparison">
  <h3>Different paths, same position</h3>
  <p>Choose two stored routes. Every move was legally replayed and both endings match exactly. Names identify the source catalog lines, which may continue beyond this position.</p>
  <div className="route-pair">{[0,1].map(slot=><div key={slot} className={`route-choice route-${slot===0?'a':'b'}`}>
   <label>Route {slot===0?'A':'B'}<select aria-label={`Route ${slot===0?'A':'B'}`} value={pair[slot]} onChange={e=>{const next=[...pair];next[slot]=Number(e.target.value);setPair(next);setActive(slot);setPly(0);}}>
    {data.routes.map((r,i)=><option key={r.id} value={i} disabled={i===pair[1-slot]}>{r.name} · {r.positions.length-1} plies · #{i+1}</option>)}
   </select></label>
   <code>{notation(data.routes[pair[slot]].positions.slice(1).map(p=>p.san))}</code>
   <button aria-pressed={active===slot} onClick={()=>{setActive(slot);setPly(0);}}>Replay route {slot===0?'A':'B'}</button>
   <a href={data.routes[pair[slot]].source} target="_blank" rel="noreferrer">Route {slot===0?'A':'B'} source</a>
  </div>)}</div>
  {route&&<><p role="status">Route {active===0?'A':'B'} · ply {ply} of {route.positions.length-1}{ply===route.positions.length-1?' · Exact target reached':''}</p>
   <Board fen={route.positions[ply].fen} lastMove={route.positions[ply].uci} small flipped={flipped}/>
   <div className="route-controls"><button onClick={()=>setPly(0)} disabled={ply===0}>Start route</button><button onClick={()=>setPly(p=>p-1)} disabled={ply===0}>Previous move</button><button onClick={()=>setPly(p=>p+1)} disabled={ply===route.positions.length-1}>Next move</button><button onClick={()=>setPly(route.positions.length-1)} disabled={ply===route.positions.length-1}>Go to target</button></div>
  </>}
  <details><summary>Why these positions match</summary><p>Identical pieces and squares, side to move, castling rights and legal en passant. Move counters are ignored for opening identity; repetition history is not asserted to be identical.</p><code>{data.target}</code></details>
  <p className="universe-note">Up to 8 distinct routes from 256 catalog occurrences. This is catalog coverage, not game frequency. Verified by legal replay · retrieved from Relate.</p>
 </section>;
}
