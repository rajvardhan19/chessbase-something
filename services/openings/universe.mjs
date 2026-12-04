// Whole-catalog "universe" layout: every stored position at once, as a radial tree.
// Input is the slim graph (positions with depth, legal-move edges with SAN, opening
// names per position); output is a compact columnar payload for a canvas renderer.
// Pure and deterministic: the same catalog revision always yields the same picture.
import {FEATURED_OPENINGS} from './catalog-view.mjs';

// Radius grows with the square root of ply depth: the crowded middle plies (6-12, ~600
// positions each) get room, while deep historic games still fit on the same map.
const UNIT=350;
export const radius=depth=>UNIT*Math.sqrt(depth);
// Bump when the layout algorithm changes, so caches keyed by catalog revision are refreshed.
export const LAYOUT_VERSION=3;
export const familyOf=name=>name.split(':')[0].trim();

// Approximate "whose opening is it": a presentation aid for the White/Black perspective, not
// chess evidence. Family names usually say it (Defense, Declined, Countergambit → Black;
// Attack, System, Opening → White); otherwise the side that made the move reaching the
// family's first named position. "Game" families such as Four Knights stay approximate.
const BLACK_WORDS=/\b(defen[cs]e|counter-?gambit|declined|accepted|refused)\b/i,WHITE_WORDS=/\b(attack|system|opening)\b/i;
/** @param {string} family @param {'w'|'b'} rootSideToMove @returns {'w'|'b'} */
export function sideOf(family,rootSideToMove){if(BLACK_WORDS.test(family))return 'b';if(WHITE_WORDS.test(family))return 'w';return rootSideToMove==='w'?'b':'w';}

/**
 * @param {{revision:string, nodes:{id:string,depth:number}[], edges:{from:string,to:string,san:string}[],
 *          annotations:Record<string,{names:string[],stories:{title:string}[]}>, eco?:Record<string,string[]>}} input
 *        `eco` maps opening names to ECO codes (from the server-local catalog index).
 */
