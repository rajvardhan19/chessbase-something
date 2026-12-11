'use client';
// Theoria: one explorer. Every opening is on the 3D universe canvas; selecting, searching,
// the White/Black perspective and the first-move filter light up part of it and dim the rest.
import {useCallback,useEffect,useMemo,useState} from 'react';
import {HistoricReplay} from '../components/PlayPosition';
import type {HistoricStory} from '../lib/opening-types';
import {buildModel,type UniverseData} from '../components/universe/model';
import {UniverseCanvas,familyColors,type Pick} from '../components/universe/UniverseCanvas';
import type {ContinuationPreview} from '../components/universe/ContinuationBoard';
import type {RouteHighlight} from '../components/universe/RouteComparison';
import {Inspector,type Perspective,type Selection} from '../components/universe/Inspector';
import './explore.css';
import '../components/universe/universe.css';

const FIRST_MOVES=['e4','d4','Nf3','c4'];

export default function Explore(){
 const [continuation,setContinuation]=useState<ContinuationPreview>(null);
 const [routeHighlight,setRouteHighlight]=useState<RouteHighlight|null>(null);
 const [data,setData]=useState<UniverseData|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [selection,setSelection]=useState<Selection>(null),[perspective,setPerspective]=useState<Perspective>('all'),[firstMove,setFirstMove]=useState('all');
 const [query,setQuery]=useState(''),[preview,setPreview]=useState(-1),[focus,setFocus]=useState<{node:number;zoom:number;seq:number}|null>(null),[replay,setReplay]=useState<HistoricStory|null>(null);

 useEffect(()=>{const c=new AbortController();setError('');fetch('/api/explore/universe',{signal:c.signal}).then(async r=>{if(!r.ok)throw new Error((await r.json()).detail);return r.json() as Promise<UniverseData>;}).then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>c.abort();},[retry]);
 const model=useMemo(()=>data?buildModel(data):null,[data]),colors=useMemo(()=>data?familyColors(data):[],[data]);

 const fly=useCallback((node:number,zoom:number)=>setFocus(f=>({node,zoom,seq:(f?.seq??0)+1})),[]);
 const select=useCallback((next:Selection,flyTo=false)=>{
  setSelection(next);setPreview(-1);setContinuation(null);setRouteHighlight(null);
  if(flyTo&&next&&data)fly(next.kind==='node'?next.node:data.families[next.family].root,next.kind==='node'?3:1.6);
  const hash=next&&data?new URLSearchParams(next.kind==='node'?{position:data.nodes.key[next.node]}:{family:data.families[next.family].name}).toString():'';
  history.replaceState(null,'',hash?'#'+hash:location.pathname);
 },[data,fly]);

 // Links: #position=, #family=, #moves= (also the old #view=map&… links). The practice page returns with #position=.
 useEffect(()=>{if(!data||!model)return;
  const apply=()=>{const h=new URLSearchParams(location.hash.slice(1)),position=h.get('position'),family=h.get('family'),moves=h.get('moves');
   if(position&&model.index.has(position)){const i=model.index.get(position)!;setSelection({kind:'node',node:i});fly(i,5);}
   else if(family){const fi=data.families.findIndex(f=>f.name===family);if(fi>=0){setSelection({kind:'family',family:fi});fly(data.families[fi].root,1.6);}}
   else if(moves){const r=model.search(moves);if(r.kind==='moves'){setSelection({kind:'node',node:r.node});fly(r.node,3);}}};
  // Our own replaceState updates do not fire hashchange; edited or followed links do.
  apply();window.addEventListener('hashchange',apply);return()=>window.removeEventListener('hashchange',apply);
 },[data,model,fly]);
 useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!replay){setQuery('');select(null);}};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc);},[select,replay]);

 const results=useMemo(()=>model?model.search(query):{kind:'empty' as const},[model,query]);
 // Filters dim what is outside them: first move AND perspective side.
 const filter=useMemo(()=>{if(!model||(firstMove==='all'&&perspective==='all'))return null;
  const a=firstMove==='all'?null:model.firstMoveMask(firstMove),b=perspective==='all'?null:model.sideMask(perspective==='white'?'w':'b');
  if(a&&b){const m=new Uint8Array(model.N);for(let i=0;i<model.N;i++)m[i]=a[i]&b[i];return m;}return a??b;},[model,firstMove,perspective]);
 // What glows: a hovered family (preview), else the selection, else the search results.
 const lit=useMemo(()=>{if(!model||!data)return null;
  if(continuation){const mask=model.descendants(continuation.to);mask[continuation.from]=1;return mask;}
  if(routeHighlight){const mask=new Uint8Array(model.N);for(const key of routeHighlight.keys){const i=model.index.get(key);if(i!==undefined)mask[i]=1;}return mask;}
  if(preview>=0)return model.familyMask(preview);
  if(selection)return selection.kind==='node'?model.branch(selection.node):model.familyMask(selection.family);
  if(results.kind==='moves')return model.branch(results.node);
  if(results.kind==='moves-anywhere')return results.nodes.length?model.withPaths(results.nodes):null;
  if(results.kind==='name'&&(results.nodes.length||results.families.length)){const m=model.withPaths(results.nodes);for(const f of results.families){const fm=model.familyMask(f);for(let i=0;i<model.N;i++)m[i]|=fm[i];}return m;}
  return null;},[model,data,preview,selection,results,routeHighlight,continuation]);
 const selectedNode=selection?.kind==='node'?selection.node:results.kind==='moves'?results.node:-1;

 function pick(p:Pick){if(p.kind==='clear')select(null);else if(p.kind==='family')select({kind:'family',family:p.family});else select(p.node===0?null:{kind:'node',node:p.node});}
 function search(q:string){setRouteHighlight(null);setQuery(q);if(q.trim())setSelection(null);const r=model?.search(q);if(r?.kind==='moves')fly(r.node,3);}

 return <div className="atlas-shell depth-shell universe-shell">
  <header className="atlas-header"><a className="atlas-brand" href="/">Theoria<span>OPENING UNIVERSE</span></a>
   <div className="universe-controls">
    <div className="universe-segment" role="group" aria-label="Opening repertoire">{([['all','All openings'],['white','♔ White perspective'],['black','♚ Black perspective']] as const).map(([v,label])=><button key={v} aria-pressed={perspective===v} onClick={()=>setPerspective(v)}>{label}</button>)}</div>
    <div className="universe-segment" role="group" aria-label="First move filter"><button aria-pressed={firstMove==='all'} onClick={()=>setFirstMove('all')}>All paths</button>{FIRST_MOVES.map(m=><button key={m} aria-pressed={firstMove===m} onClick={()=>setFirstMove(m)}>1.{m}</button>)}</div>
   </div>
  </header>
  {error?<div className="universe-error" role="alert"><h1>The universe needs its opening graph.</h1><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>Try again</button></div>
   :!data||!model?<div className="universe-error" role="status">Charting every opening…</div>
   :<div className="universe">
    <UniverseCanvas routeHighlight={continuation?{keys:[data.nodes.key[continuation.from],data.nodes.key[continuation.to]],color:'#79cfff',ply:1}:routeHighlight} data={data} model={model} lit={lit} filter={filter} selected={selectedNode} focus={focus} onPick={pick}/>
    <Inspector key={selection?`${selection.kind}:${selection.kind==='node'?selection.node:selection.family}`:'none'} data={data} model={model} colors={colors} selection={selection} perspective={perspective} query={query} results={results}
     onContinuationPreview={setContinuation} onRouteHighlight={setRouteHighlight} onQuery={search} onSelect={(s,f)=>{setQuery('');select(s,f);}} onPreview={setPreview} onReplay={setReplay}/>
   </div>}
  {replay&&<HistoricReplay key={replay.id} story={replay} onClose={()=>setReplay(null)}/>}
 </div>;
}
