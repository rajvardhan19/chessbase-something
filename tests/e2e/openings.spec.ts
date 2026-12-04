import {test,expect} from '@playwright/test';
test('restored universe renders actual graph data, filters and exact-position practice',async({page,request})=>{
 const result=await request.get('/api/explore');expect(result.ok()).toBeTruthy();const data=await result.json();expect(data.storage.backend).toBe(process.env.OPENING_E2E_BACKEND||'catalog');expect(data.coverage.namedLines).toBe(3865);expect(data.graph.games.length).toBeLessThanOrEqual(20);expect(data.graph.nodes.length).toBeLessThan(1000);
 await page.goto('/explore');await expect(page.getByRole('group',{name:'Opening repertoire'})).toBeVisible();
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
 await page.goto('/');await page.getByRole('button',{name:/^Historic position: The Opera Game/}).press('Enter');await page.getByText('Story, routes & sources',{exact:true}).click();await page.getByRole('button',{name:'Reveal original game'}).click();await page.getByRole('button',{name:'Next original move'}).click();await expect(page.getByRole('dialog')).toContainText('10. Nxb5');
});
test('database failure is explicit and never replaced by mock graph data',async({page})=>{
 await page.route('**/api/explore*',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'The opening graph is unavailable.'})}));await page.goto('/explore');await expect(page.locator('.atlas-error')).toContainText('The opening graph is unavailable');await expect(page.locator('[data-node]')).toHaveCount(0);
});
test('mobile viewport and invalid FEN links are handled',async({page})=>{await page.setViewportSize({width:390,height:844});await page.goto('/explore');await expect(page.locator('[data-node]').first()).toBeAttached();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await page.screenshot({path:'/tmp/continuum-mobile.png'});await page.goto('/play?fen=invalid');await expect(page.locator('.practice-error')).toContainText('Position unavailable');});

test('Neo4j neighbor endpoint returns legal stored transitions',async({request})=>{test.skip(process.env.OPENING_E2E_BACKEND!=='neo4j','Real database mode only');const data=await (await request.get('/api/explore')).json();const root=data.graph.nodes.find((n:{depth:number})=>n.depth===0);const response=await request.get('/api/explore/neighbors?'+new URLSearchParams({fen:root.fen}));expect(response.ok()).toBeTruthy();expect((await response.json()).moves.map((m:{san:string})=>m.san).sort()).toEqual(expect.arrayContaining(['Nf3','c4','d4','e4']));expect((await request.get('/api/explore/neighbors?fen=invalid')).status()).toBe(400);});

test('global catalog search, family paging, empty results and input validation',async({request,page})=>{
 const result=await (await request.get('/api/explore?q=Najdorf')).json();expect(result.graph.games.length).toBeGreaterThan(0);expect(result.graph.games.length).toBeLessThanOrEqual(20);expect(result.graph.games.every((g:{name:string})=>g.name.includes('Najdorf'))).toBeTruthy();
 const empty=await (await request.get('/api/explore?q=zzzznomatch')).json();expect(empty.graph.nodes).toEqual([]);expect((await request.get('/api/explore?page=-1')).status()).toBe(400);
 await page.goto('/explore');await expect(page.locator('[data-node]').first()).toBeAttached();await page.screenshot({path:'/tmp/continuum-desktop.png'});await page.getByLabel('Opening family',{exact:true}).selectOption('Sicilian Defense');await expect(page.locator('.catalog-navigator [role=status]')).toContainText('1/');await page.getByRole('button',{name:'Next opening routes'}).click();await expect(page.locator('.catalog-navigator [role=status]')).toContainText('2/');
});
