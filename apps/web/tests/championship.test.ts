import test from 'node:test';
import assert from 'node:assert/strict';
import { championshipView, type ChampionshipSnapshot } from '../app/lib/championship.ts';
const snapshot: ChampionshipSnapshot = {version:1, capturedAt:'2026-12-02',defaultRoundId:'a',tour:{id:'t',name:'Test',url:'https://lichess.org',officialUrl:'https://fide.com'},rounds:[{id:'a',name:'Test',source:'https://lichess.org',scheduledAt:null,reportedDate:'2026-12-01',observedAt:'2026-12-02',issues:[],white:{name:'Test A',fideId:'1'},black:{name:'Test B',fideId:'2'},positions:[{ply:0,fen:'start',uci:null,san:null},{ply:1,fen:'next',uci:'e2e4',san:'e4'}],result:'1-0',finished:true,attribution:{name:'Test',url:'https://lichess.org',license:'CC',changes:'test'}}]};
test('championship endpoint projection hides future moves and results',()=>{
 const view=championshipView(snapshot,null,null);
 assert.equal(view.round.positions.length,1);assert.equal(view.round.result,'*');assert.equal(view.round.complete,false);
 assert.equal(championshipView(snapshot,'a','1').round.result,'1-0');
 assert.deepEqual(view.rounds,[{id:'a',name:'Test'}]);
 for(const ply of ['-1','2','1.5','NaN','']) assert.throws(()=>championshipView(snapshot,'a',ply));
 assert.throws(()=>championshipView(snapshot,'missing','0'));
});

test('feed freshness expires and retrospective matches require reviewed earlier games',()=>{
 const historical={...structuredClone(snapshot.rounds[0]),id:'history',eligibleForHistory:true,reportedDate:'2024-01-01',review:{mode:'retrospective_only',publishedAt:null}};
 const current=structuredClone(snapshot);
 current.rounds[0].positions=Array.from({length:5},(_,ply)=>({ply,fen:'matching w - - 0 1',uci:ply?'e2e4':null,san:ply?'e4':null}));
 historical.positions=structuredClone(current.rounds[0].positions);
 const timed={...current,schedule:[{startsAt:Date.parse('2026-01-01')}]};
 const corpus={title:'Reviewed test corpus',mode:'retrospective_only',games:[historical]};
 const view=championshipView(timed,'a','4',corpus,{state:'connected',roundId:'a',detail:'',updatedAt:'2000-01-01'});
 assert.equal(view.feed?.state,'stale');assert.equal(view.context.matches.length,1);
 assert.equal(championshipView(timed,'a','latest',corpus).round.visiblePly,4);
 historical.issues=['Unresolved date'];assert.equal(championshipView(timed,'a','4',corpus).context.matches.length,0);
 historical.issues=[];historical.reportedDate='2027-01-01';assert.equal(championshipView(timed,'a','4',corpus).context.matches.length,0);
});
