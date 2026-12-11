'use client';
// Every stored opening position on one canvas, in 3D. SVG cannot redraw ~16k shapes per
// frame, so edges and dots are batched by colour. Orthographic projection: at yaw 0 and
// pitch 0 this is the flat top-down universe; tilting shows deeper plies lower in a bowl.
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {RouteHighlight} from './RouteComparison';
import {notation,type UniverseData,type UniverseModel} from './model';

export type Pick={kind:'node';node:number}|{kind:'family';family:number}|{kind:'clear'};
type Label={x:number;y:number;w:number;h:number;pick:Pick;i:number};
type Props={routeHighlight?:RouteHighlight|null;data:UniverseData;model:UniverseModel;lit:Uint8Array|null;filter:Uint8Array|null;selected:number;focus:{node:number;zoom:number;seq:number}|null;onPick:(pick:Pick)=>void};

const FEATURED=['#e8b65f','#7fb2d9','#e08f7c','#9fd08d','#c59be0','#e3d27c','#78d3c2','#e69cc4','#a9b9f2','#f0a868','#b8d870','#d7b8f0'];
const hue=(s:string)=>{let h=7;for(const c of s)h=(h*31+c.charCodeAt(0))>>>0;return h%360;};
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const DEPTH_Z=45; // world units per ply below the start: the bowl seen when tilted
const STEP_YAW=Math.PI/12,STEP_PITCH=.2;
export function familyColors(data:UniverseData){let k=0;return data.families.map(f=>f.featured?FEATURED[k++%FEATURED.length]:`hsl(${hue(f.name)} 32% 62%)`);}

