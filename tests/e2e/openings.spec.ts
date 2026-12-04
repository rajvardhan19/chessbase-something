import {test,expect} from '@playwright/test';
test('restored universe renders actual graph data, filters and exact-position practice',async({page,request})=>{
 const result=await request.get('/api/explore');expect(result.ok()).toBeTruthy();const data=await result.json();expect(data.storage.backend).toBe(process.env.OPENING_E2E_BACKEND||'catalog');expect(data.coverage.namedLines).toBe(3865);expect(data.graph.games.length).toBeLessThanOrEqual(20);expect(data.graph.nodes.length).toBeLessThan(1000);
 await page.goto('/explore#view=map');await expect(page.getByRole('group',{name:'Opening repertoire'})).toBeVisible();
 await page.getByRole('button',{name:'♚ Black perspective',exact:true}).click();
 await page.getByLabel('Search all openings').fill('Sicilian Defense');await expect(page.locator('.catalog-navigator [role=status]')).not.toHaveText('Loading…');await expect(page.locator('.atlas-intro')).toContainText('3,865');await page.getByLabel('Find in visible routes').fill('Sicilian');await page.getByRole('button',{name:/^Sicilian Defense/,exact:false}).first().click();
 await expect(page.locator('.atlas-inspector .square').first()).toHaveAttribute('title',/h1/);
 const fen=(await page.locator('.atlas-inspector [role=img]').getAttribute('aria-label'))!.split('FEN: ')[1];
 const popupPromise=page.waitForEvent('popup');await page.getByRole('link',{name:'Play from here'}).click();const practice=await popupPromise;
 await expect(practice.getByLabel('Your side')).toHaveValue('b');expect(new URL(practice.url()).searchParams.get('fen')).toBe(fen);
 await practice.getByRole('button',{name:'Start practice'}).click();if(fen.split(' ')[1]==='w')await expect(practice.getByLabel('Practice moves')).not.toHaveText('No moves played yet.');await expect(practice.getByRole('status')).toHaveText('Your turn');await practice.close();
 await expect(page.locator('.atlas-inspector h2')).toContainText('Sicilian Defense');
});
test('historic source and original replay are restored',async({page})=>{
 await page.goto('/#view=map');await page.getByRole('button',{name:/^Historic position: The Opera Game/}).press('Enter');await page.getByText('Story, routes & sources',{exact:true}).click();await page.getByRole('button',{name:'Reveal original game'}).click();await page.getByRole('button',{name:'Next original move'}).click();await expect(page.getByRole('dialog')).toContainText('10. Nxb5');
});
test('database failure is explicit and never replaced by mock graph data',async({page})=>{
 await page.route('**/api/explore*',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'The opening graph is unavailable.'})}));await page.goto('/explore#view=map');await expect(page.locator('.atlas-error')).toContainText('The opening graph is unavailable');await expect(page.locator('[data-node]')).toHaveCount(0);
});
test('mobile viewport and invalid FEN links are handled',async({page})=>{await page.setViewportSize({width:390,height:844});await page.goto('/explore#view=map');await expect(page.locator('[data-node]').first()).toBeAttached();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await page.screenshot({path:'/tmp/continuum-mobile.png'});await page.goto('/play?fen=invalid');await expect(page.locator('.practice-error')).toContainText('Position unavailable');});

test('Neo4j neighbor endpoint returns legal stored transitions',async({request})=>{test.skip(process.env.OPENING_E2E_BACKEND!=='neo4j','Real database mode only');const data=await (await request.get('/api/explore')).json();const root=data.graph.nodes.find((n:{depth:number})=>n.depth===0);const response=await request.get('/api/explore/neighbors?'+new URLSearchParams({fen:root.fen}));expect(response.ok()).toBeTruthy();expect((await response.json()).moves.map((m:{san:string})=>m.san).sort()).toEqual(expect.arrayContaining(['Nf3','c4','d4','e4']));expect((await request.get('/api/explore/neighbors?fen=invalid')).status()).toBe(400);});

test('global catalog search, family paging, empty results and input validation',async({request,page})=>{
 const result=await (await request.get('/api/explore?q=Najdorf')).json();expect(result.graph.games.length).toBeGreaterThan(0);expect(result.graph.games.length).toBeLessThanOrEqual(20);expect(result.graph.games.every((g:{name:string})=>g.name.includes('Najdorf'))).toBeTruthy();
 const empty=await (await request.get('/api/explore?q=zzzznomatch')).json();expect(empty.graph.nodes).toEqual([]);expect((await request.get('/api/explore?page=-1')).status()).toBe(400);
 await page.goto('/explore#view=map');await expect(page.locator('[data-node]').first()).toBeAttached();await page.screenshot({path:'/tmp/continuum-desktop.png'});await page.getByLabel('Opening family',{exact:true}).selectOption('Sicilian Defense');await expect(page.locator('.catalog-navigator [role=status]')).toContainText('1/');await page.getByRole('button',{name:'Next opening routes'}).click();await expect(page.locator('.catalog-navigator [role=status]')).toContainText('2/');
});

