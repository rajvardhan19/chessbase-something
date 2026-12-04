// Pure graph helpers for the whole-universe explorer (unit-tested in apps/web/tests).
import type {HistoricStory} from '../../lib/opening-types';
import {moveQuery,moveTokens} from '../../../../../services/openings/catalog-view.mjs';

export type Side='w'|'b';
export type UniverseData={
 revision:string;layout:number;maxDepth:number;radii:number[];
 totals:{positions:number;moves:number;named:number;families:number;namedLines:number};
 families:{name:string;lines:number;root:number;featured:boolean;side:Side}[];
 names:string[];ecos:string[];landmarks:{node:number;title:string;story:HistoricStory}[];featuredNodes:number[];links:[number,number,string][];
 nodes:{key:string[];depth:number[];x:number[];y:number[];parent:number[];san:(string|null)[];family:number[];name:number[]};
 storage:{backend:string;revision:string};
};
export type Edge={to:number;san:string};
export type SearchResult=
 |{kind:'empty'}
 |{kind:'moves';node:number;moves:string[];matched:number;requested:number}
 |{kind:'moves-anywhere';nodes:number[];moves:string[]}
 |{kind:'name';nodes:number[];families:number[]};

export const notation=(moves:string[])=>moves.map((m,i)=>`${i%2===0?`${i/2+1}. `:''}${m}`).join(' ');
const sanKey=(san:string)=>moveTokens(san)[0]??'';

export function buildModel(data:UniverseData){
 const N=data.nodes.key.length,{parent,san,family,name}=data.nodes;
 const out:Edge[][]=Array.from({length:N},()=>[]),incoming:{from:number;san:string;tree:boolean}[][]=Array.from({length:N},()=>[]);
 for(let i=1;i<N;i++){out[parent[i]].push({to:i,san:san[i]!});incoming[i].push({from:parent[i],san:san[i]!,tree:true});}
 for(const [a,b,s] of data.links){out[a].push({to:b,san:s});incoming[b].push({from:a,san:s,tree:false});}
 const index=new Map(data.nodes.key.map((k,i)=>[k,i]));
 const path=(i:number)=>{const moves:string[]=[];for(let n=i;n>0;n=parent[n])moves.push(san[n]!);return moves.reverse();};
 const names=(i:number)=>name[i]>=0?data.names[name[i]].split(' / '):[];
 const sideOfNode=(i:number):Side|null=>family[i]>=0?data.families[family[i]].side:null;

 /** Every position reachable from i (all continuations, through transpositions too), including i. */
 const descendants=(i:number)=>{const seen=new Uint8Array(N),stack=[i];seen[i]=1;while(stack.length){const n=stack.pop()!;for(const e of out[n])if(!seen[e.to]){seen[e.to]=1;stack.push(e.to);}}return seen;};
 /** The moves from the start to i plus everything that continues from it. */
 const branch=(i:number)=>{const mask=descendants(i);for(let n=i;n>=0;n=parent[n])mask[n]=1;return mask;};
 const familyMask=(f:number)=>{const mask=new Uint8Array(N);for(let i=0;i<N;i++)if(family[i]===f)mask[i]=1;return mask;};
 const sideMask=(side:Side)=>{const mask=new Uint8Array(N);for(let i=0;i<N;i++)if(sideOfNode(i)===side)mask[i]=1;return mask;};
 const firstMoveNode=(move:string)=>out[0].find(e=>sanKey(e.san)===sanKey(move))?.to??-1;
 const firstMoveMask=(move:string)=>{const n=firstMoveNode(move);return n<0?new Uint8Array(N):branch(n);};
 const withPaths=(nodes:number[])=>{const mask=new Uint8Array(N);for(const i of nodes)for(let n=i;n>=0;n=parent[n])mask[n]=1;return mask;};

 /** Follow SAN moves from the start through every stored move (tree and transposition links). */
 const walk=(moves:string[])=>{let node=0,matched=0;for(const m of moves){const next=out[node].find(e=>sanKey(e.san)===sanKey(m));if(!next)break;node=next.to;matched++;}return {node,matched};};

 /** Names, ECO codes, or a move sequence (prefix from the start, else anywhere along a line). */
 const search=(query:string,limit=60):SearchResult=>{
  const q=query.trim();if(!q)return {kind:'empty'};
  const moves=moveQuery(q) as string[]|null;
  if(moves){
   const {node,matched}=walk(moves);
   if(matched>0)return {kind:'moves',node,moves:path(node),matched,requested:moves.length};
   const hits:number[]=[];
   for(let i=1;i<N&&hits.length<limit;i++){const line=path(i).map(sanKey);if(line.length>=moves.length&&moves.every((m,j)=>line[line.length-moves.length+j]===m))hits.push(i);}
   return {kind:'moves-anywhere',nodes:hits,moves};
  }
  const lower=q.toLocaleLowerCase(),upper=q.toUpperCase(),isEco=/^[A-E]\d{0,2}$/.test(upper);
  const nodes:number[]=[];
  for(let i=0;i<N;i++){if(name[i]<0)continue;const text=data.names[name[i]].toLocaleLowerCase(),eco=data.ecos[name[i]]??'';
   if(text.includes(lower)||(isEco&&eco.split(', ').some(code=>code.startsWith(upper))))nodes.push(i);}
  nodes.sort((a,b)=>data.nodes.depth[a]-data.nodes.depth[b]||(data.names[name[a]]<data.names[name[b]]?-1:1));
  const families=data.families.map((f,i)=>({f,i})).filter(({f})=>f.name.toLocaleLowerCase().includes(lower)).map(({i})=>i);
  return {kind:'name',nodes:nodes.slice(0,limit),families};
 };

 /** Named positions in i's branch below it, shallowest first. */
 const namedBelow=(i:number)=>{const mask=descendants(i),list:number[]=[];for(let n=0;n<N;n++)if(mask[n]&&n!==i&&name[n]>=0)list.push(n);return list.sort((a,b)=>data.nodes.depth[a]-data.nodes.depth[b]||(data.names[name[a]]<data.names[name[b]]?-1:1));};
 /** Distinct move orders into i: the drawn route plus every transposition link. */
 const routesInto=(i:number)=>incoming[i].map(e=>[...path(e.from),e.san]);
 const junctions=()=>{const list:number[]=[];for(let i=1;i<N;i++)if(incoming[i].length>1)list.push(i);return list.sort((a,b)=>data.nodes.depth[a]-data.nodes.depth[b]);};

 return {N,out,incoming,index,path,names,sideOfNode,descendants,branch,familyMask,sideMask,firstMoveNode,firstMoveMask,withPaths,walk,search,namedBelow,routesInto,junctions};
}
export type UniverseModel=ReturnType<typeof buildModel>;
