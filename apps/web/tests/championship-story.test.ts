import test from 'node:test';
import assert from 'node:assert/strict';
import {storyChapters,featuredRound} from '../app/lib/championship-story.ts';
test('editorial chapters are withdrawn when their supporting move sequence changes',()=>{
 const positions=[{san:null},...'e4 e6 d4 d5 exd5 exd5 Nf3 Nc6'.split(' ').map(san=>({san}))];
 assert.equal(storyChapters({id:featuredRound,positions})[0]?.ply,8);
 assert.equal(storyChapters({id:'another-game',positions}).length,0);
 assert.equal(storyChapters({id:featuredRound,positions:positions.slice(0,8)}).length,0);
 positions[8].san='Nf6';
 assert.equal(storyChapters({id:featuredRound,positions}).length,0);
});

import {Chess} from 'chess.js';
import {championshipView, type ChampionshipSnapshot} from '../app/lib/championship.ts';
test('different fourth knight moves are a divergence, never an exact position match',()=>{
 function positions(last:string){const chess=new Chess();const rows=[{ply:0,san:null as string|null,uci:null as string|null,fen:chess.fen()}];for(const san of ['e4','e6','d4','d5','exd5','exd5','Nf3',last]){const move=chess.move(san);rows.push({ply:rows.length,san,uci:move.from+move.to,fen:chess.fen()});}return rows;}
 const current={id:featuredRound,name:'Game 7',source:'https://lichess.org',scheduledAt:null,reportedDate:'2026-12-02',observedAt:'2026-12-02',issues:[],white:{name:'White',fideId:'1'},black:{name:'Black',fideId:'2'},positions:positions('Nc6'),finished:false,result:'*',attribution:{name:'Test',url:'https://lichess.org',license:'CC',changes:''}};
 const historical={...current,id:'57VhOk8z',reportedDate:'2024-11-30',positions:positions('Nf6'),eligibleForHistory:true,review:{mode:'retrospective_only',publishedAt:null}};
 const snapshot:ChampionshipSnapshot={version:1,capturedAt:'2026-12-02',defaultRoundId:featuredRound,schedule:[{startsAt:Date.parse('2026-11-25')}],tour:{id:'test',name:'Test',url:'',officialUrl:''},rounds:[current]};
 const corpus={title:'Test',mode:'retrospective_only',games:[historical]};
 assert.equal(championshipView(snapshot,null,'7',corpus).context.matches.length,1);
 const after=championshipView(snapshot,null,'8',corpus);
 assert.equal(after.context.matches.length,0);
 assert.equal(after.story.reference?.matchedPly,7);
 assert.notEqual(after.round.positions[8].fen,after.story.reference?.game.positions[8].fen);
 historical.positions=positions('Nc6');
 assert.equal(championshipView(snapshot,null,'8',corpus).story.active,null);
});
