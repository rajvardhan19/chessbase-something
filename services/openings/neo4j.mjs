import neo4j from 'neo4j-driver';
import {compileCatalog,positionKey,snapshotId} from './model.mjs';
export const schema=[
 'CREATE CONSTRAINT universe_position_key IF NOT EXISTS FOR (p:UniversePosition) REQUIRE p.key IS UNIQUE',
 'CREATE CONSTRAINT opening_catalog_id IF NOT EXISTS FOR (c:OpeningCatalog) REQUIRE c.id IS UNIQUE',
 'CREATE CONSTRAINT opening_snapshot_id IF NOT EXISTS FOR (s:OpeningSnapshot) REQUIRE s.id IS UNIQUE',
 'CREATE CONSTRAINT opening_line_key IF NOT EXISTS FOR (l:OpeningLine) REQUIRE l.key IS UNIQUE',
];
export function createDriver(env=process.env){
 if(!env.NEO4J_URI||!env.NEO4J_PASSWORD)throw new Error('Set server-only NEO4J_URI and NEO4J_PASSWORD');
 return neo4j.driver(env.NEO4J_URI,neo4j.auth.basic(env.NEO4J_USER||'neo4j',env.NEO4J_PASSWORD),{disableLosslessIntegers:true,maxConnectionPoolSize:10,connectionAcquisitionTimeout:5000,maxTransactionRetryTime:5000,connectionTimeout:5000});
}
export class OpeningStore{
 constructor(driver,database='neo4j'){this.driver=driver;this.database=database;}
 async session(work,write=false){const session=this.driver.session({database:this.database});try{return await session[write?'executeWrite':'executeRead'](work,{timeout:write?120000:15000});}finally{await session.close();}}
 async ensureSchema(){const s=this.driver.session({database:this.database});try{for(const q of schema)await s.run(q);}finally{await s.close();}}
 async importCatalog(catalog){
  // Validation finishes before any writes; no arbitrary PGN or Cypher enters the read API.
  const data=compileCatalog(catalog),revision=snapshotId(catalog);
  await this.ensureSchema();
  await this.session(async tx=>{
   // A version is immutable. Readers pin this id, so concurrent imports cannot mix revisions.
   await tx.run('MERGE (c:OpeningCatalog {id:$id}) SET c.lock=coalesce(c.lock,0)+1',{id:catalog.id});
   const existing=await tx.run('MATCH (s:OpeningSnapshot {id:$revision}) RETURN s.id',{revision});
   if(!existing.records.length){
    await tx.run('CREATE (s:OpeningSnapshot {id:$revision, collection:$collection, maxPly:$maxPly})',{revision,collection:data.collection,maxPly:data.graph.maxPly});
    await tx.run(`MATCH (s:OpeningSnapshot {id:$revision}) UNWIND $nodes AS row
      MERGE (p:UniversePosition {key:row.id}) ON CREATE SET p.fen=row.id+' 0 1'
      CREATE (s)-[:CONTAINS {fen:row.fen, depth:row.depth, label:row.label, x:row.x, y:row.y, z:row.z}]->(p)`,{revision,nodes:data.graph.nodes.map(({id,fen,depth,label,x,y,z})=>({id,fen,depth,label,x,y,z}))});
    const lines=data.graph.games.map(g=>({id:g.id,key:revision+'|'+g.id,metadata:JSON.stringify({...g,positions:undefined}),side:data.repertoireSides[g.id]??null,positions:g.positions.map(p=>({...p,key:positionKey(p.fen),moves:g.positions.slice(1,p.ply+1).map(x=>x.san)}))}));
    await tx.run(`MATCH (s:OpeningSnapshot {id:$revision}) UNWIND $lines AS row
      CREATE (l:OpeningLine {key:row.key,id:row.id,metadata:row.metadata,side:row.side}) CREATE (s)-[:HAS_LINE]->(l)
      WITH l,row UNWIND row.positions AS occurrence MATCH (p:UniversePosition {key:occurrence.key})
      CREATE (l)-[:REACHED {ply:occurrence.ply,fen:occurrence.fen,san:occurrence.san,uci:occurrence.uci,moves:occurrence.moves}]->(p)`,{revision,lines});
    await tx.run(`UNWIND $edges AS row MATCH (a:UniversePosition {key:row.from}),(b:UniversePosition {key:row.to})
      CREATE (a)-[:LEGAL_MOVE {revision:$revision,uci:row.uci,san:row.move,lines:row.games}]->(b)`,{revision,edges:data.graph.edges});
    const notes=Object.entries(data.annotations).map(([key,a])=>({key,names:a.names,stories:JSON.stringify(a.stories)}));
    await tx.run(`MATCH (s:OpeningSnapshot {id:$revision}) UNWIND $notes AS row MATCH (p:UniversePosition {key:row.key})
      CREATE (s)-[:ANNOTATES {names:row.names,stories:row.stories}]->(p)`,{revision,notes});
   }
   await tx.run('MATCH (c:OpeningCatalog {id:$id}) SET c.activeRevision=$revision',{id:catalog.id,revision});
  },true);
  return {revision,positions:data.graph.nodes.length,moves:data.graph.edges.length,lines:data.graph.games.length};
 }
 async readCatalog(id='continuum-starter',lineIds=null){
  return this.session(async tx=>{
   const head=await tx.run('MATCH (c:OpeningCatalog {id:$id}) MATCH (s:OpeningSnapshot {id:c.activeRevision}) RETURN s{.*} AS snapshot',{id});
   if(!head.records.length)throw new Error('Opening catalog is not imported');
   const snapshot=head.records[0].get('snapshot'),revision=snapshot.id;
   const ns=await tx.run('MATCH (s:OpeningSnapshot {id:$revision})-[v:CONTAINS]->(p:UniversePosition) WHERE $lineIds IS NULL OR EXISTS { MATCH (s)-[:HAS_LINE]->(l:OpeningLine)-[:REACHED]->(p) WHERE l.id IN $lineIds } RETURN p.key AS id, properties(v) AS view ORDER BY v.depth,p.key',{revision,lineIds});
   const ls=await tx.run(`MATCH (:OpeningSnapshot {id:$revision})-[:HAS_LINE]->(l:OpeningLine)-[r:REACHED]->(p:UniversePosition)
     WHERE $lineIds IS NULL OR l.id IN $lineIds RETURN l.id AS id,l.metadata AS metadata,l.side AS side,p.key AS position,properties(r) AS occurrence ORDER BY l.id,r.ply`,{revision,lineIds});
   const es=await tx.run('MATCH (a:UniversePosition)-[m:LEGAL_MOVE {revision:$revision}]->(b:UniversePosition) WHERE $lineIds IS NULL OR any(line IN m.lines WHERE line IN $lineIds) RETURN a.key AS from,b.key AS to,m.san AS move,m.uci AS uci,m.lines AS games ORDER BY a.key,m.uci',{revision,lineIds});
   const notes=await tx.run('MATCH (:OpeningSnapshot {id:$revision})-[a:ANNOTATES]->(p:UniversePosition) WHERE p.key IN $keys RETURN p.key AS key,a.names AS names,a.stories AS stories',{revision,keys:ns.records.map(r=>r.get('id'))});
   const nodes=ns.records.map(r=>({id:r.get('id'),...r.get('view'),games:[],routes:[],transposition:false})),byKey=new Map(nodes.map(n=>[n.id,n])),games=new Map(),repertoireSides={},annotations={};
   for(const r of ls.records){const line=r.get('id'),o=r.get('occurrence'),node=byKey.get(r.get('position'));if(!node)throw new Error('Incomplete graph snapshot');if(!games.has(line))games.set(line,{...JSON.parse(r.get('metadata')),positions:[]});games.get(line).positions.push({ply:o.ply,fen:o.fen,san:o.san??null,uci:o.uci??null});if(r.get('side'))repertoireSides[line]=r.get('side');if(!node.games.includes(line))node.games.push(line);node.routes.push({gameId:line,ply:o.ply,moves:o.moves});}
   for(const n of nodes)n.transposition=new Set(n.routes.map(r=>r.moves.join(' '))).size>1;
   for(const r of notes.records)annotations[r.get('key')]={names:r.get('names'),stories:JSON.parse(r.get('stories'))};
   return {graph:{nodes,edges:es.records.map(r=>r.toObject()),games:[...games.values()],maxPly:snapshot.maxPly},annotations,repertoireSides,collection:snapshot.collection,storage:{backend:'neo4j',revision}};
  });
 }
 async neighbors(key,id='continuum-starter',limit=64){
  const canonical=positionKey(key);if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Limit must be 1–100');
  return this.session(async tx=>{const result=await tx.run(`MATCH (c:OpeningCatalog {id:$id}) MATCH (p:UniversePosition {key:$key})-[m:LEGAL_MOVE]->(next:UniversePosition)
   WHERE m.revision=c.activeRevision RETURN next.key AS position,m.san AS san,m.uci AS uci,m.lines AS lines ORDER BY m.san LIMIT $limit`,{id,key:canonical,limit:neo4j.int(limit)});return result.records.map(r=>r.toObject());});
 }
 /** The active revision id, so a cached whole-universe layout can be reused without rereading the graph. */
 async activeRevision(id='continuum-starter'){
  return this.session(async tx=>{const r=await tx.run('MATCH (c:OpeningCatalog {id:$id}) RETURN c.activeRevision AS revision',{id});const revision=r.records[0]?.get('revision');if(!revision)throw new Error('Opening catalog is not imported');return revision;});
 }
 /** Slim whole-catalog read for the universe view: positions with depth, moves with SAN, names and stories. No per-line routes. */
 async universe(id='continuum-starter'){
  return this.session(async tx=>{
   const head=await tx.run('MATCH (c:OpeningCatalog {id:$id}) MATCH (s:OpeningSnapshot {id:c.activeRevision}) RETURN s.id AS revision',{id});
   if(!head.records.length)throw new Error('Opening catalog is not imported');
   const revision=head.records[0].get('revision');
   const ns=await tx.run('MATCH (:OpeningSnapshot {id:$revision})-[v:CONTAINS]->(p:UniversePosition) RETURN p.key AS id,v.depth AS depth',{revision});
   const es=await tx.run('MATCH (a:UniversePosition)-[m:LEGAL_MOVE {revision:$revision}]->(b:UniversePosition) RETURN a.key AS from,b.key AS to,m.san AS san',{revision});
   const notes=await tx.run('MATCH (:OpeningSnapshot {id:$revision})-[a:ANNOTATES]->(p:UniversePosition) RETURN p.key AS key,a.names AS names,a.stories AS stories',{revision});
   const annotations={};for(const r of notes.records)annotations[r.get('key')]={names:r.get('names')??[],stories:JSON.parse(r.get('stories')??'[]')};
   return {revision,nodes:ns.records.map(r=>r.toObject()),edges:es.records.map(r=>r.toObject()),annotations};
  });
 }
}
