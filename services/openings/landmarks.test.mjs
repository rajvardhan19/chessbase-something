import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Chess} from 'chess.js';
import {compileCatalog,positionKey} from './model.mjs';

// Iconic positions to try. Game scores come from the linked Wikipedia articles; each entry
// pauses at landmarkPly, just before the famous move (keyMove).
const {lines}=JSON.parse(readFileSync(new URL('../../data/openings/landmarks.json',import.meta.url),'utf8'));
const complete=JSON.parse(readFileSync(new URL('../../data/openings/complete.json',import.meta.url),'utf8'));

test('every landmark replays legally and pauses right before its famous move',()=>{
 assert.equal(lines.filter(l=>l.kind==='historic').length,7);assert.equal(lines.filter(l=>l.kind==='trap').length,7);
 for(const l of lines){
  const board=new Chess(),played=l.pgn.split(' ').map(m=>board.move(m).san);
  assert.equal(played[l.landmarkPly],l.keyMove,`${l.id}: the move after the pause`);
  assert.ok(l.landmarkPly<played.length,`${l.id}: there is a move to reveal`);
  assert.match(l.source,/^https:\/\/en\.wikipedia\.org\/wiki\//,l.id);
  assert.match(l.description,/(White|Black) to move/,`${l.id}: says whose move it is`);
  const toMove=new Chess();for(const m of played.slice(0,l.landmarkPly))toMove.move(m);
  assert.ok(l.description.includes(toMove.turn()==='w'?'White to move':'Black to move'),`${l.id}: the stated side is the side to move`);
 }
});

test('mates are mates: the traps and games that end in checkmate really do',()=>{
 for(const id of ['immortal-1851','game-of-the-century-1956','peruvian-immortal-1934','trap-legal','trap-fishing-pole','trap-fools-mate','trap-scholars-mate']){
  const l=lines.find(x=>x.id===id),board=new Chess();for(const m of l.pgn.split(' '))board.move(m);assert.ok(board.isCheckmate(),id);
 }
});

test('games name their players and year; traps do not invent players',()=>{
 for(const l of lines){if(l.kind==='historic'){assert.ok(l.white&&l.black&&/^\d{4}$/.test(l.year),l.id);}else{assert.equal(l.white,undefined,l.id);assert.equal(l.black,undefined,l.id);}}
});

test('the complete catalog carries every landmark as a story at its exact position',()=>{
 const compiled=compileCatalog(complete);
 for(const l of lines){
  const board=new Chess();for(const m of l.pgn.split(' ').slice(0,l.landmarkPly))board.move(m);
  const key=positionKey(board.fen()),story=compiled.annotations[key]?.stories.find(s=>s.id===l.id);
  assert.ok(story,`${l.id} story at its position`);assert.equal(story.kind,l.kind);assert.equal(story.ply,l.landmarkPly);assert.equal(story.keyMove,l.keyMove);
  assert.equal(story.positions.length,l.pgn.split(' ').length+1,'the full line is kept for the reveal');
  assert.ok(compiled.graph.nodes.some(n=>n.id===key),`${l.id} position is on the map`);
 }
});
