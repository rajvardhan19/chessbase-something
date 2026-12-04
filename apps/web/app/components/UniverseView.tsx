'use client';
// Whole-catalog view: every stored opening position drawn at once on a canvas.
// SVG cannot redraw ~16k shapes per frame while panning; canvas batches them by colour.
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import './universe.css';

export type UniverseData={
 revision:string;maxDepth:number;radii:number[];
 totals:{positions:number;moves:number;named:number;families:number;namedLines:number};
 families:{name:string;lines:number;root:number;featured:boolean}[];
 names:string[];landmarks:{node:number;title:string}[];featuredNodes:number[];links:[number,number][];
 nodes:{key:string[];depth:number[];x:number[];y:number[];parent:number[];san:(string|null)[];family:number[];name:number[]};
 storage:{backend:string;revision:string};
};
export type OpenTarget={family?:string;moves?:string;position?:string};
type Label={x:number;y:number;w:number;h:number;open:OpenTarget;i:number};

const FEATURED=['#e8b65f','#7fb2d9','#e08f7c','#9fd08d','#c59be0','#e3d27c','#78d3c2','#e69cc4','#a9b9f2','#f0a868','#b8d870','#d7b8f0'];
const hue=(s:string)=>{let h=7;for(const c of s)h=(h*31+c.charCodeAt(0))>>>0;return h%360;};
export const notation=(moves:string[])=>moves.map((m,i)=>`${i%2===0?`${i/2+1}. `:''}${m}`).join(' ');
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));

