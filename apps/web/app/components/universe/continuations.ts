import {Chess} from 'chess.js';
export type Continuation={san:string;uci:string;key:string;node:number};
/** Validate the graph's outgoing moves against the exact position before drawing. */
export function legalContinuations(key:string,edges:{san:string;to:number}[],keys:string[]):Continuation[]{
 return edges.map(edge=>{
  const board=new Chess(key+' 0 1'),move=board.move(edge.san);
  if(board.fen().split(' ').slice(0,4).join(' ')!==keys[edge.to])throw new Error('Continuation does not match its graph destination');
  return {san:move.san,uci:move.from+move.to+(move.promotion??''),key:keys[edge.to],node:edge.to};
 }).sort((a,b)=>a.san.localeCompare(b.san));
}
export function squareCenter(square:string,flipped:boolean){
 const file=square.charCodeAt(0)-97,rank=Number(square[1])-1;
 return flipped?{x:7-file+.5,y:rank+.5}:{x:file+.5,y:7-rank+.5};
}
export function arrowPath(uci:string,flipped:boolean,offset=0){
 const a=squareCenter(uci.slice(0,2),flipped),b=squareCenter(uci.slice(2,4),flipped),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
 const end={x:b.x-dx/len*.18,y:b.y-dy/len*.18};
 return `M ${a.x} ${a.y} Q ${(a.x+b.x)/2-dy/len*offset} ${(a.y+b.y)/2+dx/len*offset} ${end.x} ${end.y}`;
}
