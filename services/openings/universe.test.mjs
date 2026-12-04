import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Chess} from 'chess.js';
import {compileCatalog,positionKey} from './model.mjs';
import {buildUniverse,familyOf,pathTo,radius} from './universe.mjs';
import {FEATURED_OPENINGS} from './catalog-view.mjs';

const complete=JSON.parse(readFileSync(new URL('../../data/openings/complete.json',import.meta.url),'utf8'));
const slim=data=>({revision:'test',nodes:data.graph.nodes.map(n=>({id:n.id,depth:n.depth})),edges:data.graph.edges.map(e=>({from:e.from,to:e.to,san:e.move})),annotations:data.annotations});
const compiled=compileCatalog(complete),universe=buildUniverse(slim(compiled));
const N=universe.nodes.key.length;

test('every stored position, move and named line is in the universe',()=>{
 assert.equal(N,compiled.graph.nodes.length);
 assert.equal(universe.totals.positions,compiled.graph.nodes.length);
 assert.equal(universe.totals.moves,compiled.graph.edges.length);
 assert.equal(universe.totals.namedLines,complete.lines.filter(l=>l.kind==='opening').length);
 assert.equal(new Set(universe.nodes.key).size,N);
 // Each move is either a tree edge (one per non-root position) or a transposition link.
 assert.equal(N-1+universe.links.length,compiled.graph.edges.length);
 assert.deepEqual(universe.landmarks.map(l=>l.title).sort(),['The Evergreen Game','The Opera Game']);
});

test('the drawn path to each position replays to that exact position',()=>{
 for(let i=0;i<N;i+=3){const board=new Chess();for(const san of pathTo(universe,i))board.move(san);assert.equal(positionKey(board.fen()),universe.nodes.key[i],`path to ${universe.nodes.key[i]}`);}
});

test('positions take their own family name, or inherit the nearest named ancestor',()=>{
 const {name,family,parent}=universe.nodes;
 for(let i=1;i<N;i++){
  const own=name[i]>=0?familyOf(universe.names[name[i]].split(' / ')[0]):null;
  const expected=own??(family[parent[i]]>=0?universe.families[family[parent[i]]].name:null);
  assert.equal(family[i]>=0?universe.families[family[i]].name:null,expected,`family of ${universe.nodes.key[i]}`);
 }
 const sicilian=universe.families.find(f=>f.name==='Sicilian Defense');
 assert.equal(sicilian.featured,true);
 assert.deepEqual(pathTo(universe,sicilian.root),['e4','c5']);
});

test('each featured opening is pinned once, at its shallowest position',()=>{
 assert.equal(universe.featuredNodes.length,FEATURED_OPENINGS.length);
 const shown=universe.featuredNodes.map(i=>universe.names[universe.nodes.name[i]].split(' / ')[0]);
 assert.deepEqual([...shown].sort(),[...FEATURED_OPENINGS].sort());
 for(const i of universe.featuredNodes){const title=universe.names[universe.nodes.name[i]].split(' / ')[0];
  const shallowest=Math.min(...universe.nodes.name.map((n,j)=>n>=0&&universe.names[n].split(' / ').includes(title)?universe.nodes.depth[j]:Infinity));
  assert.equal(universe.nodes.depth[i],shallowest,title);}
});

test('layout is deterministic and radius follows depth',()=>{
 assert.deepEqual(buildUniverse(slim(compiled)),universe);
 for(let i=0;i<N;i+=11){const r=Math.hypot(universe.nodes.x[i],universe.nodes.y[i]);assert.ok(Math.abs(r-radius(universe.nodes.depth[i]))<0.2,`radius at ${i}`);}
 assert.equal(universe.radii.length,universe.maxDepth+1);
});

test('inconsistent graphs fail loudly instead of drawing a partial universe',()=>{
 const input=slim(compiled);
 assert.throws(()=>buildUniverse({...input,edges:[...input.edges,{from:'missing',to:input.nodes[1].id,san:'e4'}]}),/unknown position/);
 assert.throws(()=>buildUniverse({...input,nodes:input.nodes.filter(n=>n.depth!==0)}),/starting position/);
 const orphan=input.nodes.find(n=>n.depth===3);
 assert.throws(()=>buildUniverse({...input,edges:input.edges.filter(e=>e.to!==orphan.id)}),/without a route/);
});
