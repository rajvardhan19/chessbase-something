import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from 'chess.js';
import {buildConnectionGraph,positionIdentity} from '../app/lib/connection-graph.ts';
import type {ChampionshipRound} from '../app/lib/championship.ts';
function record(id:string,line:string):ChampionshipRound {const chess=new Chess();const positions=[{ply:0,san:null as string|null,uci:null as string|null,fen:chess.fen()}];for(const san of line.split(' ')){const m=chess.move(san);positions.push({ply:positions.length,san:m.san,uci:m.from+m.to,fen:chess.fen()});}return {id,name:id,source:'https://lichess.org',scheduledAt:null,reportedDate:'2024-01-01',observedAt:'2024-01-02',issues:[],white:{name:'White',fideId:'1'},black:{name:'Black',fideId:'2'},positions,finished:false,result:'*',attribution:{name:'Test',url:'',license:'CC',changes:''}};}
test('legal move-order transpositions merge; identical routes are not counted as transpositions',()=>{
 const a=record('a','d4 Nf6 Bf4 d5 e3 e6 Nf3 c5');const b=record('b','d4 Nf6 Nf3 d5 Bf4 e6 e3 c5');
 const graph=buildConnectionGraph([a,b]);const key=positionIdentity(a.positions[8].fen);const node=graph.nodes.find(n=>n.id===key)!;
 assert.equal(node.transposition,true);assert.deepEqual(node.games,['a','b']);assert.equal(node.routes.length,2);assert.equal(graph.nodes.filter(n=>n.id===key).length,1);
 const duplicate=buildConnectionGraph([a,{...a,id:'copy'}]);assert.equal(duplicate.nodes.some(n=>n.transposition),false);
});
test('different knight positions never merge and invalid records are excluded',()=>{
 const a=record('a','e4 e6 d4 d5 exd5 exd5 Nf3 Nc6');const b=record('b','e4 e6 d4 d5 exd5 exd5 Nf3 Nf6');
 const graph=buildConnectionGraph([a,b]);assert.notEqual(positionIdentity(a.positions[8].fen),positionIdentity(b.positions[8].fen));assert.equal(graph.nodes.some(n=>n.transposition),false);
 b.positions[8].fen=a.positions[8].fen;assert.deepEqual(buildConnectionGraph([a,b]).games.map(g=>g.id),['a']);
});
test('position identity ignores counters but preserves turn, castling and legal en passant',()=>{
 const fen=new Chess().fen();assert.equal(positionIdentity(fen),positionIdentity(fen.replace('0 1','9 12')));
 assert.notEqual(positionIdentity(fen),positionIdentity(fen.replace(' w ',' b ')));
 assert.notEqual(positionIdentity(fen),positionIdentity(fen.replace(' KQkq ',' - ')));
 const g=record('ep','e4 a6 e5 d5');const ep=g.positions[4].fen;assert.notEqual(positionIdentity(ep),positionIdentity(ep.replace(' d6 ',' - ')));
});
