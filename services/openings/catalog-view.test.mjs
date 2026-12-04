import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectCatalogView,PAGE_SIZE} from './catalog-view.mjs';
const catalog=JSON.parse(readFileSync(new URL('../../data/openings/complete.json',import.meta.url),'utf8'));
test('every catalog line is reachable through bounded pages, including overview-displaced lines',()=>{
 const first=selectCatalogView(catalog);assert.equal(first.coverage.namedLines,3865);assert.ok(first.lines.some(l=>l.kind==='historic'));const seen=new Set();
 for(let page=0;page<first.coverage.pages;page++){const view=selectCatalogView(catalog,{page});assert.ok(view.lines.length<=PAGE_SIZE);for(const l of view.lines)seen.add(l.id);}
 assert.equal(seen.size,catalog.lines.length);
});
test('global name/ECO search, family filtering, empty results and page bounds',()=>{
 const result=selectCatalogView(catalog,{q:'najdorf'});assert.ok(result.coverage.matchedLines>20);assert.ok(result.lines.every(l=>l.name.toLowerCase().includes('najdorf')));
 assert.ok(selectCatalogView(catalog,{q:'B90'}).lines.every(l=>l.eco==='B90'));
 assert.ok(selectCatalogView(catalog,{family:'French Defense'}).lines.every(l=>l.name.split(':')[0]==='French Defense'));
 assert.equal(selectCatalogView(catalog,{q:'no-such-opening-zz'}).lines.length,0);
 const last=selectCatalogView(catalog,{page:99999});assert.equal(last.coverage.page,last.coverage.pages-1);
});
test('move searches match move order, with or without move numbers',async()=>{
 const {moveQuery,moveTokens}=await import('./catalog-view.mjs');
 const starts=(l,moves)=>moves.every((m,i)=>moveTokens(l.pgn)[i]===m.toLocaleLowerCase());
 const sicilian=selectCatalogView(catalog,{q:'e4 c5'});
 assert.equal(sicilian.coverage.search,'moves');
 assert.equal(sicilian.coverage.matchedLines,catalog.lines.filter(l=>starts(l,['e4','c5'])).length);
 assert.ok(sicilian.lines.length&&sicilian.lines.every(l=>starts(l,['e4','c5'])));
 assert.equal(selectCatalogView(catalog,{q:'1. e4 c5 2. Nf3 d6'}).coverage.matchedLines,selectCatalogView(catalog,{q:'e4 c5 nf3 d6'}).coverage.matchedLines);
 const ruy=selectCatalogView(catalog,{q:'1.e4 e5 2.Nf3 Nc6 3.Bb5'});assert.ok(ruy.lines.every(l=>l.name.startsWith('Ruy Lopez')||starts(l,['e4','e5','Nf3','Nc6','Bb5'])));
 // No line starts with Bb5, so the sequence is found anywhere in the line instead.
 const bb5=selectCatalogView(catalog,{q:'Bb5'});assert.equal(bb5.coverage.search,'moves-anywhere');assert.ok(bb5.lines.every(l=>moveTokens(l.pgn).includes('bb5')));
 assert.equal(selectCatalogView(catalog,{q:'e4 c5',family:'French Defense'}).coverage.matchedLines,0);
 // Names and ECO codes are not mistaken for moves.
 assert.equal(moveQuery('B90'),null);assert.equal(moveQuery('Sicilian e4'),null);assert.deepEqual(moveQuery('0-0 Nf3'),['o-o','nf3']);
 assert.deepEqual(selectCatalogView(catalog).coverage.featured.length,12);
});
