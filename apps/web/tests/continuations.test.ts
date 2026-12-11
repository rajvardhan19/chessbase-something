import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from 'chess.js';
import {arrowPath,legalContinuations,squareCenter} from '../app/components/universe/continuations.ts';
const key=(fen:string)=>fen.split(' ').slice(0,4).join(' ');
test('continuation arrows preserve castling, en passant and promotion choice',()=>{
 for(const [fen,sans,expected] of [
  ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',['O-O','O-O-O'],['e1g1','e1c1']],
  ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',['exd6'],['e5d6']],
  ['7k/P7/8/8/8/8/8/7K w - - 0 1',['a8=Q+','a8=R+','a8=B','a8=N'],['a7a8q','a7a8r','a7a8b','a7a8n']],
 ] as [string,string[],string[]][]){
  const keys=sans.map(san=>{const c=new Chess(fen);c.move(san);return key(c.fen());});
  const moves=legalContinuations(key(fen),sans.map((san,to)=>({san,to})),keys);
  assert.deepEqual(moves.map(m=>m.uci).sort(),expected.sort());
 }
});
test('different destination and illegal moves fail instead of inventing arrows',()=>{
 const c=new Chess(),start=key(c.fen());c.move('e4');
 assert.throws(()=>legalContinuations(start,[{san:'d4',to:0}],[key(c.fen())]),/destination/);
 assert.throws(()=>legalContinuations(start,[{san:'e5',to:0}],[key(c.fen())]));
});
test('flipped coordinates are exact rotations; promotion curves remain distinguishable',()=>{
 assert.deepEqual(squareCenter('a8',false),{x:.5,y:.5});assert.deepEqual(squareCenter('a8',true),{x:7.5,y:7.5});
 assert.deepEqual(squareCenter('h1',false),{x:7.5,y:7.5});assert.deepEqual(squareCenter('h1',true),{x:.5,y:.5});
 assert.notEqual(arrowPath('a7a8q',false,-.35),arrowPath('a7a8n',false,.35));
});