export function UniverseView({onOpen,focusKey}:{onOpen:(target:OpenTarget)=>void;focusKey?:string}){
 const [data,setData]=useState<UniverseData|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [hover,setHover]=useState<{i:number;x:number;y:number;label?:Label}|null>(null),[filter,setFilter]=useState(''),[spotFamily,setSpotFamily]=useState(-1);
 const canvas=useRef<HTMLCanvasElement>(null),wrap=useRef<HTMLDivElement>(null),panel=useRef<HTMLElement>(null);
 // Open area not covered by the floating header and panel: the universe is centred and fitted there.
 const area=useRef({x:0,y:0,w:0,h:0});
 const view=useRef({x:0,y:0,scale:0,fit:1}),size=useRef({w:0,h:0,dpr:1}),frame=useRef(0),labels=useRef<Label[]>([]);
 const drag=useRef<{x:number;y:number;vx:number;vy:number;moved:boolean}|null>(null),focused=useRef(-1),hoverRef=useRef(-1),spotRef=useRef(-1);

 useEffect(()=>{const c=new AbortController();setError('');fetch('/api/explore/universe',{signal:c.signal}).then(async r=>{if(!r.ok)throw new Error((await r.json()).detail);return r.json() as Promise<UniverseData>;}).then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>c.abort();},[retry]);

 const model=useMemo(()=>{
  if(!data)return null;
  const N=data.nodes.key.length,{x,y,parent,family}=data.nodes;
  let k=0;const familyColor=data.families.map(f=>f.featured?FEATURED[k++%FEATURED.length]:`hsl(${hue(f.name)} 32% 62%)`);
  const color=(i:number)=>family[i]>=0?familyColor[family[i]]:'#d9d2bf';
  const cell=60,grid=new Map<string,number[]>();
  for(let i=0;i<N;i++){const key=`${Math.floor(x[i]/cell)},${Math.floor(y[i]/cell)}`;let list=grid.get(key);if(!list)grid.set(key,list=[]);list.push(i);}
  const index=new Map(data.nodes.key.map((key,i)=>[key,i]));
  const path=(i:number)=>{const moves:string[]=[];for(let n=i;n>0;n=parent[n])moves.push(data.nodes.san[n]!);return moves.reverse();};
  const featured=new Set(data.featuredNodes),landmarks=new Map(data.landmarks.map(l=>[l.node,l.title]));
  const extent=data.radii[data.maxDepth]??1;
  return {N,familyColor,color,grid,cell,index,path,featured,landmarks,extent};
 },[data]);

 const nearest=useCallback((sx:number,sy:number)=>{
  if(!data||!model)return -1;const v=view.current,a=area.current,wx=v.x+(sx-a.x)/v.scale,wy=v.y+(sy-a.y)/v.scale,reach=12/v.scale;
  let best=-1,bestD=reach*reach;
  for(let gx=Math.floor((wx-reach)/model.cell);gx<=Math.floor((wx+reach)/model.cell);gx++)for(let gy=Math.floor((wy-reach)/model.cell);gy<=Math.floor((wy+reach)/model.cell);gy++)
   for(const i of model.grid.get(`${gx},${gy}`)??[]){const dx=data.nodes.x[i]-wx,dy=data.nodes.y[i]-wy,d=dx*dx+dy*dy;if(d<bestD){bestD=d;best=i;}}
  return best;
 },[data,model]);

 const draw=useCallback(()=>{
  frame.current=0;const c=canvas.current;if(!c||!data||!model)return;const ctx=c.getContext('2d');if(!ctx)return;
  const {w,h,dpr}=size.current,v=view.current,S=v.scale,cx=area.current.x,cy=area.current.y,{x,y,parent,name,depth}=data.nodes;
  const sx=(i:number)=>cx+(x[i]-v.x)*S,sy=(i:number)=>cy+(y[i]-v.y)*S;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  // Depth guides every four plies.
  ctx.lineWidth=1;ctx.strokeStyle='rgba(214,200,170,.06)';
  for(let d=4;d<=data.maxDepth;d+=4){ctx.beginPath();ctx.arc(cx-v.x*S,cy-v.y*S,data.radii[d]*S,0,Math.PI*2);ctx.stroke();}
  const spot=spotRef.current,inView=(i:number)=>{const px=sx(i),py=sy(i);return px>-40&&px<w+40&&py>-40&&py<h+40;};
  // Tree edges, batched per family colour.
  const paths=new Map<string,Path2D>();
  for(let i=1;i<model.N;i++){const p=parent[i];if(!inView(i)&&!inView(p))continue;const col=model.color(i);let path=paths.get(col);if(!path)paths.set(col,path=new Path2D());path.moveTo(sx(p),sy(p));path.lineTo(sx(i),sy(i));}
  ctx.lineWidth=clamp(.35*Math.sqrt(S/v.fit),.45,1.6);
  for(const [col,path] of paths){ctx.globalAlpha=spot<0?.42:model.familyColor[spot]===col?.95:.08;ctx.strokeStyle=col;ctx.stroke(path);}
  // Transpositions: a second route into an existing position.
  const cross=new Path2D();for(const [a,b] of data.links){if(!inView(a)&&!inView(b))continue;cross.moveTo(sx(a),sy(a));cross.lineTo(sx(b),sy(b));}
  ctx.globalAlpha=spot<0?.55:.12;ctx.strokeStyle='#b9a6f0';ctx.lineWidth=.8;ctx.stroke(cross);
  // Positions: tiny dots for unnamed, larger for named; batched per colour.
  const dot=clamp(1.1*Math.sqrt(S/v.fit),1,3.2),dots=new Map<string,Path2D>();
  for(let i=0;i<model.N;i++){if(!inView(i))continue;const col=model.color(i);let path=dots.get(col);if(!path)dots.set(col,path=new Path2D());const r=name[i]>=0?dot*1.5:dot*.8;path.moveTo(sx(i)+r,sy(i));path.arc(sx(i),sy(i),r,0,Math.PI*2);}
  for(const [col,path] of dots){ctx.globalAlpha=spot<0?.9:model.familyColor[spot]===col?1:.15;ctx.fillStyle=col;ctx.fill(path);}
  ctx.globalAlpha=1;
  // Hovered or focused route from the start, in gold.
  for(const target of [hoverRef.current,focused.current]){if(target<0)continue;ctx.beginPath();ctx.moveTo(sx(target),sy(target));for(let n=target;n>0;n=parent[n])ctx.lineTo(sx(parent[n]),sy(parent[n]));ctx.strokeStyle='#f4d691';ctx.lineWidth=2.2;ctx.stroke();ctx.beginPath();ctx.arc(sx(target),sy(target),dot*3+3,0,Math.PI*2);ctx.stroke();}
  // Featured openings and historic games always carry a halo.
  for(const i of [...model.featured,...model.landmarks.keys()]){const gold=model.landmarks.has(i);ctx.beginPath();ctx.arc(sx(i),sy(i),gold?8:5.5,0,Math.PI*2);ctx.fillStyle=gold?'rgba(232,182,95,.35)':'rgba(244,214,145,.22)';ctx.fill();ctx.strokeStyle=gold?'#e8b65f':'#f4d691';ctx.lineWidth=1.2;ctx.stroke();}
  // Labels: featured and landmarks always; families by size; named positions once zoomed in.
  const ar=area.current,openArea={l:ar.x-ar.w/2,r:ar.x+ar.w/2,t:ar.y-ar.h/2,b:ar.y+ar.h/2};
  const placed:Label[]=[],free=(b:Label)=>!placed.some(o=>b.x<o.x+o.w&&o.x<b.x+b.w&&b.y<o.y+o.h&&o.y<b.y+b.h);
  const put=(i:number,text:string,open:OpenTarget,kind:'feature'|'family'|'name',force=false)=>{
   if(!inView(i))return;const font=kind==='name'?11:kind==='family'?12.5:13.5;ctx.font=`${kind==='feature'?600:500} ${font}px ui-sans-serif, system-ui, sans-serif`;
   const tw=ctx.measureText(text).width;let box={x:sx(i)-tw/2-4,y:sy(i)-font-14,w:tw+8,h:font+6,open,i};
   // Keep labels in the open area, not under the floating panel or header.
   const outside=box.x+box.w>openArea.r||box.x<openArea.l||box.y<openArea.t||box.y+box.h>openArea.b;
   if(!force&&(outside||!free(box)))return;
   // Always-on labels step above or below a colliding label instead of overprinting it.
   if(force)box.x=clamp(box.x,openArea.l+4,Math.max(openArea.l+4,openArea.r-box.w-4));
   if(force&&!free(box)){
    // Nearest free slot: up to five rows up or down and a little sideways, inside the open area.
    const step=font+8,spots:[number,number][]=[];for(let r=-5;r<=5;r++)for(const dx of [0,-60,60,-120,120])spots.push([dx,r*step]);
    spots.sort((p,q)=>Math.hypot(p[0],p[1]*1.6)-Math.hypot(q[0],q[1]*1.6));
    for(const [dx,dy] of spots){const moved={...box,x:clamp(box.x+dx,openArea.l+4,Math.max(openArea.l+4,openArea.r-box.w-4)),y:box.y+dy};if(moved.y>=openArea.t&&moved.y+moved.h<=openArea.b&&free(moved)){box=moved;break;}}
   }
   placed.push(box);
   ctx.lineWidth=3.2;ctx.strokeStyle='rgba(9,13,22,.88)';ctx.strokeText(text,box.x+4,box.y+font);ctx.fillStyle=kind==='feature'?'#f6e3b4':kind==='family'?'#e7e1d2':'#b9c0c8';ctx.fillText(text,box.x+4,box.y+font);
  };
  for(const [i,title] of model.landmarks)put(i,`✦ ${title}`,{moves:notation(model.path(i)),position:data.nodes.key[i]},'feature',true);
  for(const i of model.featured){const n=data.names[name[i]].split(' / ')[0];put(i,n,{moves:notation(model.path(i)),position:data.nodes.key[i]},'feature',true);}
  for(const f of data.families)if(!f.featured)put(f.root,f.name,{family:f.name},'family');
  if(S/v.fit>3){let budget=160;for(let i=0;i<model.N&&budget>0;i++)if(name[i]>=0&&!model.featured.has(i)&&depth[i]>1&&inView(i)){const before=placed.length;put(i,data.names[name[i]].split(' / ')[0].replace(/^[^:]+:\s*/,''),{moves:notation(model.path(i)),position:data.nodes.key[i]},'name');if(placed.length>before)budget--;}}
  labels.current=placed;
 },[data,model]);

 const schedule=useCallback(()=>{if(!frame.current)frame.current=requestAnimationFrame(draw);},[draw]);
 const fitScale=useCallback(()=>model?Math.max(1e-3,Math.min(area.current.w,area.current.h)/(2*model.extent)*0.94):1,[model]);
 const fitView=useCallback(()=>{if(!model)return;const fit=fitScale();view.current={x:0,y:0,scale:fit,fit};schedule();},[model,fitScale,schedule]);

 // Canvas size follows its container; the first measurement fits the whole universe.
 useEffect(()=>{const c=canvas.current,box=wrap.current;if(!c||!box||!model)return;
  const resize=()=>{const dpr=Math.min(2,window.devicePixelRatio||1),w=box.clientWidth,h=box.clientHeight;size.current={w,h,dpr};c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);c.style.width=w+'px';c.style.height=h+'px';
   const stage=box.getBoundingClientRect(),header=document.querySelector('.atlas-header')?.getBoundingClientRect(),side=panel.current?.getBoundingClientRect();
   let left=0,top=Math.max(0,(header?.bottom??stage.top)-stage.top),right=w,bottom=h;
   if(side&&side.width&&side.height){if(side.top-stage.top>h*.35)bottom=Math.min(bottom,side.top-stage.top-8);else right=Math.min(right,side.left-stage.left-8);}
   area.current={x:(left+right)/2,y:(top+bottom)/2,w:Math.max(80,right-left),h:Math.max(80,bottom-top)};
   if(!view.current.scale)fitView();else{view.current.fit=fitScale();schedule();}};
  const observer=new ResizeObserver(resize);observer.observe(box);if(panel.current)observer.observe(panel.current);resize();return()=>observer.disconnect();},[model,fitView,fitScale,schedule]);

 // Arriving from a practice board or link: centre and highlight that exact position.
 useEffect(()=>{if(!model||!focusKey)return;const i=model.index.get(focusKey);if(i===undefined)return;focused.current=i;const v=view.current;view.current={...v,x:data!.nodes.x[i],y:data!.nodes.y[i],scale:v.fit*6};schedule();},[model,focusKey,data,schedule]);

 const zoomAt=useCallback((factor:number,sx?:number,sy?:number)=>{const v=view.current,a=area.current,px=sx??a.x,py=sy??a.y,wx=v.x+(px-a.x)/v.scale,wy=v.y+(py-a.y)/v.scale,scale=clamp(v.scale*factor,v.fit*.6,v.fit*40);view.current={...v,scale,x:wx-(px-a.x)/scale,y:wy-(py-a.y)/scale};schedule();},[schedule]);
 useEffect(()=>{const c=canvas.current;if(!c)return;const wheel=(e:WheelEvent)=>{e.preventDefault();const r=c.getBoundingClientRect();zoomAt(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top);};c.addEventListener('wheel',wheel,{passive:false});return()=>c.removeEventListener('wheel',wheel);},[zoomAt,model]);
 useEffect(()=>{spotRef.current=spotFamily;schedule();},[spotFamily,schedule]);
 // Clear the pending id when cancelling: React's dev double-mount would otherwise leave a
 // cancelled frame id behind and every later schedule() would skip drawing.
 useEffect(()=>()=>{if(frame.current){cancelAnimationFrame(frame.current);frame.current=0;}},[]);

 const labelAt=(px:number,py:number)=>labels.current.find(b=>px>=b.x&&px<=b.x+b.w&&py>=b.y&&py<=b.y+b.h);
 function pointerDown(e:React.PointerEvent<HTMLCanvasElement>){if(e.button!==0)return;drag.current={x:e.clientX,y:e.clientY,vx:view.current.x,vy:view.current.y,moved:false};e.currentTarget.setPointerCapture(e.pointerId);}
 function pointerMove(e:React.PointerEvent<HTMLCanvasElement>){
  const r=e.currentTarget.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,d=drag.current;
  if(d&&e.buttons===1){const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>4)d.moved=true;if(d.moved){view.current={...view.current,x:d.vx-dx/view.current.scale,y:d.vy-dy/view.current.scale};setHover(null);hoverRef.current=-1;schedule();return;}}
  // A label under the pointer wins, exactly as it does for clicks, so the tooltip matches the click.
  const label=labelAt(px,py),i=label?label.i:nearest(px,py);if(i!==hoverRef.current){hoverRef.current=i;schedule();}setHover(i>=0?{i,x:px,y:py,label}:null);
 }
 function pointerUp(e:React.PointerEvent<HTMLCanvasElement>){
  const d=drag.current;drag.current=null;if(d?.moved)return;const r=e.currentTarget.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
  const label=labelAt(px,py);if(label){onOpen(label.open);return;}
  const i=nearest(px,py);if(i<0||!data||!model)return;onOpen(i===0?{}:{moves:notation(model.path(i)),position:data.nodes.key[i]});
 }
 function keys(e:React.KeyboardEvent){const step=60/view.current.scale;const v=view.current;
  if(e.key==='+'||e.key==='=')zoomAt(1.35);else if(e.key==='-')zoomAt(1/1.35);else if(e.key==='0')fitView();
  else if(e.key.startsWith('Arrow')){view.current={...v,x:v.x+(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0),y:v.y+(e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0)};schedule();}else return;e.preventDefault();}

 if(error)return <div className="universe-error" role="alert"><h1>The universe needs its opening graph.</h1><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>Try again</button></div>;
 if(!data||!model)return <div className="universe-error" role="status">Charting every opening…</div>;
 const q=filter.trim().toLocaleLowerCase(),shown=data.families.map((f,i)=>({...f,i})).filter(f=>!q||f.name.toLocaleLowerCase().includes(q));
 const tip=hover&&hover.i>=0?(()=>{const i=hover.i,named=data.nodes.name[i]>=0?data.names[data.nodes.name[i]].split(' / '):[],moves=model.path(i),fam=data.nodes.family[i]>=0?data.families[data.nodes.family[i]].name:'';
  return <div className="universe-tip" style={{left:Math.min(hover.x+16,size.current.w-300),top:Math.min(hover.y+16,size.current.h-140)}} role="tooltip">
   {model.landmarks.has(i)&&<span className="tip-landmark">✦ {model.landmarks.get(i)}</span>}
   <strong>{hover.label?.open.family?hover.label.open.family:i===0?'Starting position':named[0]??`${fam||'Opening'} · unnamed position`}</strong>{named.length>1&&<span className="tip-aka">also {named.slice(1,3).join(' · ')}{named.length>3?` +${named.length-3}`:''}</span>}
   {moves.length>0&&<code>{notation(moves.length>16?moves.slice(-16):moves).replace(/^/,moves.length>16?'… ':'')}</code>}
   <small>{hover.label?.open.family?`Click to open the ${hover.label.open.family} family · ${data.families.find(f=>f.name===hover.label!.open.family)?.lines??0} lines`:i===0?'Click to see the overview':'Click to open the lines through this position'}</small></div>;})():null;
 return <div className="universe">
  <div className="universe-stage" ref={wrap}>
   <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Map of all ${data.totals.positions.toLocaleString()} opening positions and ${data.totals.moves.toLocaleString()} moves, grouped into ${data.totals.families} families. Use the family list to open one.`}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerLeave={()=>{hoverRef.current=-1;setHover(null);schedule();}} onKeyDown={keys}/>
   {tip}
   <div className="universe-tools"><button aria-label="Zoom in" onClick={()=>zoomAt(1.4)}>+</button><button aria-label="Zoom out" onClick={()=>zoomAt(1/1.4)}>−</button><button onClick={fitView}>Show everything</button></div>
   <p className="universe-legend"><i className="dot gold"/>Featured opening <i className="dot lavender"/>Transposition <span>Drag to pan · scroll to zoom · click to open</span></p>
  </div>
  <aside className="universe-panel" aria-label="Opening families" ref={panel}>
   <h2>All {data.totals.namedLines.toLocaleString()} openings</h2>
   <p className="universe-counts">{data.totals.positions.toLocaleString()} positions · {data.totals.moves.toLocaleString()} moves · {data.totals.families} families · every line drawn</p>
   <input aria-label="Filter opening families" placeholder="Filter families…" value={filter} onChange={e=>setFilter(e.target.value)}/>
   <ul>{shown.map(f=><li key={f.name}><button onClick={()=>onOpen({family:f.name})} onPointerEnter={()=>setSpotFamily(f.i)} onPointerLeave={()=>setSpotFamily(-1)} onFocus={()=>setSpotFamily(f.i)} onBlur={()=>setSpotFamily(-1)}><i style={{background:model.familyColor[f.i]}}/>{f.name}<span>{f.lines}</span></button></li>)}{!shown.length&&<li className="universe-none">No family matches “{filter}”.</li>}</ul>
  </aside>
 </div>;
}