// Whole universe: the landing view draws every catalog line at once.
const paintedPixels=(page:import('@playwright/test').Page)=>page.evaluate(()=>{const c=document.querySelector<HTMLCanvasElement>('.universe-stage canvas');if(!c)return 0;const d=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n;});
test('whole universe draws every catalog line and opens families and positions',async({page,request})=>{
 const universe=await (await request.get('/api/explore/universe')).json();
 expect(universe.storage.backend).toBe(process.env.OPENING_E2E_BACKEND||'catalog');
 expect(universe.totals.namedLines).toBe(3865);expect(universe.totals.positions).toBeGreaterThan(8000);
 expect(universe.nodes.key.length).toBe(universe.totals.positions);expect(universe.families.length).toBe(universe.totals.families);
 await page.goto('/');
 await expect(page.getByRole('button',{name:'Whole universe'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.universe-panel h2')).toContainText('3,865');
 await expect(page.locator('.universe-panel li button')).toHaveCount(universe.totals.families);
 await expect.poll(()=>paintedPixels(page)).toBeGreaterThan(20000);
 await page.getByLabel('Filter opening families').fill('french');
 await page.locator('.universe-panel li button',{hasText:'French Defense'}).first().click();
 await expect(page.getByLabel('Opening family',{exact:true})).toHaveValue('French Defense');
 await expect(page.locator('.catalog-navigator [role=status]')).toContainText('1/');
 expect(new URL(page.url()).hash).toContain('family=French');
 await page.getByRole('button',{name:'Whole universe'}).click();
 const canvas=page.locator('.universe-stage canvas');await expect.poll(()=>paintedPixels(page)).toBeGreaterThan(20000);
 const box=(await canvas.boundingBox())!;let clicked='';
 // Find a named or unnamed position (not the start) under the pointer, then click it.
 search:for(const dy of [-.08,.06,-.12,.1,-.04])for(const dx of [-.06,.05,-.1,.08,-.03]){const x=box.x+box.width*(.37+dx),y=box.y+box.height*(.56+dy);await page.mouse.move(x,y);const tip=page.locator('.universe-tip');if(await tip.count()&&(await tip.locator('small').innerText()).includes('lines through this position')){clicked=await tip.locator('strong').innerText();await page.mouse.click(x,y);break search;}}
 expect(clicked).not.toBe('');
 await expect(page.getByRole('button',{name:'Detailed map'})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByLabel('Search all openings')).toHaveValue(/^1\. /);
 await expect(page.locator('.atlas-inspector')).toBeVisible();
});
test('universe database failure is explicit and draws nothing',async({page})=>{
 await page.route('**/api/explore/universe',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'The opening graph is unavailable.'})}));
 await page.goto('/');await expect(page.locator('.universe-error')).toContainText('The opening graph is unavailable');await expect(page.locator('.universe-stage canvas')).toHaveCount(0);
});
test('catalog search accepts move sequences',async({page,request})=>{
 const data=await (await request.get('/api/explore?'+new URLSearchParams({q:'1. e4 c5 2. Nf3'}))).json();
 expect(data.coverage.search).toBe('moves');expect(data.coverage.matchedLines).toBeGreaterThan(20);
 expect(data.graph.games.every((g:{positions:{san:string|null}[]})=>g.positions.slice(1,4).map(p=>p.san).join(' ')==='e4 c5 Nf3')).toBeTruthy();
 await page.goto('/explore#view=map');await expect(page.locator('[data-node]').first()).toBeAttached();
 await page.getByLabel('Search all openings').fill('e4 c5 Nf3');
 await expect(page.locator('.catalog-navigator [role=status]')).toContainText(`${data.coverage.matchedLines} matches`);
});
test('featured openings stay labelled on the detailed map',async({page})=>{
 await page.goto('/explore#view=map');await expect(page.locator('[data-node]').first()).toBeAttached();
 const labels=await page.locator('.node-label').allTextContents();
 for(const name of ['Sicilian Defense','French Defense','Caro-Kann Defense','Ruy Lopez','Italian Game',"Queen's Gambit",'English Opening','Réti Opening','London System',"King's Indian Defense",'Nimzo-Indian Defense','Sicilian Defense: Najdorf Variation'])expect(labels).toContain(name);
});
test('a position link opens the universe centred on that position',async({page})=>{
 await page.goto('/explore#'+new URLSearchParams({position:'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -'}));
 await expect(page.getByRole('button',{name:'Whole universe'})).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>paintedPixels(page)).toBeGreaterThan(5000);
 const centre=await page.evaluate(()=>{const header=document.querySelector('.atlas-header')!.getBoundingClientRect(),panel=document.querySelector('.universe-panel')!.getBoundingClientRect();return {x:(panel.left-8)/2,y:(header.bottom+innerHeight)/2};});
 await page.mouse.move(centre.x,centre.y);
 await expect(page.locator('.universe-tip strong')).toHaveText('Sicilian Defense');
});

