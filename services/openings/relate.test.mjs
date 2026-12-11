import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Database} from '@relate/relate';
import {importRelateCatalog,prepareRelateCatalog,verifyRelateCatalog} from './relate.mjs';
import {positionKey,replay} from './model.mjs';
const line=(id,pgn)=>({id,pgn,name:id,source:'test fixture',license:'CC0',kind:'opening'});
const catalog={id:'test',name:'Test',lines:[line('a','1. Nf3 d5 2. d4 Nf6'),line('b','1. d4 Nf6 2. Nf3 d5'),line('repeat','1. Nf3 Nf6 2. Ng1 Ng8')]};
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'theoria-relate-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return join(dir,'graph');}
test('persistent store preserves converging routes, full occurrence FENs and legal edges',t=>{
 const path=fixture(t),result=importRelateCatalog(catalog,path);
 const expected=prepareRelateCatalog(catalog);
 assert.deepEqual(result.counts,verifyRelateCatalog(path,expected).counts);
 const db=Database.open(path,{readOnly:true}),c=db.connect();
 try {
  const key=positionKey(replay(catalog.lines[0].pgn).at(-1).fen);
  const routes=c.query('MATCH (l:OpeningLine)-[:HAS_OCCURRENCE]->(o:PositionOccurrence)-[:AT_POSITION]->(p:Position {key:$key}) RETURN l.id AS id,o.fen AS fen ORDER BY id',{key}).rows;
  assert.deepEqual(routes.map(r=>r.id),['a','b']);
  const repeated=c.query('MATCH (:OpeningLine {id:$id})-[:HAS_OCCURRENCE]->(o:PositionOccurrence) RETURN o.ply AS ply,o.fen AS fen ORDER BY ply',{id:'repeat'}).rows;
  assert.equal(positionKey(repeated[0].fen),positionKey(repeated[4].fen));
  assert.notEqual(repeated[0].fen,repeated[4].fen);
 } finally {c.close();db.close();}
 // Independent Node process proves the persisted store is sufficient.
 const output=execFileSync(process.execPath,['--input-type=module','-e',`import {Database} from '@relate/relate';const d=Database.open(process.argv[1],{readOnly:true});const c=d.connect();console.log(c.query('MATCH (p:Position) RETURN count(p) AS n').single().n);c.close();d.close();`,path],{encoding:'utf8'});
 assert.equal(Number(output.trim()),result.counts.positions);
 assert.equal(importRelateCatalog(catalog,path).reused,true);
});
test('different revision and corrupt store are refused without replacement',t=>{
 const path=fixture(t);importRelateCatalog(catalog,path);
 assert.throws(()=>importRelateCatalog({...catalog,name:'changed'},path),/different catalog/);
 assert.equal(importRelateCatalog(catalog,path).reused,true);
 const db=Database.open(path),c=db.connect();c.query('MATCH (p:Position) SET p.depth = 999');c.close();db.close();
 assert.throws(()=>importRelateCatalog(catalog,path),/verification failed/);
});
test('invalid moves do not create destination or lock',t=>{
 const path=fixture(t);
 assert.throws(()=>importRelateCatalog({...catalog,lines:[line('bad','1. e5')]},path));
 assert.equal(existsSync(path),false);assert.equal(existsSync(path+'.import-lock'),false);
});
test('concurrent importer lock is respected',async t=>{
 const path=fixture(t);const {mkdirSync}=await import('node:fs');mkdirSync(path+'.import-lock');
 assert.throws(()=>importRelateCatalog(catalog,path),/already locked/);assert.equal(existsSync(path),false);
});

test('read adapter serves graph topology, subsets and legal continuations from Relate',async t=>{
 const {RelateOpeningStore}=await import('./relate-store.mjs');
 const path=fixture(t);const imported=importRelateCatalog(catalog,path);
 const store=new RelateOpeningStore(path,imported.revision);t.after(()=>store.close());
 const universe=await store.universe(catalog.id);
 assert.equal(universe.nodes.length,imported.counts.positions);
 assert.equal(universe.edges.length,imported.counts.moves);
 const data=await store.readCatalog(catalog.id,['a']);
 assert.equal(data.storage.backend,'relate');assert.deepEqual(data.graph.games.map(g=>g.id),['a']);
 assert.deepEqual(data.graph.games[0].positions,replay(catalog.lines[0].pgn));
 assert.equal(data.graph.edges.length,4);
 const empty=await store.readCatalog(catalog.id,[]);assert.equal(empty.graph.nodes.length,0);assert.equal(empty.graph.edges.length,0);
 const start=replay('')[0].fen;
 const moves=await store.neighbors(start,catalog.id);
 assert.deepEqual(moves.map(m=>m.uci).sort(),['d2d4','g1f3']);
 await assert.rejects(store.neighbors(start,catalog.id,0),/Limit/);
 await assert.rejects(store.activeRevision('unknown'),/missing/);
});
test('reader refuses missing stores and revision mismatch',async t=>{
 const {RelateOpeningStore}=await import('./relate-store.mjs');const path=fixture(t);
 assert.throws(()=>new RelateOpeningStore(path),/missing/);assert.equal(existsSync(path),false);
 importRelateCatalog(catalog,path);const store=new RelateOpeningStore(path,'wrong');t.after(()=>store.close());
 await assert.rejects(store.universe(catalog.id),/differs/);
});

test('route comparison deduplicates prefixes and verifies exact convergence',async t=>{
 const {RelateOpeningStore}=await import('./relate-store.mjs');const path=fixture(t);
 const source={...catalog,lines:[...catalog.lines,line('duplicate',catalog.lines[0].pgn)]};
 importRelateCatalog(source,path);const store=new RelateOpeningStore(path);t.after(()=>store.close());
 const fen=replay(catalog.lines[0].pgn).at(-1).fen;
 const result=await store.routesTo(fen,catalog.id);
 assert.equal(result.routes.length,2);
 for(const route of result.routes)assert.equal(route.positions.at(-1).key,positionKey(fen));
 const differentRights=fen.replace('KQkq','KQ');
 assert.equal((await store.routesTo(differentRights,catalog.id)).routes.length,0);
 assert.equal((await store.routesTo(fen.replace(' w ',' b '),catalog.id)).routes.length,0);
 await assert.rejects(store.routesTo(fen,catalog.id,9),/limit/);
});
test('route comparison refuses a stored illegal or falsified continuation',async t=>{
 const {RelateOpeningStore}=await import('./relate-store.mjs');const path=fixture(t);importRelateCatalog(catalog,path);
 const db=Database.open(path),c=db.connect();c.query('MATCH (o:PositionOccurrence {id:$id}) SET o.uci=$uci',{id:JSON.stringify(['a',1]),uci:'e2e5'});c.close();db.close();
 const store=new RelateOpeningStore(path);t.after(()=>store.close());
 await assert.rejects(store.routesTo(replay(catalog.lines[0].pgn).at(-1).fen,catalog.id));
});
