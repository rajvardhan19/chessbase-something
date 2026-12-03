import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PgnFrames,revise,LiveStore,retryDelay,consume} from './live.mjs';
import {TOUR_ID} from './lichess.mjs';
const round={id:'abcdefgh',name:'Authored test',startsAt:Date.parse('2026-12-01')};
const pgn=moves=>'[Event "Authored test only"]\n[White "A"]\n[Black "B"]\n[WhiteFideId "46616543"]\n[BlackFideId "14205483"]\n[Date "2026.12.01"]\n[Result "*"]\n\n'+moves+' *\n\n\n';
const base={version:1,tour:{id:TOUR_ID},rounds:[],defaultRoundId:round.id};
test('stream parser handles split chunks, header gaps and multiple updates',()=>{
 const frames=new PgnFrames(), text=pgn('1. e4 e5')+pgn('1. d4 d5');let results=[];
 for(const char of text) results.push(...frames.push(char));
 results.push(...frames.push('',true));
 assert.equal(results.length,2);assert.match(results[0],/e4/);assert.match(results[1],/d4/);
});
test('correction and takeback replace full game, duplicate input does not create a revision',()=>{
 const one=revise(base,pgn('1. e4 e5 2. Nf3'),round,'2026-12-01T01:00:00Z');
 assert.equal(revise(one,pgn('1. e4 e5 2. Nf3'),round,'2026-12-01T02:00:00Z'),null);
 const two=revise(one,pgn('1. e4 c5'),round,'2026-12-01T03:00:00Z');
 assert.equal(two.rounds[0].change.kind,'correction');assert.equal(two.rounds[0].change.changedFromPly,2);
 assert.equal(two.rounds[0].positions.length,3);assert.equal(two.rounds[0].revision,2);
 assert.throws(()=>revise(two,pgn('1. e5'),round,''));
});
test('revision journal and snapshot survive restart; invalid updates preserve last good state',async t=>{
 const root=await mkdtemp(join(tmpdir(),'chess-live-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await writeFile(join(root,'latest.json'),JSON.stringify(base));
 const store=new LiveStore(root);await store.initialize();await store.accept(pgn('1. e4 e5'),round);
 const after=await readFile(join(root,'latest.json'),'utf8');
 await assert.rejects(store.accept(pgn('1. e5'),round));assert.equal(await readFile(join(root,'latest.json'),'utf8'),after);
 const restarted=new LiveStore(root);await restarted.initialize();assert.equal(await restarted.accept(pgn('1. e4 e5'),round),false);
 assert.equal((await readdir(join(root,'revisions'))).length,1);
});
test('stream consumption delivers complete frames and backoff respects rate limits',async()=>{
 let count=0;await consume(new Response(pgn('1. e4 e5')),async()=>{count++;});assert.equal(count,1);
 assert.equal(retryDelay(0,429,null),60000);assert.equal(retryDelay(0,429,'120'),120000);
 assert.equal(retryDelay(1,500,null),2000);
});

test('a stream ending mid-game cannot publish a false takeback',async()=>{
 const truncated=pgn('1. e4 e5').replace('e5 *\n\n\n','e5');let accepted=0;
 await assert.rejects(consume(new Response(truncated),async()=>{accepted++;}),/Incomplete PGN/);
 assert.equal(accepted,0);
});
