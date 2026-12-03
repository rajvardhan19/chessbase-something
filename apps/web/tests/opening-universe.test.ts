import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from 'chess.js';
import {createUniverse} from '../app/lib/opening-universe.ts';
import {positionIdentity} from '../app/lib/connection-graph.ts';
import {chooseBotMove} from '../app/lib/practice-bot.ts';
test('standalone collection replays every edge and converging route legally',()=>{
 const {graph,annotations}=createUniverse();
 assert.equal(graph.games.length,27);
 assert.equal(Object.values(annotations).flatMap(a=>a.names).length,19);
 assert.ok(graph.nodes.some(n=>n.transposition));
 for(const edge of graph.edges){const c=new Chess(graph.nodes.find(n=>n.id===edge.from)!.fen);c.move(edge.move);assert.equal(positionIdentity(c.fen()),edge.to);}
 for(const node of graph.nodes)for(const route of node.routes){const c=new Chess();for(const m of route.moves)c.move(m);assert.equal(positionIdentity(c.fen()),node.id);}
});
test('gold landmarks match their sourced score; map stops before the combination',()=>{
 const {graph,annotations}=createUniverse();const stories=Object.entries(annotations).flatMap(([id,a])=>a.stories.map(s=>({id,s})));
 assert.equal(stories.length,2);
 for(const {id,s} of stories){assert.equal(positionIdentity(s.positions[s.ply].fen),id);assert.equal(graph.games.find(g=>g.id===s.id)!.positions.length,s.ply+1);assert.ok(new Chess(s.positions.at(-1)!.fen).isCheckmate());}
});
test('practice opponent returns legal moves, handles mate and exhausted budget',()=>{
 for(const fen of [new Chess().fen(),'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','7k/P7/6K1/8/8/8/8/8 w - - 0 1']){const move=chooseBotMove(fen,'thoughtful',0);assert.ok(move);assert.doesNotThrow(()=>new Chess(fen).move(move!));}
 const mate=new Chess('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1');mate.move(chooseBotMove(mate.fen())!);assert.ok(mate.isCheckmate());assert.equal(chooseBotMove(mate.fen()),null);
});
test('repertoire shelves are explicit catalog families, independent of turn',()=>{
 const {graph,repertoireSides}=createUniverse();
 const sideOf=(name:string)=>repertoireSides[graph.games.find(g=>g.name===name)!.id];
 assert.equal(sideOf('Ruy Lopez'),'white');assert.equal(sideOf('Sicilian Defense'),'black');
 assert.equal(sideOf('French Defense: Advance Variation'),'black');
 assert.equal(Object.values(repertoireSides).filter(s=>s==='white').length,8);
 assert.equal(Object.values(repertoireSides).filter(s=>s==='black').length,11);
 // The Sicilian shelf ends after Black's move: its position is White to move.
 assert.equal(new Chess(graph.games.find(g=>g.name==='Sicilian Defense')!.positions.at(-1)!.fen).turn(),'w');
 assert.equal(repertoireSides['opera-1858'],undefined);
});