export function buildUniverse({revision,nodes,edges,annotations,eco={}}){
 const order=[...nodes].sort((a,b)=>a.depth-b.depth||(a.id<b.id?-1:a.id>b.id?1:0));
 const index=new Map(order.map((n,i)=>[n.id,i])),N=order.length;
 if(!N||order[0].depth!==0)throw new Error('Universe needs the starting position');
 const incoming=Array.from({length:N},()=>[]);
 for(const e of edges){const a=index.get(e.from),b=index.get(e.to);if(a===undefined||b===undefined)throw new Error('Edge references an unknown position');incoming[b].push({a,san:e.san});}

 // Spanning tree: each position hangs from its shallowest predecessor (ties: SAN, then key).
 // Other incoming moves are transpositions, drawn as cross-links.
 const parent=new Int32Array(N).fill(-1),san=new Array(N).fill(null),links=[];
 for(let i=1;i<N;i++){
  const options=incoming[i];if(!options.length)throw new Error(`Position without a route: ${order[i].id}`);
  const best=options.reduce((p,c)=>{const d=order[c.a].depth-order[p.a].depth;return d<0||(d===0&&(c.san<p.san||(c.san===p.san&&order[c.a].id<order[p.a].id)))?c:p;});
  if(order[best.a].depth>=order[i].depth)throw new Error('Predecessor is not shallower');
  parent[i]=best.a;san[i]=best.san;
  for(const o of options)if(o!==best)links.push([o.a,i,o.san]);
 }

 // Families: a named position belongs to its own family; others inherit from the tree parent.
 const names=[],nameOf=new Int32Array(N).fill(-1),landmarks=[],familyNames=new Map();
 const featuredNames=new Set(FEATURED_OPENINGS),featuredFamilies=new Set(FEATURED_OPENINGS.map(familyOf)),featuredNodes=[],featuredSeen=new Set();
 const family=new Array(N).fill('');
 for(let i=0;i<N;i++){
  const a=annotations[order[i].id],own=a?.names?.length?a.names:null;
  if(own){
   const preferred=own.find(n=>featuredNames.has(n))??[...own].sort((x,y)=>x.length-y.length||(x<y?-1:1))[0];
   nameOf[i]=names.push(own.includes(preferred)?[preferred,...own.filter(n=>n!==preferred)].join(' / '):own.join(' / '))-1;
   family[i]=familyOf(preferred);
   for(const n of own){const f=familyOf(n);familyNames.set(f,(familyNames.get(f)??0)+1);}
   // Each featured name is pinned once, at its shallowest position (Lichess reuses names across move orders).
   for(const n of own)if(featuredNames.has(n)&&!featuredSeen.has(n)){featuredSeen.add(n);featuredNodes.push(i);}
  }else if(parent[i]>=0)family[i]=family[parent[i]];
  for(const story of a?.stories??[])landmarks.push({node:i,title:story.title,story});
 }

 // Angular span proportional to the number of leaf positions beneath; siblings grouped by family.
 const children=Array.from({length:N},()=>[]);
 for(let i=1;i<N;i++)children[parent[i]].push(i);
 for(const list of children)list.sort((x,y)=>(family[x]<family[y]?-1:family[x]>family[y]?1:0)||(san[x]<san[y]?-1:1));
 const leaves=new Float64Array(N);
 for(let i=N-1;i>=0;i--)leaves[i]=children[i].length?children[i].reduce((s,c)=>s+leaves[c],0):1;
 const angle=new Float64Array(N),x=new Array(N),y=new Array(N);
 const place=(i,from,to)=>{angle[i]=(from+to)/2;let at=from;for(const c of children[i]){const span=(to-from)*leaves[c]/leaves[i];place(c,at,at+span);at+=span;}};
 // Recursion depth equals ply depth (at most ~40 for opening lines).
 place(0,-Math.PI/2,Math.PI*1.5);
 for(let i=0;i<N;i++){const r=radius(order[i].depth);x[i]=Math.round(Math.cos(angle[i])*r*10)/10;y[i]=Math.round(Math.sin(angle[i])*r*10)/10;}

 // Family anchors: the shallowest position that carries the family's own name.
 const families=[...familyNames.entries()].map(([name,lines])=>{let root=-1;for(let i=0;i<N;i++)if(family[i]===name&&nameOf[i]>=0&&familyOf(names[nameOf[i]].split(' / ')[0])===name){root=i;break;}return {name,lines,root,featured:featuredFamilies.has(name)};})
  .filter(f=>f.root>=0).map(f=>({...f,side:sideOf(f.name,order[f.root].id.split(' ')[1])})).sort((a,b)=>Number(b.featured)-Number(a.featured)||b.lines-a.lines||(a.name<b.name?-1:1));
 const ecos=names.map(joined=>[...new Set(joined.split(' / ').flatMap(n=>eco[n]??[]))].sort().join(', '));
 const familyIndex=new Map(families.map((f,i)=>[f.name,i]));
 return {
  revision,layout:LAYOUT_VERSION,maxDepth:order[N-1].depth,radii:Array.from({length:order[N-1].depth+1},(_,d)=>Math.round(radius(d))),
  totals:{positions:N,moves:edges.length,named:names.length,families:families.length,namedLines:[...familyNames.values()].reduce((s,n)=>s+n,0)},
  families,names,ecos,landmarks,featuredNodes,links,
  nodes:{key:order.map(n=>n.id),depth:order.map(n=>n.depth),x,y,parent:[...parent],san,family:family.map(f=>familyIndex.get(f)??-1),name:[...nameOf]},
 };
}

/** Move path from the start to a node in SAN, following the layout tree. */
export function pathTo(universe,i){const moves=[];for(let n=i;n>0;n=universe.nodes.parent[n])moves.push(universe.nodes.san[n]);return moves.reverse();}
