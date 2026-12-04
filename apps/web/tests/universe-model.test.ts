// Run with `npm run test:web`. Uses the real catalog and server layout, not a hand-made fixture.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Chess} from "chess.js";
import {compileCatalog,positionKey} from "../../../services/openings/model.mjs";
import {buildUniverse} from "../../../services/openings/universe.mjs";
import {buildModel,type UniverseData} from "../app/components/universe/model.ts";

const catalog=JSON.parse(readFileSync(new URL("../../../data/openings/complete.json",import.meta.url),"utf8"));
const compiled=compileCatalog(catalog);
const eco:Record<string,string[]>={};for(const l of catalog.lines)if(l.kind==="opening"&&l.eco)(eco[l.name]??=[]).includes(l.eco)||eco[l.name].push(l.eco);
const data={...buildUniverse({revision:"test",nodes:compiled.graph.nodes.map((n:{id:string;depth:number})=>({id:n.id,depth:n.depth})),edges:compiled.graph.edges.map((e:{from:string;to:string;move:string})=>({from:e.from,to:e.to,san:e.move})),annotations:compiled.annotations as Parameters<typeof buildUniverse>[0]["annotations"],eco}),storage:{backend:"catalog",revision:"test"}} as unknown as UniverseData;
const model=buildModel(data);
const keyAfter=(moves:string[])=>{const b=new Chess();for(const m of moves)b.move(m);return positionKey(b.fen());};
const count=(mask:Uint8Array)=>mask.reduce((n,v)=>n+v,0);

test("walking moves reaches the exact position, with or without move numbers",()=>{
  const {node,matched}=model.walk(["e4","c5","Nf3","d6"]);
  assert.equal(matched,4);assert.equal(data.nodes.key[node],keyAfter(["e4","c5","Nf3","d6"]));
  const result=model.search("1. e4 c5 2. Nf3");assert.equal(result.kind,"moves");
  if(result.kind==="moves")assert.equal(data.nodes.key[result.node],keyAfter(["e4","c5","Nf3"]));
  // The walk follows transposition links too: every link's own move order reaches its target.
  for(const [a,b,san] of data.links.slice(0,40)){const route=[...model.path(a),san],w=model.walk(route);assert.equal(w.matched,route.length);assert.equal(w.node,b);assert.equal(data.nodes.key[b],keyAfter(route));}
});

test("a partial walk reports how far the catalog goes",()=>{
  const result=model.search("e4 e5 Ke2 Ke7 Ke1");
  assert.equal(result.kind,"moves");if(result.kind!=="moves")return;
  assert.ok(result.matched<result.requested);assert.equal(data.nodes.key[result.node],keyAfter(["e4","e5","Ke2","Ke7"].slice(0,result.matched)));
});

test("a branch holds the path from the start and every continuation, transpositions included",()=>{
  const sicilian=model.walk(["e4","c5"]).node,mask=model.branch(sicilian);
  assert.equal(mask[0],1);assert.equal(mask[model.walk(["e4"]).node],1);
  assert.equal(mask[model.walk(["e4","c5","Nf3","d6","d4","cxd4","Nxd4","Nf6","Nc3","a6"]).node],1,"Najdorf is in the Sicilian branch");
  assert.equal(mask[model.walk(["e4","e5"]).node],0);
  for(const [a,b] of data.links)if(mask[a])assert.equal(mask[b],1,"a transposition out of the branch stays lit");
});

test("name, ECO and anywhere-in-the-line search",()=>{
  const najdorf=model.search("najdorf");assert.equal(najdorf.kind,"name");
  if(najdorf.kind==="name"){assert.ok(najdorf.nodes.length>10);assert.ok(najdorf.nodes.every(i=>model.names(i).some(n=>n.toLowerCase().includes("najdorf"))));}
  const b90=model.search("B90");assert.equal(b90.kind,"name");
  if(b90.kind==="name"){assert.ok(b90.nodes.length>0);assert.ok(b90.nodes.every(i=>data.ecos[data.nodes.name[i]].includes("B90")));}
  const french=model.search("French");if(french.kind==="name")assert.ok(french.families.some(f=>data.families[f].name==="French Defense"));
  const bb5=model.search("Bb5");assert.equal(bb5.kind,"moves-anywhere");
  if(bb5.kind==="moves-anywhere"){assert.ok(bb5.nodes.length>10);assert.ok(bb5.nodes.every(i=>model.path(i).at(-1)!.replace(/[+#]/g,"")==="Bb5"));}
  assert.equal(model.search("  ").kind,"empty");
});

test("first-move and perspective masks",()=>{
  const d4=model.firstMoveMask("d4"),all=model.N;
  assert.ok(count(d4)>1000&&count(d4)<all);assert.equal(d4[model.walk(["d4","Nf6","c4","e6","Nc3","Bb4"]).node],1);assert.equal(d4[model.walk(["e4"]).node],0);
  const black=model.sideMask("b"),white=model.sideMask("w");
  assert.equal(black[model.walk(["e4","c5"]).node],1,"Sicilian is Black's");assert.equal(white[model.walk(["e4","e5","Nf3","Nc6","Bb5"]).node],1,"Ruy Lopez is White's");
  for(let i=1;i<all;i++)assert.ok(!(black[i]&&white[i]));
});

test("routes into a junction are distinct move orders that all reach it",()=>{
  const junction=model.junctions()[0];const routes=model.routesInto(junction);
  assert.ok(routes.length>1);
  for(const route of routes)assert.equal(keyAfter(route),data.nodes.key[junction]);
  assert.equal(new Set(routes.map(r=>r.join(" "))).size,routes.length);
});
