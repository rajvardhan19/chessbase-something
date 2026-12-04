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