export function UniverseCanvas({data,model,lit,filter,selected,focus,onPick,routeHighlight}:Props){
 const canvas=useRef<HTMLCanvasElement>(null),wrap=useRef<HTMLDivElement>(null);
 const [hover,setHover]=useState<{i:number;x:number;y:number;label?:Label}|null>(null);
 // Camera: rotation (yaw about the vertical axis, pitch tilting toward the viewer), zoom relative to fit, pan in screen px.
 const cam=useRef({yaw:0,pitch:0,zoom:1,panX:0,panY:0,fit:1});
 const size=useRef({w:0,h:0,dpr:1}),area=useRef({x:0,y:0,w:0,h:0}),frame=useRef(0),labels=useRef<Label[]>([]);
 const projected=useRef({x:new Float32Array(0),y:new Float32Array(0),z:new Float32Array(0)});
 const drag=useRef<{x:number;y:number;mode:'pan'|'rotate';start:typeof cam.current;moved:boolean;button:number}|null>(null),hoverRef=useRef(-1),flight=useRef(0);
 const N=model.N,colors=useMemo(()=>familyColors(data),[data]);
 const extent=data.radii[data.maxDepth]??1;
 // Famous games (gold, always labelled) and opening traps (teal, labelled where space allows).
 const featured=useMemo(()=>new Set(data.featuredNodes),[data]),landmarks=useMemo(()=>new Map(data.landmarks.filter(l=>l.story.kind!=='trap').map(l=>[l.node,l.title])),[data]),traps=useMemo(()=>new Map(data.landmarks.filter(l=>l.story.kind==='trap').map(l=>[l.node,l.title])),[data]);

 // 2 = lit (selection, search, preview, or filter when nothing is selected), 1 = in filter, 0 = dimmed.
 const levels=useMemo(()=>{if(!lit&&!filter)return null;const l=new Uint8Array(N);for(let i=0;i<N;i++)l[i]=lit?(lit[i]?2:filter&&filter[i]?1:0):(filter![i]?2:0);return l;},[lit,filter,N]);
 const litCount=useMemo(()=>levels?levels.reduce((n,v)=>n+(v===2?1:0),0):N,[levels,N]);

 const project=useCallback(()=>{
  const c=cam.current,s=c.fit*c.zoom,cy=Math.cos(c.yaw),sy=Math.sin(c.yaw),cp=Math.cos(c.pitch),sp=Math.sin(c.pitch),ax=area.current.x+c.panX,ay=area.current.y+c.panY;
  const P=projected.current.x.length===N?projected.current:(projected.current={x:new Float32Array(N),y:new Float32Array(N),z:new Float32Array(N)});
  const {x,y,depth}=data.nodes;
  for(let i=0;i<N;i++){const z=-DEPTH_Z*depth[i],x1=x[i]*cy-y[i]*sy,y1=x[i]*sy+y[i]*cy;P.x[i]=ax+x1*s;P.y[i]=ay+(y1*cp-z*sp)*s;P.z[i]=y1*sp+z*cp;}
  return P;
 },[data,N]);

 const draw=useCallback(()=>{
  frame.current=0;const el=canvas.current;if(!el)return;const ctx=el.getContext('2d');if(!ctx)return;
  const {w,h,dpr}=size.current,c=cam.current,S=c.fit*c.zoom,P=project(),{parent,name,family,depth}=data.nodes;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const inView=(i:number)=>P.x[i]>-40&&P.x[i]<w+40&&P.y[i]>-40&&P.y[i]<h+40;
  const emphasis=!!levels,tilted=Math.abs(c.pitch)>.02;
  // Depth guides: rings every four plies, ellipses once tilted.
  ctx.lineWidth=1;ctx.strokeStyle='rgba(214,200,170,.06)';
  for(let d=4;d<=data.maxDepth;d+=4){const z=-DEPTH_Z*d;ctx.beginPath();ctx.ellipse(area.current.x+c.panX,area.current.y+c.panY-z*Math.sin(c.pitch)*S,data.radii[d]*S,Math.max(.5,data.radii[d]*Math.abs(Math.cos(c.pitch))*S),0,0,Math.PI*2);ctx.stroke();}
  // Depth cue while tilted: three brightness bands, nearer is brighter.
  let zmin=Infinity,zmax=-Infinity;if(tilted)for(let i=0;i<N;i++){if(P.z[i]<zmin)zmin=P.z[i];if(P.z[i]>zmax)zmax=P.z[i];}
  const band=(i:number)=>tilted&&zmax>zmin?Math.min(2,Math.floor((P.z[i]-zmin)/(zmax-zmin)*3)):2,bandAlpha=[.5,.75,1];
  const level=(i:number)=>levels?levels[i]:2;
  const edgeAlpha=emphasis?[.05,.2,.95]:[0,0,.42],dotAlpha=emphasis?[.12,.4,1]:[0,0,.9];
  const color=(i:number)=>family[i]>=0?colors[family[i]]:'#d9d2bf';
  // Edges (tree routes, then transposition links), batched by colour, level and depth band.
  const edges=new Map<string,{path:Path2D;col:string;lv:number;b:number}>();
  const addEdge=(a:number,b:number,col:string)=>{if(!inView(a)&&!inView(b))return;const lv=Math.min(level(a),level(b)),bd=band(b),key=col+lv+bd;let e=edges.get(key);if(!e)edges.set(key,e={path:new Path2D(),col,lv,b:bd});e.path.moveTo(P.x[a],P.y[a]);e.path.lineTo(P.x[b],P.y[b]);};
  for(let i=1;i<N;i++)addEdge(parent[i],i,color(i));
  for(const [a,b] of data.links)addEdge(a,b,'#b9a6f0');
  const base=clamp(.35*Math.sqrt(c.zoom),.45,1.6),glow=emphasis&&litCount<=2500;
  for(const e of [...edges.values()].sort((p,q)=>p.lv-q.lv)){ctx.globalAlpha=edgeAlpha[e.lv]*bandAlpha[e.b]*(e.col==='#b9a6f0'&&!emphasis?1.3:1);ctx.strokeStyle=e.col;ctx.lineWidth=e.lv===2&&emphasis?base*1.7:base;
   if(glow&&e.lv===2){ctx.shadowColor=e.col;ctx.shadowBlur=7;}ctx.stroke(e.path);ctx.shadowBlur=0;}
  // Positions: unnamed small, named larger.
  const dot=clamp(1.1*Math.sqrt(c.zoom),1,3.2),dots=new Map<string,{path:Path2D;col:string;lv:number;b:number}>();
  for(let i=0;i<N;i++){if(!inView(i))continue;const lv=level(i),bd=band(i),col=color(i),key=col+lv+bd;let d=dots.get(key);if(!d)dots.set(key,d={path:new Path2D(),col,lv,b:bd});const r=(name[i]>=0?dot*1.5:dot*.8)*(lv===2&&emphasis?1.25:1);d.path.moveTo(P.x[i]+r,P.y[i]);d.path.arc(P.x[i],P.y[i],r,0,Math.PI*2);}
  for(const d of [...dots.values()].sort((p,q)=>p.lv-q.lv)){ctx.globalAlpha=dotAlpha[d.lv]*bandAlpha[d.b];ctx.fillStyle=d.col;ctx.fill(d.path);}
  ctx.globalAlpha=1;
  // Hover route from the start in gold; the selected position gets a ring.
  for(const t of routeHighlight?[]:[hoverRef.current,selected]){if(t<0)continue;ctx.beginPath();ctx.moveTo(P.x[t],P.y[t]);for(let n=t;n>0;n=parent[n])ctx.lineTo(P.x[parent[n]],P.y[parent[n]]);ctx.strokeStyle='#f4d691';ctx.lineWidth=t===selected?2.6:2.2;ctx.stroke();ctx.beginPath();ctx.arc(P.x[t],P.y[t],dot*3+3,0,Math.PI*2);ctx.stroke();}
  if(routeHighlight){
   const ids=routeHighlight.keys.map(key=>model.index.get(key));
   ctx.strokeStyle=routeHighlight.color;ctx.lineWidth=3;
   for(let j=1;j<ids.length;j++){const a=ids[j-1],b=ids[j];if(a===undefined||b===undefined)continue;ctx.globalAlpha=j<=routeHighlight.ply?1:.25;ctx.beginPath();ctx.moveTo(P.x[a],P.y[a]);ctx.lineTo(P.x[b],P.y[b]);ctx.stroke();}
   const current=ids[routeHighlight.ply];if(current!==undefined){ctx.globalAlpha=1;ctx.beginPath();ctx.arc(P.x[current],P.y[current],9,0,Math.PI*2);ctx.stroke();}
   ctx.globalAlpha=1;
  }
  // Featured openings and historic games carry a halo (dimmed with their branch).
  for(const i of [...featured,...traps.keys(),...landmarks.keys()]){const gold=landmarks.has(i),trap=!gold&&traps.has(i);ctx.globalAlpha=level(i)===0?.15:1;ctx.beginPath();ctx.arc(P.x[i],P.y[i],gold?8:trap?6.5:5.5,0,Math.PI*2);ctx.fillStyle=gold?'rgba(232,182,95,.35)':trap?'rgba(120,214,194,.28)':'rgba(244,214,145,.22)';ctx.fill();ctx.strokeStyle=gold?'#e8b65f':trap?'#78d6c2':'#f4d691';ctx.lineWidth=1.2;ctx.stroke();}
  ctx.globalAlpha=1;
  // Labels in screen space. Always: landmarks, featured openings and the selection (unless dimmed);
  // then families by size; named positions in the lit branch; any named position once zoomed in.
  const ar=area.current,open={l:ar.x-ar.w/2,r:ar.x+ar.w/2,t:ar.y-ar.h/2,b:ar.y+ar.h/2};
  const placed:Label[]=[],free=(b:Label)=>!placed.some(o=>b.x<o.x+o.w&&o.x<b.x+b.w&&b.y<o.y+o.h&&o.y<b.y+b.h);
  const put=(i:number,text:string,pick:Pick,kind:'feature'|'family'|'name',force=false)=>{
   if(!inView(i)||(emphasis&&level(i)===0))return;const font=kind==='name'?11:kind==='family'?12.5:13.5;ctx.font=`${kind==='feature'?600:500} ${font}px ui-sans-serif, system-ui, sans-serif`;
   const tw=ctx.measureText(text).width;let box:Label={x:P.x[i]-tw/2-4,y:P.y[i]-font-14,w:tw+8,h:font+6,pick,i};
   const outside=box.x+box.w>open.r||box.x<open.l||box.y<open.t||box.y+box.h>open.b;if(!force&&(outside||!free(box)))return;
   if(force){box.x=clamp(box.x,open.l+4,Math.max(open.l+4,open.r-box.w-4));if(!free(box)){const step=font+8,spots:[number,number][]=[];for(let r=-5;r<=5;r++)for(const dx of [0,-60,60,-120,120])spots.push([dx,r*step]);spots.sort((p,q)=>Math.hypot(p[0],p[1]*1.6)-Math.hypot(q[0],q[1]*1.6));for(const [dx,dy] of spots){const m={...box,x:clamp(box.x+dx,open.l+4,Math.max(open.l+4,open.r-box.w-4)),y:box.y+dy};if(m.y>=open.t&&m.y+m.h<=open.b&&free(m)){box=m;break;}}}}
   placed.push(box);ctx.lineWidth=3.2;ctx.strokeStyle='rgba(9,13,22,.88)';ctx.strokeText(text,box.x+4,box.y+font);ctx.fillStyle=text.startsWith('⚑ ')?'#9ee6d6':kind==='feature'?'#f6e3b4':kind==='family'?'#e7e1d2':'#b9c0c8';ctx.fillText(text,box.x+4,box.y+font);
  };
  const short=(i:number)=>data.names[name[i]].split(' / ')[0];
  if(selected>0)put(selected,name[selected]>=0?short(selected):notation(model.path(selected)).split(' ').slice(-2).join(' '),{kind:'node',node:selected},'feature',true);
  for(const [i,title] of landmarks)put(i,`✦ ${title}`,{kind:'node',node:i},'feature',true);
  for(const i of featured)put(i,short(i),{kind:'node',node:i},'feature',true);
  for(const [i,title] of traps)put(i,`⚑ ${title}`,{kind:'node',node:i},'feature');
  data.families.forEach((f,fi)=>{if(!f.featured)put(f.root,f.name,{kind:'family',family:fi},'family');});
  if(lit){let budget=120;for(let i=1;i<N&&budget>0;i++)if(lit[i]&&name[i]>=0&&!featured.has(i)&&i!==selected){const before=placed.length;put(i,short(i).replace(/^[^:]+:\s*/,''),{kind:'node',node:i},'name');if(placed.length>before)budget--;}}
  if(c.zoom>3){let budget=160;for(let i=0;i<N&&budget>0;i++)if(name[i]>=0&&!featured.has(i)&&depth[i]>1&&inView(i)){const before=placed.length;put(i,short(i).replace(/^[^:]+:\s*/,''),{kind:'node',node:i},'name');if(placed.length>before)budget--;}}
  labels.current=placed;
  el.dataset.yaw=c.yaw.toFixed(3);el.dataset.pitch=c.pitch.toFixed(3);el.dataset.pan=`${Math.round(c.panX)},${Math.round(c.panY)}`;el.dataset.lit=String(litCount);el.dataset.zoom=c.zoom.toFixed(2);
 },[data,model,N,colors,featured,landmarks,levels,litCount,lit,selected,project,routeHighlight]);

 const schedule=useCallback(()=>{if(!frame.current)frame.current=requestAnimationFrame(draw);},[draw]);
 useEffect(()=>{schedule();},[schedule]);
 // Clear the id when cancelling: React's dev double-mount would otherwise leave a stale id and block drawing.
 useEffect(()=>()=>{if(frame.current){cancelAnimationFrame(frame.current);frame.current=0;}if(flight.current){cancelAnimationFrame(flight.current);flight.current=0;}},[]);

 const fitScale=useCallback(()=>Math.max(1e-3,Math.min(area.current.w,area.current.h)/(2*extent)*.94),[extent]);
 const showEverything=useCallback(()=>{const c=cam.current;cam.current={...c,zoom:1,panX:0,panY:0,fit:fitScale()};schedule();},[fitScale,schedule]);
 const topView=useCallback(()=>{cam.current={...cam.current,yaw:0,pitch:0};schedule();},[schedule]);
 const rotate=useCallback((dyaw:number,dpitch:number)=>{const c=cam.current;cam.current={...c,yaw:c.yaw+dyaw,pitch:clamp(c.pitch+dpitch,-1.4,1.4)};schedule();},[schedule]);

 // The canvas fills its stage; the universe is centred and fitted in the area the floating header and panel leave open.
 useEffect(()=>{const el=canvas.current,box=wrap.current;if(!el||!box)return;
  const resize=()=>{const dpr=Math.min(2,window.devicePixelRatio||1),w=box.clientWidth,h=box.clientHeight;size.current={w,h,dpr};el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);el.style.width=w+'px';el.style.height=h+'px';
   const stage=box.getBoundingClientRect(),header=document.querySelector('.atlas-header')?.getBoundingClientRect(),side=document.querySelector('.universe-panel')?.getBoundingClientRect();
   let left=0,top=Math.max(0,(header?.bottom??stage.top)-stage.top),right=w,bottom=h;
   if(side&&side.width&&side.height){if(side.top-stage.top>h*.35)bottom=Math.min(bottom,side.top-stage.top-8);else right=Math.min(right,side.left-stage.left-8);}
   area.current={x:(left+right)/2,y:(top+bottom)/2,w:Math.max(80,right-left),h:Math.max(80,bottom-top)};cam.current.fit=fitScale();schedule();};
  const observer=new ResizeObserver(resize);observer.observe(box);const side=document.querySelector('.universe-panel');if(side)observer.observe(side);resize();return()=>observer.disconnect();},[fitScale,schedule]);

 // Fly to a position (selection from the panel, search, or a link): centre it and zoom in.
 useEffect(()=>{if(!focus||focus.node<0)return;const c=cam.current,{x,y,depth}=data.nodes,i=focus.node,z=-DEPTH_Z*depth[i];
  const zoom=Math.max(c.zoom,focus.zoom),s=c.fit*zoom,x1=x[i]*Math.cos(c.yaw)-y[i]*Math.sin(c.yaw),y1=x[i]*Math.sin(c.yaw)+y[i]*Math.cos(c.yaw),y2=y1*Math.cos(c.pitch)-z*Math.sin(c.pitch);
  const target={zoom,panX:-x1*s,panY:-y2*s},origin={...c};
  if(flight.current)cancelAnimationFrame(flight.current);
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){cam.current={...c,...target};schedule();return;}
  const start=performance.now();const step=(now:number)=>{const t=Math.min(1,(now-start)/550),e=t*t*(3-2*t);cam.current={...cam.current,zoom:origin.zoom+(target.zoom-origin.zoom)*e,panX:origin.panX+(target.panX-origin.panX)*e,panY:origin.panY+(target.panY-origin.panY)*e};draw();flight.current=t<1?requestAnimationFrame(step):0;};
  flight.current=requestAnimationFrame(step);
 },[focus,data,draw,schedule]);

 const zoomAt=useCallback((factor:number,sx?:number,sy?:number)=>{const c=cam.current,a=area.current,px=sx??a.x,py=sy??a.y,s=c.fit*c.zoom,zoom=clamp(c.zoom*factor,.6,40),s2=c.fit*zoom;
  const qx=(px-a.x-c.panX)/s,qy=(py-a.y-c.panY)/s;cam.current={...c,zoom,panX:px-a.x-qx*s2,panY:py-a.y-qy*s2};schedule();},[schedule]);
 useEffect(()=>{const el=canvas.current;if(!el)return;const wheel=(e:WheelEvent)=>{e.preventDefault();const r=el.getBoundingClientRect();zoomAt(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top);};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[zoomAt]);

 const nearest=(px:number,py:number)=>{const P=projected.current;if(P.x.length!==N)return -1;let best=-1,bestD=144;for(let i=0;i<N;i++){const dx=P.x[i]-px,dy=P.y[i]-py,d=dx*dx+dy*dy;if(d<bestD){bestD=d;best=i;}}return best;};
 const labelAt=(px:number,py:number)=>labels.current.find(b=>px>=b.x&&px<=b.x+b.w&&py>=b.y&&py<=b.y+b.h);
 function down(e:React.PointerEvent<HTMLCanvasElement>){
  // Plain drag pans (as before); right-drag or Alt/Option-drag rotates in 3D.
  const mode=e.button===2||e.altKey?'rotate':'pan';drag.current={x:e.clientX,y:e.clientY,mode,start:{...cam.current},moved:false,button:e.button};e.currentTarget.setPointerCapture(e.pointerId);
  if(flight.current){cancelAnimationFrame(flight.current);flight.current=0;}
 }
 function move(e:React.PointerEvent<HTMLCanvasElement>){
  const r=e.currentTarget.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,d=drag.current;
  if(d&&e.buttons){const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>4)d.moved=true;if(d.moved){
   cam.current=d.mode==='pan'?{...cam.current,panX:d.start.panX+dx,panY:d.start.panY+dy}:{...cam.current,yaw:d.start.yaw+dx*.006,pitch:clamp(d.start.pitch+dy*.006,-1.4,1.4)};
   hoverRef.current=-1;setHover(null);schedule();return;}}
  // A label under the pointer wins, exactly as it does for clicks, so the tooltip matches the click.
  const label=labelAt(px,py),i=label?label.i:nearest(px,py);if(i!==hoverRef.current){hoverRef.current=i;schedule();}setHover(i>=0?{i,x:px,y:py,label}:null);
 }
 function up(e:React.PointerEvent<HTMLCanvasElement>){
  const d=drag.current;drag.current=null;if(!d||d.moved||d.button!==0)return;const r=e.currentTarget.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
  const label=labelAt(px,py);if(label){onPick(label.pick);return;}const i=nearest(px,py);onPick(i>=0?{kind:'node',node:i}:{kind:'clear'});
 }
 function keys(e:React.KeyboardEvent){const c=cam.current,step=60;
  if(e.shiftKey&&e.key.startsWith('Arrow'))rotate(e.key==='ArrowLeft'?-STEP_YAW/2:e.key==='ArrowRight'?STEP_YAW/2:0,e.key==='ArrowUp'?-STEP_PITCH/2:e.key==='ArrowDown'?STEP_PITCH/2:0);
  else if(e.key.startsWith('Arrow')){cam.current={...c,panX:c.panX+(e.key==='ArrowLeft'?step:e.key==='ArrowRight'?-step:0),panY:c.panY+(e.key==='ArrowUp'?step:e.key==='ArrowDown'?-step:0)};schedule();}
  else if(e.key==='+'||e.key==='=')zoomAt(1.35);else if(e.key==='-')zoomAt(1/1.35);else if(e.key==='0')showEverything();else if(e.key==='t'||e.key==='T')topView();else return;e.preventDefault();}

 const tip=hover?(()=>{const i=hover.i,named=model.names(i),moves=model.path(i),fam=data.nodes.family[i]>=0?data.families[data.nodes.family[i]]:null,label=hover.label?.pick;
  if(label?.kind==='family'){const f=data.families[label.family];return <><strong>{f.name}</strong><small>Click to light up this family · {f.lines} lines</small></>;}
  return <>{landmarks.has(i)&&<span className="tip-landmark">✦ {landmarks.get(i)}</span>}{traps.has(i)&&<span className="tip-trap">⚑ {traps.get(i)}</span>}
   <strong>{i===0?'Starting position':named[0]??`${fam?.name??'Opening'} · unnamed position`}</strong>{named.length>1&&<span className="tip-aka">also {named.slice(1,3).join(' · ')}{named.length>3?` +${named.length-3}`:''}</span>}
   {moves.length>0&&<code>{(moves.length>16?'… ':'')+notation(moves).split(' ').slice(moves.length>16?-24:0).join(' ')}</code>}
   <small>{i===0?'Click to select everything':'Click to light up this opening'}</small></>;})():null;
 return <div className="universe-stage" ref={wrap}>
  <canvas data-route-ply={routeHighlight?.ply} data-route-color={routeHighlight?.color} ref={canvas} tabIndex={0} role="img" aria-label={`3D map of all ${data.totals.positions.toLocaleString()} opening positions and ${data.totals.moves.toLocaleString()} moves in ${data.totals.families} families. Drag to pan; right-drag or Alt-drag to rotate. Use the panel to search and select.`}
   onPointerDown={down} onPointerMove={move} onPointerUp={up} onContextMenu={e=>e.preventDefault()} onPointerLeave={()=>{hoverRef.current=-1;setHover(null);schedule();}} onKeyDown={keys}/>
  {tip&&<div className="universe-tip" role="tooltip" style={{left:Math.min(hover!.x+16,size.current.w-300),top:Math.min(hover!.y+16,size.current.h-140)}}>{tip}</div>}
  <div className="universe-tools" role="group" aria-label="View controls">
   <button aria-label="Rotate left" title="Rotate left (Shift+←)" onClick={()=>rotate(-STEP_YAW,0)}>⟲</button><button aria-label="Rotate right" title="Rotate right (Shift+→)" onClick={()=>rotate(STEP_YAW,0)}>⟳</button>
   <button aria-label="Tilt up" title="Tilt (Shift+↑)" onClick={()=>rotate(0,-STEP_PITCH)}>⤒</button><button aria-label="Tilt down" title="Tilt (Shift+↓)" onClick={()=>rotate(0,STEP_PITCH)}>⤓</button>
   <button onClick={topView} title="Flat top view (T)">Top view</button><button aria-label="Zoom in" onClick={()=>zoomAt(1.4)}>+</button><button aria-label="Zoom out" onClick={()=>zoomAt(1/1.4)}>−</button><button onClick={showEverything} title="Fit everything (0)">Show everything</button>
  </div>
  <p className="universe-legend"><i className="dot gold"/>Featured <i className="dot lavender"/>Transposition <span>Drag to pan · right-drag or Alt-drag to rotate · scroll to zoom · click to light up</span></p>
 </div>;
}
