import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {OpeningStore,createDriver} from './neo4j.mjs';
import {compileCatalog} from './model.mjs';
test('invalid catalog never opens a database session',async()=>{let opened=false;const store=new OpeningStore({session(){opened=true;throw new Error('unexpected');}});await assert.rejects(store.importCatalog({id:'bad',lines:[{id:'a',name:'bad',source:'source',license:'CC0',pgn:'e4 e5 Ke8'}]}));assert.equal(opened,false);});
test('sessions close when a database read fails',async()=>{let closed=false;const store=new OpeningStore({session(){return {executeRead:async()=>{throw new Error('offline');},close:async()=>{closed=true;}};}});await assert.rejects(store.readCatalog(),/offline/);assert.equal(closed,true);});
test('universe read closes its session on failure',async()=>{let closed=false;const store=new OpeningStore({session(){return {executeRead:async()=>{throw new Error('offline');},close:async()=>{closed=true;}};}});await assert.rejects(store.universe(),/offline/);assert.equal(closed,true);});
test('credentials are required and no implicit credential-less connection is opened',()=>{assert.throws(()=>createDriver({}),/server-only/);});
test('Neo4j round-trip, idempotency, moves and correction publication',{skip:process.env.NEO4J_TESTS!=='1'},async()=>{
 const driver=createDriver(),store=new OpeningStore(driver,process.env.NEO4J_DATABASE||'neo4j');const catalog=JSON.parse(readFileSync(new URL('../../data/openings/catalog.json',import.meta.url),'utf8'));catalog.id='integration-'+randomUUID();
 try{
  const first=await store.importCatalog(catalog),again=await store.importCatalog(catalog);assert.deepEqual(again,first);
  const actual=await store.readCatalog(catalog.id),expected=compileCatalog(catalog);assert.equal(actual.graph.nodes.length,expected.graph.nodes.length);assert.equal(actual.graph.edges.length,expected.graph.edges.length);
  for(const node of expected.graph.nodes){const got=actual.graph.nodes.find(n=>n.id===node.id);assert.equal(got.fen,node.fen);assert.deepEqual(got.routes.map(r=>JSON.stringify(r)).sort(),node.routes.map(r=>JSON.stringify(r)).sort());}
  assert.deepEqual(actual.annotations,expected.annotations);assert.deepEqual(actual.repertoireSides,expected.repertoireSides);
  const subset=await store.readCatalog(catalog.id,[catalog.lines[0].id]);
  const subsetExpected=compileCatalog({...catalog,lines:catalog.lines.slice(0,1)});
  assert.deepEqual(subset.graph.nodes.map(n=>n.id).sort(),subsetExpected.graph.nodes.map(n=>n.id).sort());
  assert.equal(subset.graph.games.length,1);assert.equal(subset.graph.edges.length,subsetExpected.graph.edges.length);
  assert.equal((await store.readCatalog(catalog.id,[])).graph.nodes.length,0);
  const root=expected.graph.nodes.find(n=>n.depth===0);assert.equal((await store.neighbors(root.fen,catalog.id)).length,4);
  // Whole-universe read: every position with its depth, every move with its SAN, the same names and stories.
  const universe=await store.universe(catalog.id);assert.equal(universe.revision,first.revision);assert.equal(await store.activeRevision(catalog.id),first.revision);
  assert.deepEqual(universe.nodes.map(n=>`${n.id}@${n.depth}`).sort(),expected.graph.nodes.map(n=>`${n.id}@${n.depth}`).sort());
  assert.deepEqual(universe.edges.map(e=>`${e.from}|${e.san}|${e.to}`).sort(),expected.graph.edges.map(e=>`${e.from}|${e.move}|${e.to}`).sort());
  assert.deepEqual(universe.annotations,expected.annotations);
  const bad=structuredClone(catalog);bad.lines[0].pgn='invalid';await assert.rejects(store.importCatalog(bad));assert.equal((await store.readCatalog(catalog.id)).storage.revision,first.revision);
  catalog.lines=catalog.lines.slice(0,1);const corrected=await store.importCatalog(catalog);assert.notEqual(corrected.revision,first.revision);assert.equal((await store.readCatalog(catalog.id)).graph.games.length,1);
 }finally{await driver.close();}
});
