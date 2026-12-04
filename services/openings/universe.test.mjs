import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Chess} from 'chess.js';
import {compileCatalog,positionKey} from './model.mjs';
import {buildUniverse,familyOf,pathTo,radius,sideOf} from './universe.mjs';
import {FEATURED_OPENINGS} from './catalog-view.mjs';

const complete=JSON.parse(readFileSync(new URL('../../data/openings/complete.json',import.meta.url),'utf8'));
const slim=data=>({revision:'test',nodes:data.graph.nodes.map(n=>({id:n.id,depth:n.depth})),edges:data.graph.edges.map(e=>({from:e.from,to:e.to,san:e.move})),annotations:data.annotations});
const eco={};for(const l of complete.lines)if(l.kind==='opening'&&l.eco)(eco[l.name]??=[]).includes(l.eco)||eco[l.name].push(l.eco);
const compiled=compileCatalog(complete),universe=buildUniverse({...slim(compiled),eco});
const N=universe.nodes.key.length;

test('every stored position, move and named line is in the universe',()=>{
 assert.equal(N,compiled.graph.nodes.length);
 assert.equal(universe.totals.positions,compiled.graph.nodes.length);
 assert.equal(universe.totals.moves,compiled.graph.edges.length);
 assert.equal(universe.totals.namedLines,complete.lines.filter(l=>l.kind==='opening').length);
 assert.equal(new Set(universe.nodes.key).size,N);
 // Each move is either a tree edge (one per non-root position) or a transposition link.
 assert.equal(N-1+universe.links.length,compiled.graph.edges.length);
 const stories=complete.lines.filter(l=>l.kind==='historic'||l.kind==='trap').map(l=>l.name).sort();
 assert.deepEqual(universe.landmarks.map(l=>l.title).sort(),stories);
 assert.ok(stories.includes('The Opera Game')&&stories.includes('The Immortal Game')&&stories.includes('Fool’s Mate'));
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
 assert.deepEqual(buildUniverse({...slim(compiled),eco}),universe);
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

test('transposition links carry the move that makes them, and it replays',()=>{
 for(const [a,b,san] of universe.links){const board=new Chess();for(const m of pathTo(universe,a))board.move(m);board.move(san);assert.equal(positionKey(board.fen()),universe.nodes.key[b]);}
});

test('ECO codes and historic stories travel with the layout',()=>{
 assert.equal(universe.ecos.length,universe.names.length);assert.ok(universe.ecos.every(Boolean));
 const najdorf=universe.names.findIndex(n=>n.split(' / ')[0]==='Sicilian Defense: Najdorf Variation');assert.ok(universe.ecos[najdorf].includes('B90'));
 for(const l of universe.landmarks){assert.equal(l.story.title,l.title);assert.ok(l.story.positions.length>l.story.ply);assert.match(l.story.source,/^https?:/);}
});

test('perspective sides: named defenses are Black, named systems are White, otherwise the last mover',()=>{
 const side=name=>universe.families.find(f=>f.name===name)?.side;
 for(const name of ['Sicilian Defense','French Defense','Caro-Kann Defense',"King's Indian Defense",'Nimzo-Indian Defense',"Queen's Gambit Declined",'Englund Gambit','Latvian Gambit'])assert.equal(side(name),'b',name);
 for(const name of ['Ruy Lopez','Italian Game','English Opening','London System','Réti Opening',"Queen's Gambit",'Danish Gambit',"King's Gambit"])assert.equal(side(name),'w',name);
 assert.ok(universe.families.every(f=>f.side==='w'||f.side==='b'));
 // Name words win over move order (Lichess ends the King's Indian Defense on a White move).
 assert.equal(sideOf("King's Indian Defense",'b'),'b');assert.equal(sideOf('Torre Attack','w'),'w');assert.equal(sideOf('Some Game','w'),'b');assert.equal(sideOf('Some Game','b'),'w');
});
