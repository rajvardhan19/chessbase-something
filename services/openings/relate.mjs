import {Database} from '@relate/relate';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, resolve, basename} from 'node:path';
import {compileCatalog, positionKey, snapshotId} from './model.mjs';

export const RELATE_SCHEMA_VERSION = 1;

// A store is one immutable catalog revision. Full occurrence FENs retain move counters;
// shared position keys intentionally ignore counters, but preserve legal EP and rights.
export function prepareRelateCatalog(catalog) {
  const compiled = compileCatalog(catalog);
  const positions = compiled.graph.nodes.map(n => ({key:n.id, fen:n.id+' 0 1', depth:n.depth}));
  const moves = compiled.graph.edges.map(e => ({from:e.from,to:e.to,uci:e.uci,san:e.move,lines:e.games}));
  const lines = catalog.lines.map(line => ({id:line.id,metadata:JSON.stringify(line)}));
  const occurrences = compiled.graph.games.flatMap(line => line.positions.map(p => ({
    id:JSON.stringify([line.id,p.ply]),line:line.id,position:positionKey(p.fen),
    ply:p.ply,fen:p.fen,san:p.san??'',uci:p.uci??'',
  })));
  return {revision:snapshotId(catalog),catalogId:catalog.id,positions,moves,lines,occurrences};
}

const queries = {
  positions:'MATCH (p:Position) RETURN p.key AS key,p.fen AS fen,p.depth AS depth',
  moves:'MATCH (a:Position)-[m:LEGAL_MOVE]->(b:Position) RETURN a.key AS from,b.key AS to,m.uci AS uci,m.san AS san,m.lines AS lines',
  lines:'MATCH (:Catalog)-[:HAS_LINE]->(l:OpeningLine) RETURN l.id AS id,l.metadata AS metadata',
  occurrences:'MATCH (l:OpeningLine)-[:HAS_OCCURRENCE]->(o:PositionOccurrence)-[:AT_POSITION]->(p:Position) RETURN o.id AS id,l.id AS line,p.key AS position,o.ply AS ply,o.fen AS fen,o.san AS san,o.uci AS uci',
};
function digest(rows) {
  const stable = rows.map(row => JSON.stringify(Object.fromEntries(Object.entries(row).sort(([a],[b])=>a.localeCompare(b))))).sort();
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}
export function verifyRelateCatalog(path, expected) {
  const db=Database.open(path,{readOnly:true}),conn=db.connect();
  try {
    const meta=conn.query('MATCH (c:Catalog) RETURN c.id AS id,c.revision AS revision,c.schemaVersion AS schemaVersion').rows;
    if(meta.length!==1||meta[0].id!==expected.catalogId||meta[0].revision!==expected.revision||meta[0].schemaVersion!==RELATE_SCHEMA_VERSION)
      throw new Error('Existing store has a different catalog revision or schema; use a new database path');
    const counts={}, fingerprints={};
    for(const [kind,query] of Object.entries(queries)) {
      const rows=conn.query(query).rows;
      if(rows.length!==expected[kind].length||digest(rows)!==digest(expected[kind]))throw new Error(`Relate verification failed: ${kind}`);
      counts[kind]=rows.length;fingerprints[kind]=digest(rows);
    }
    const nodes=conn.query('MATCH (n) RETURN count(n) AS n').single().n;
    const relationships=conn.query('MATCH ()-[r]->() RETURN count(r) AS n').single().n;
    if(nodes!==1+counts.positions+counts.lines+counts.occurrences||relationships!==counts.lines+2*counts.occurrences+counts.moves)
      throw new Error('Unexpected nodes or relationships in Relate store');
    return {schemaVersion:RELATE_SCHEMA_VERSION,catalogId:expected.catalogId,revision:expected.revision,counts,fingerprints};
  } finally {conn.close();db.close();}
}
function batches(conn,query,rows) {
  for(let i=0;i<rows.length;i+=500)conn.query(query,{rows:rows.slice(i,i+500)});
}
export function importRelateCatalog(catalog, destination) {
  const expected=prepareRelateCatalog(catalog); // Validate all chess before any filesystem mutation.
  const path=resolve(destination),parent=dirname(path);
  mkdirSync(parent,{recursive:true});
  const lock=path+'.import-lock';
  try {mkdirSync(lock);} catch(error) {if(error.code==='EEXIST')throw new Error(`Import already locked: ${lock}`);throw error;}
  let staging;
  try {
    if(existsSync(path))return {...verifyRelateCatalog(path,expected),path,reused:true};
    staging=mkdtempSync(resolve(parent,`.${basename(path)}-staging-`));
    const db=Database.open(staging),conn=db.connect();
    let transaction=false;
    try {
      for(const [label,key] of [['Catalog','id'],['Position','key'],['OpeningLine','id'],['PositionOccurrence','id']])
        conn.query(`CREATE CONSTRAINT ${label.toLowerCase()}_key IF NOT EXISTS FOR (n:${label}) REQUIRE n.${key} IS UNIQUE`);
      conn.begin();transaction=true;
      conn.query('CREATE (:Catalog {id:$id,revision:$revision,schemaVersion:$schemaVersion})',{id:expected.catalogId,revision:expected.revision,schemaVersion:RELATE_SCHEMA_VERSION});
      batches(conn,'UNWIND $rows AS row CREATE (:Position {key:row.key,fen:row.fen,depth:row.depth})',expected.positions);
      batches(conn,'UNWIND $rows AS row MATCH (c:Catalog) CREATE (c)-[:HAS_LINE]->(:OpeningLine {id:row.id,metadata:row.metadata})',expected.lines);
      batches(conn,`UNWIND $rows AS row MATCH (l:OpeningLine {id:row.line}), (p:Position {key:row.position})
        CREATE (l)-[:HAS_OCCURRENCE]->(o:PositionOccurrence {id:row.id,ply:row.ply,fen:row.fen,san:row.san,uci:row.uci})
        CREATE (o)-[:AT_POSITION]->(p)`,expected.occurrences);
      batches(conn,`UNWIND $rows AS row MATCH (a:Position {key:row.from}), (b:Position {key:row.to})
        CREATE (a)-[:LEGAL_MOVE {uci:row.uci,san:row.san,lines:row.lines}]->(b)`,expected.moves);
      conn.commit();transaction=false;db.checkpoint();
    } catch(error) {if(transaction)conn.rollback();throw error;}
    finally {conn.close();db.close();}
    const manifest=verifyRelateCatalog(staging,expected);
    writeFileSync(resolve(staging,'theoria-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    // A whole directory keeps checkpoint/WAL files together. Never replace a live store.
    if(existsSync(path))throw new Error('Destination appeared during import; refusing to replace it');
    renameSync(staging,path);staging=undefined;
    return {...manifest,path,reused:false};
  } finally {if(staging)rmSync(staging,{recursive:true,force:true});rmSync(lock,{recursive:true,force:true});}
}
