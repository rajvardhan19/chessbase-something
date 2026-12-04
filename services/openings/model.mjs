import {Chess} from 'chess.js';
import {createHash} from 'node:crypto';
export function positionKey(fen){return new Chess(fen).fen().split(' ').slice(0,4).join(' ');}
export function replay(pgn){const c=new Chess(),positions=[{ply:0,fen:c.fen(),san:null,uci:null}];for(const san of pgn.replace(/\d+\.(\.\.)?/g,'').trim().split(/\s+/).filter(Boolean)){const m=c.move(san);positions.push({ply:positions.length,fen:c.fen(),san:m.san,uci:m.from+m.to+(m.promotion??'')});}return positions;}
export function compileCatalog(catalog){
 const ids=new Set(),nodes=new Map(),edges=new Map(),games=[],annotations={},repertoireSides={};
 if(!catalog.id||!Array.isArray(catalog.lines)||!catalog.lines.length)throw new Error('Catalog requires an id and lines');
 for(const line of catalog.lines){
  if(!line.id||ids.has(line.id))throw new Error('Missing or duplicate line id');ids.add(line.id);
  if(!line.name||!line.source||!line.license)throw new Error('Every line needs a name, source and license');
  const full=replay(line.pgn),landmark=line.landmarkPly;
  if(landmark!==undefined&&(!Number.isInteger(landmark)||landmark<0||landmark>=full.length))throw new Error('Invalid landmark ply');
  const positions=landmark===undefined?full:full.slice(0,landmark+1);
  const game={id:line.id,name:line.name,source:line.source,license:line.license,kind:line.kind,positions,white:line.white??'',black:line.black??'',date:line.year??''};games.push(game);
  if(line.side){if(!['white','black'].includes(line.side))throw new Error('Invalid repertoire side');repertoireSides[line.id]=line.side;}
  const moves=[];let prev;
  for(const p of positions){const id=positionKey(p.fen);if(p.san)moves.push(p.san);let node=nodes.get(id);if(!node){node={id,fen:p.fen,depth:p.ply,label:p.san??'Start',games:[],routes:[],transposition:false,x:0,y:0,z:0};nodes.set(id,node);}node.depth=Math.min(node.depth,p.ply);if(!node.games.includes(line.id))node.games.push(line.id);node.routes.push({gameId:line.id,ply:p.ply,moves:[...moves]});if(prev){const edgeId=prev+'|'+p.uci;let edge=edges.get(edgeId);if(!edge){edge={from:prev,to:id,move:p.san,uci:p.uci,games:[]};edges.set(edgeId,edge);}if(edge.to!==id)throw new Error('Conflicting legal move');if(!edge.games.includes(line.id))edge.games.push(line.id);}prev=id;}
  const end=positionKey(positions.at(-1).fen);annotations[end]??={names:[],stories:[]};
  if(line.kind==='opening')annotations[end].names.push(line.name);
  // Famous games and opening traps both become "try it" stories at their landmark position.
  if(line.kind==='historic'||line.kind==='trap')annotations[end].stories.push({id:line.id,kind:line.kind,title:line.name,players:line.kind==='trap'?'Opening trap':`${line.white} vs ${line.black}`,year:line.year??'',...(line.place?{place:line.place}:{}),...(line.keyMove?{keyMove:line.keyMove}:{}),description:line.description,source:line.source,ply:landmark,positions:full});
 }
 const lanes=new Map(games.map((g,i)=>[g.id,i]));for(const node of nodes.values()){node.transposition=new Set(node.routes.map(r=>r.moves.join(' '))).size>1;const lane=node.games.reduce((sum,id)=>sum+lanes.get(id),0)/node.games.length,angle=lane/games.length*Math.PI*2,spread=Math.min(node.depth/5,1)*210;node.x=(Math.sqrt(node.depth/40)-.5)*720;node.y=Math.sin(angle)*spread;node.z=Math.cos(angle)*spread;}
 return {graph:{nodes:[...nodes.values()],edges:[...edges.values()],games,maxPly:Math.max(40,...games.map(g=>g.positions.length-1))},annotations,repertoireSides,collection:catalog.name};
}
export function snapshotId(catalog){return catalog.id+':'+createHash('sha256').update('opening-schema-v1\n'+JSON.stringify(catalog)).digest('hex');}
