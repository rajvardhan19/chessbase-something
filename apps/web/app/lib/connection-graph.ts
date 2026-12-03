import {Chess} from 'chess.js';
import type {ChampionshipRound} from './championship.ts';
export interface GraphGame {id:string;name:string;white:string;black:string;whiteId:string;blackId:string;source:string;date:string;license:string;reviewed:boolean;issues:string[];positions:{ply:number;san:string|null;fen:string;uci:string|null}[]}
export interface PositionNode {id:string;fen:string;depth:number;label:string;games:string[];routes:{gameId:string;ply:number;moves:string[]}[];transposition:boolean;x:number;y:number;z:number}
export interface PositionEdge {from:string;to:string;move:string;games:string[]}
export interface ConnectionGraph {nodes:PositionNode[];edges:PositionEdge[];games:GraphGame[];maxPly:number}
/** Chess.js omits an en passant target when no legal capture exists; clocks aren't position identity. */
export function positionIdentity(fen:string){return new Chess(fen).fen().split(' ').slice(0,4).join(' ');}
export function buildConnectionGraph(records:ChampionshipRound[],maxPly=20):ConnectionGraph {
 const nodes=new Map<string,PositionNode>();const edges=new Map<string,PositionEdge>();const games:GraphGame[]=[];
 for(const game of records){
  const chess=new Chess();const validated=[{ply:0,san:null as string|null,uci:null as string|null,fen:chess.fen()}];
  // Only validated standard-start records enter this opening map.
  if(!game.positions.length || positionIdentity(game.positions[0].fen)!==positionIdentity(chess.fen()))continue;
  let valid=true;
  for(const p of game.positions.slice(1,maxPly+1)){try{const move=chess.move(p.san!);if(positionIdentity(chess.fen())!==positionIdentity(p.fen)){valid=false;break;}validated.push({ply:validated.length,san:move.san,uci:move.from+move.to+(move.promotion??''),fen:chess.fen()});}catch{valid=false;break;}}
  if(!valid)continue;
  games.push({id:game.id,name:game.name,white:game.white.name,black:game.black.name,whiteId:game.white.fideId,blackId:game.black.fideId,source:game.source,date:game.reportedDate,license:game.attribution.license,reviewed:true,issues:game.issues,positions:validated});
  const moves:string[]=[];let prior:string|undefined;
  for(const p of validated){if(p.san)moves.push(p.san);const id=positionIdentity(p.fen);let node=nodes.get(id);
   if(!node){node={id,fen:p.fen,depth:p.ply,label:p.san??'Start',games:[],routes:[],transposition:false,x:0,y:0,z:0};nodes.set(id,node);}
   node.depth=Math.min(node.depth,p.ply);if(!node.games.includes(game.id))node.games.push(game.id);node.routes.push({gameId:game.id,ply:p.ply,moves:[...moves]});
   if(prior){const key=prior+'|'+id;let edge=edges.get(key);if(!edge){edge={from:prior,to:id,move:p.san!,games:[]};edges.set(key,edge);}if(!edge.games.includes(game.id))edge.games.push(game.id);}prior=id;
  }
 }
 const lanes=new Map(games.map((g,i)=>[g.id,i]));
 for(const node of nodes.values()){
  node.transposition=new Set(node.routes.map(r=>r.moves.join(' '))).size>1;
  const lane=node.games.reduce((n,id)=>n+(lanes.get(id)??0),0)/node.games.length;
  const angle=lane/Math.max(1,games.length)*Math.PI*2;
  const spread=Math.min(node.depth/5,1)*200;
  node.x=(node.depth-maxPly/2)*35;node.y=Math.sin(angle)*spread;node.z=Math.cos(angle)*spread;
 }
 return {nodes:[...nodes.values()],edges:[...edges.values()],games,maxPly};
}
