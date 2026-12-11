import {Chess} from 'chess.js';
import {Database} from '@relate/relate';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {compileCatalog,positionKey} from './model.mjs';
import {RELATE_SCHEMA_VERSION} from './relate.mjs';

/** Immutable directory store, opened read-only. One connection per request. */
export class RelateOpeningStore {
 constructor(path,expectedRevision) {
  this.path=resolve(path);this.expectedRevision=expectedRevision;
  if(!existsSync(this.path))throw new Error('Relate store missing; run npm run openings:import:relate');
  this.db=Database.open(this.path,{readOnly:true});
 }
 close(){this.db.close();}
 async session(work){const c=this.db.connect();try{return await work(c);}finally{c.close();}}
 async head(c,id){
  const rows=(await c.queryAsync('MATCH (c:Catalog {id:$id}) RETURN c.revision AS revision,c.schemaVersion AS version',{id})).rows;
  if(rows.length!==1||rows[0].version!==RELATE_SCHEMA_VERSION)throw new Error('Relate catalog missing or unsupported schema');
  if(this.expectedRevision&&rows[0].revision!==this.expectedRevision)throw new Error('Relate catalog differs from bundled search index; import current catalog to a new path');
  return rows[0].revision;
 }
 async activeRevision(id){return this.session(c=>this.head(c,id));}
 async metadata(c){
  if(!this.notes){
   const rows=(await c.queryAsync('MATCH (:Catalog)-[:HAS_LINE]->(l:OpeningLine) RETURN l.metadata AS metadata ORDER BY l.id')).rows;
   const lines=rows.map(r=>JSON.parse(r.metadata));
   // Metadata/landmark replay only. All displayed topology comes from graph queries.
   this.notes={lines,annotations:compileCatalog({id:'annotations',lines}).annotations};
  }
  return this.notes;
 }
 async universe(id){return this.session(async c=>{
  const revision=await this.head(c,id);
  const nodes=(await c.queryAsync('MATCH (p:Position) RETURN p.key AS id,p.depth AS depth')).rows;
  const edges=(await c.queryAsync('MATCH (a:Position)-[m:LEGAL_MOVE]->(b:Position) RETURN a.key AS from,b.key AS to,m.san AS san')).rows;
  const {annotations}=await this.metadata(c);
  return {revision,nodes,edges,annotations};
 });}
 async neighbors(fen,id,limit=64){
  const key=positionKey(fen);
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Limit must be 1–100');
  return this.session(async c=>{await this.head(c,id);return (await c.queryAsync('MATCH (:Position {key:$key})-[m:LEGAL_MOVE]->(p:Position) RETURN p.key AS position,m.san AS san,m.uci AS uci,m.lines AS lines ORDER BY san LIMIT $limit',{key,limit})).rows;});
 }
 async routesTo(fen,id,limit=8){
  const key=positionKey(fen);
  if(!Number.isInteger(limit)||limit<1||limit>8)throw new Error('Route limit must be 1–8');
  return this.session(async c=>{
   const revision=await this.head(c,id);
   const candidates=(await c.queryAsync(`MATCH (l:OpeningLine)-[:HAS_OCCURRENCE]->(o:PositionOccurrence)-[:AT_POSITION]->(:Position {key:$key})
    RETURN l.id AS id,l.metadata AS metadata,o.ply AS ply ORDER BY ply,id LIMIT 257`,{key})).rows;
   const routes=[],seen=new Set();
   for(const candidate of candidates.slice(0,256)){
    const rows=(await c.queryAsync(`MATCH (:OpeningLine {id:$id})-[:HAS_OCCURRENCE]->(o:PositionOccurrence)-[:AT_POSITION]->(p:Position)
     WHERE o.ply <= $ply RETURN o.ply AS ply,o.fen AS fen,o.san AS san,o.uci AS uci,p.key AS key ORDER BY ply`,{id:candidate.id,ply:candidate.ply})).rows;
    if(rows.length!==candidate.ply+1)throw new Error('Incomplete stored route');
    const signature=rows.slice(1).map(r=>r.uci).join(' ');if(seen.has(signature))continue;
    const board=new Chess();
    for(let i=0;i<rows.length;i++){
     const r=rows[i];if(r.ply!==i)throw new Error('Invalid route ordering');
     if(i){const move=board.move({from:r.uci.slice(0,2),to:r.uci.slice(2,4),promotion:r.uci[4]});if(move.san!==r.san)throw new Error('Invalid stored move notation');}
     if(board.fen()!==r.fen||positionKey(board.fen())!==r.key)throw new Error('Stored route failed legal replay');
    }
    if(positionKey(board.fen())!==key)throw new Error('Route does not reach target');
    const metadata=JSON.parse(candidate.metadata);seen.add(signature);
    routes.push({id:JSON.stringify([candidate.id,candidate.ply]),name:metadata.name,source:metadata.source,license:metadata.license,positions:rows});
    if(routes.length===limit)break;
   }
   return {target:key,routes,revision,backend:'relate',bounded:true,candidateLimit:256,routeLimit:limit};
  });
 }
 async readCatalog(id,lineIds=null){return this.session(async c=>{
  const revision=await this.head(c,id),{annotations:allNotes,lines}=await this.metadata(c);
  const rows=(await c.queryAsync(`MATCH (l:OpeningLine)-[:HAS_OCCURRENCE]->(o:PositionOccurrence)-[:AT_POSITION]->(p:Position)
   WHERE $ids IS NULL OR l.id IN $ids
   RETURN l.id AS line,p.key AS key,p.depth AS depth,o.ply AS ply,o.fen AS fen,o.san AS san,o.uci AS uci ORDER BY line,ply`,{ids:lineIds})).rows;
  const edges=(await c.queryAsync(`MATCH (a:Position)-[m:LEGAL_MOVE]->(b:Position)
   WHERE $ids IS NULL OR any(line IN m.lines WHERE line IN $ids)
   RETURN a.key AS from,b.key AS to,m.san AS move,m.uci AS uci,m.lines AS games ORDER BY from,uci`,{ids:lineIds})).rows;
  const byLine=new Map(lines.map(l=>[l.id,l])),nodes=new Map(),games=new Map(),repertoireSides={},annotations={};
  for(const r of rows){
   if(!games.has(r.line)){const l=byLine.get(r.line);games.set(r.line,{id:l.id,name:l.name,source:l.source,license:l.license,kind:l.kind,white:l.white??'',black:l.black??'',date:l.year??'',positions:[]});if(l.side)repertoireSides[l.id]=l.side;}
   const g=games.get(r.line);g.positions.push({ply:r.ply,fen:r.fen,san:r.san||null,uci:r.uci||null});
   if(!nodes.has(r.key))nodes.set(r.key,{id:r.key,fen:r.fen,depth:r.depth,label:r.san||'Start',x:0,y:0,z:0,games:[],routes:[],transposition:false});
   const n=nodes.get(r.key);if(!n.games.includes(r.line))n.games.push(r.line);
   n.routes.push({gameId:r.line,ply:r.ply,moves:g.positions.slice(1).map(p=>p.san)});
  }
  for(const n of nodes.values()){n.transposition=new Set(n.routes.map(r=>r.moves.join(' '))).size>1;if(allNotes[n.id])annotations[n.id]=allNotes[n.id];}
  return {graph:{nodes:[...nodes.values()],edges,games:[...games.values()],maxPly:Math.max(40,...rows.map(r=>r.ply))},annotations,repertoireSides,collection:id,storage:{backend:'relate',revision}};
 });}
}
