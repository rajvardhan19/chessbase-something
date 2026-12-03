import test from 'node:test';
import assert from 'node:assert/strict';
import { client, parseRound, capture, TOUR_ID } from './lichess.mjs';
// Authored test moves; these are not a claim about any actual championship game.
const pgn = '[Event "Authored API test"]\n[White "Test White"]\n[Black "Test Black"]\n[WhiteFideId "46616543"]\n[BlackFideId "14205483"]\n[Date "2026.12.01"]\n[Result "*"]\n\n1. e4 e5 *';
const round = {id:'abcdefgh', name:'Test round', startsAt:Date.parse('2026-12-01T14:00:00Z')};
const tour = {id:TOUR_ID, name:'Test tournament'};
test('validates moves and preserves dates without inventing publication times', () => {
 const game = parseRound(pgn, round, tour, '2026-12-02T00:00:00Z');
 assert.equal(game.positions.length,3); assert.equal(game.positions[2].san,'e5');
 assert.equal(game.synthetic,false); assert.equal(game.eligibleForHistory,false);
 assert.deepEqual(game.issues,[]); assert.equal(game.sha256.length,64);
 const mismatch=parseRound(pgn,{...round,startsAt:Date.parse('2026-12-02T14:00:00Z')},tour,'2026-12-03T00:00:00Z');
 assert.equal(mismatch.reportedDate,'2026-12-01'); assert.match(mismatch.issues[0],/differs/);
 assert.throws(()=>parseRound(pgn.replace('e4 e5','e5 e5'),round,tour,''));
 assert.throws(()=>parseRound(pgn.replace('14205483','123'),round,tour,''),/players/);
 assert.throws(()=>parseRound(pgn+'\n'+pgn,round,tour,''),/one championship/);
});
test('anonymous read works and denied or rate-limited requests fail without retry loops', async () => {
 let headers;
 const get=client({fetchImpl:async (_url,options)=>{headers=options.headers;return new Response('PGN');}});
 assert.equal(await get('/api/broadcast/round/abcdefgh.pgn'),'PGN');
 assert.ok(headers['User-Agent']); assert.equal(headers.Authorization,undefined);
 for(const status of [401,403,429,500]) {
  let calls=0;
  const denied=client({token:'test-only',fetchImpl:async()=>{calls++;return new Response('',{status});}});
  await assert.rejects(denied('/api/broadcast/test'));
  assert.equal(calls,1);
 }
});
test('captures rounds sequentially and does not import future schedule entries', async () => {
 let active=0, maximum=0;
 const request=async path=>{
  active++; maximum=Math.max(maximum,active);
  await new Promise(resolve=>setTimeout(resolve,1));active--;
  return path===`/api/broadcast/${TOUR_ID}` ? JSON.stringify({tour,defaultRoundId:round.id,rounds:[round,{...round,id:'future00'}]}) : pgn;
 };
 const result=await capture({request,now:()=> '2026-12-02T00:00:00Z'});
 assert.equal(maximum,1);assert.equal(result.snapshot.rounds.length,1);assert.equal(result.raw.length,1);
 assert.equal(result.snapshot.mode,'recorded_snapshot');
});
