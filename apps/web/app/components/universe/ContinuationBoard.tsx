'use client';
import {useEffect,useId,useMemo,useState} from 'react';
import {Board} from '../Board';
import {arrowPath,squareCenter,legalContinuations,type Continuation} from './continuations';
import type {UniverseData,UniverseModel} from './model';
export type ContinuationPreview={from:number;to:number}|null;
export function ContinuationBoard({node,data,model,flipped,onPreview,onSelect}:{node:number;data:UniverseData;model:UniverseModel;flipped:boolean;onPreview:(value:ContinuationPreview)=>void;onSelect:(node:number)=>void}){
 const [hover,setHover]=useState<string|null>(null),[focused,setFocused]=useState<string|null>(null),[show,setShow]=useState(true);
 const marker=useId().replace(/:/g,''),key=data.nodes.key[node];
 const result=useMemo(()=>{try{return {moves:legalContinuations(key,model.out[node],data.nodes.key),error:''};}catch{return {moves:[] as Continuation[],error:'The stored continuations could not be verified.'};}},[key,node,model,data]);
 const active=hover??focused;
 useEffect(()=>{const move=result.moves.find(m=>m.uci===active);onPreview(move?{from:node,to:move.node}:null);return()=>onPreview(null);},[active,node,result,onPreview]);
 const choose=(move:Continuation)=>{onPreview(null);onSelect(move.node);};
 return <section className="continuation-board" aria-label="Board continuations">
  <div className="continuation-board-wrap">
   <Board fen={key+' 0 1'} small flipped={flipped}/>
   {show&&<svg className="continuation-arrows" viewBox="0 0 8 8" aria-label="Known continuation arrows" role="group">
    <defs><marker id={marker} markerWidth="3" markerHeight="3" refX="2.3" refY="1.5" orient="auto" markerUnits="strokeWidth"><path d="M 0 0 L 3 1.5 L 0 3 Z" fill="currentColor"/></marker></defs>
    {result.moves.map(move=>{const siblings=result.moves.filter(m=>m.uci.slice(0,4)===move.uci.slice(0,4)),offset=(siblings.indexOf(move)-(siblings.length-1)/2)*.35;
     return <g key={move.uci} role="button" tabIndex={0} aria-label={`Play ${move.san} (${move.uci})`} data-uci={move.uci} className={active===move.uci?'active':''}
      onPointerEnter={()=>setHover(move.uci)} onPointerLeave={()=>setHover(null)} onFocus={()=>setFocused(move.uci)} onBlur={()=>setFocused(null)} onClick={()=>choose(move)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(move);}}}>
      <circle className="arrow-origin" cx={squareCenter(move.uci.slice(0,2),flipped).x} cy={squareCenter(move.uci.slice(0,2),flipped).y} r=".12" fill="currentColor"/><path className="arrow-hit" d={arrowPath(move.uci,flipped,offset)}/><path className="arrow-visible" d={arrowPath(move.uci,flipped,offset)} markerEnd={`url(#${marker})`}/>
     </g>;})}
   </svg>}
  </div>
  <div className="continuation-heading"><h3>Known next moves · {result.moves.length}</h3><button aria-pressed={show} onClick={()=>{setShow(v=>!v);setHover(null);setFocused(null);}}>{show?'Hide arrows':'Show arrows'}</button></div>
  {result.error?<p role="alert">{result.error}</p>:result.moves.length===0?<p className="universe-note">No continuations in this catalog. This is not necessarily the end of the game.</p>:<div className="continuation-moves" aria-label="Known next moves">{result.moves.map(move=><button key={move.uci} aria-label={`Continue ${move.san} (${move.uci})`} onPointerEnter={()=>setHover(move.uci)} onPointerLeave={()=>setHover(null)} onFocus={()=>setFocused(move.uci)} onBlur={()=>setFocused(null)} onClick={()=>choose(move)}>{move.san}</button>)}</div>}
  <p className="universe-note">Hover or focus a move to highlight its branch; select it to explore. Equal-width arrows show catalog coverage, not popularity or strength.</p>
 </section>;
}
