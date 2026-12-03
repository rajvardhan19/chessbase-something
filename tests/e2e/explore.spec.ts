import {test,expect} from '@playwright/test';
async function selectOpera(page:import('@playwright/test').Page){await page.getByRole('button',{name:/^Historic position: The Opera Game/}).press('Enter');}
test('full-screen universe reveals historic games and exact transposition routes',async({page})=>{
 await page.goto('/');await expect(page.locator('[data-historic]')).toHaveCount(2);
 await expect(page.getByLabel('Position preview')).toHaveCount(0);
 const bounds=await page.locator('.space-canvas').boundingBox();const viewport=page.viewportSize()!;expect(bounds).toEqual({x:0,y:0,width:viewport.width,height:viewport.height});
 await selectOpera(page);await expect(page.locator('.atlas-inspector h2')).toHaveText('The Opera Game');
 await page.getByText('Story, routes & sources',{exact:true}).click();
 await page.getByRole('button',{name:'Reveal original game'}).click();await page.getByRole('button',{name:'Next original move'}).click();await expect(page.getByRole('dialog')).toContainText('10. Nxb5');await page.getByRole('button',{name:'Close original game'}).click();
 await page.getByRole('button',{name:'✦ Discover',exact:true}).click();await page.locator('.junction-shortcuts button').first().click();
 await expect(page.getByLabel('Discover positions')).toHaveCount(0);
 expect(await page.locator('.route-list button').count()).toBeGreaterThan(1);await page.locator('.route-list button').first().click();await expect(page.getByText('Path highlighted')).toBeVisible();
 await page.getByLabel('Find an opening').fill('Ruy');await page.getByRole('button',{name:'Ruy Lopez',exact:true}).click();await expect(page.locator('.atlas-inspector h2')).toHaveText('Ruy Lopez');
 await page.getByRole('button',{name:'Close position preview'}).click();await expect(page.getByLabel('Position preview')).toHaveCount(0);
 const svg=page.getByRole('group',{name:'Interactive 3D opening position map'}),first=svg.locator('[data-node]').first(),before=await first.getAttribute('transform');
 await page.mouse.move(450,450);await page.mouse.down();await page.mouse.move(530,475);await page.mouse.up();await expect(first).not.toHaveAttribute('transform',before!);
});
test('separate practice tab preserves exact position and original universe',async({page})=>{
 await page.goto('/');await selectOpera(page);
 const board=page.locator('.atlas-inspector').getByRole('img',{name:/Chess position/});
 const label=await board.getAttribute('aria-label');const fen=label!.split('FEN: ')[1];
 const node=page.locator('[data-historic="opera-1858"]');const transform=await node.getAttribute('transform');
 const popupPromise=page.waitForEvent('popup');await page.getByRole('link',{name:'Play from here'}).click();const practice=await popupPromise;
 await expect(practice.getByRole('heading',{name:'The Opera Game'})).toBeVisible();expect(new URL(practice.url()).searchParams.get('fen')).toBe(fen);
 await practice.getByRole('button',{name:'Start practice'}).click();await practice.getByRole('button',{name:'c3 white knight',exact:true}).click();await practice.getByRole('button',{name:'b5 black pawn legal destination',exact:true}).click();
 await expect(practice.getByLabel('Practice moves')).toContainText('Nxb5 ·');await expect(practice.getByRole('status')).toHaveText('Your turn');
 await practice.getByRole('button',{name:'Undo turn'}).click();await expect(practice.getByLabel('Practice moves')).toHaveText('No moves played yet.');
 await expect(page.locator('.atlas-inspector h2')).toHaveText('The Opera Game');await expect(node).toHaveAttribute('transform',transform!);
 await practice.getByRole('button',{name:'Return to the opening space'}).click();await expect(practice.locator('.atlas-inspector h2')).toHaveText('The Opera Game');await practice.close();
});
test('mobile universe and separate practice fit the viewport',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await selectOpera(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight)).toBeTruthy();
 const popupPromise=page.waitForEvent('popup');await page.getByRole('link',{name:'Play from here'}).click();const practice=await popupPromise;await practice.setViewportSize({width:390,height:844});await expect(practice.getByRole('group',{name:'Playable chessboard'})).toBeVisible();
 const board=await practice.getByRole('group',{name:'Playable chessboard'}).boundingBox();expect(board!.x).toBeGreaterThanOrEqual(0);expect(board!.x+board!.width).toBeLessThanOrEqual(390);await practice.close();
 await page.getByRole('button',{name:'Close position preview'}).click();await expect(page.getByLabel('Position preview')).toHaveCount(0);
});
test('invalid practice links fail gracefully',async({page})=>{await page.goto('/play?fen=broken');await expect(page.getByRole('heading',{name:'Position unavailable'})).toBeVisible();});
test('repertoire shelves filter families and carry Black into practice',async({page})=>{
 await page.goto('/');await expect(page.locator('[data-historic]')).toHaveCount(2);
 await page.getByRole('button',{name:'♚ Black defenses',exact:true}).click();
 await expect(page.getByRole('button',{name:/^Sicilian Defense\. After/})).toBeVisible();
 await expect(page.getByRole('button',{name:/^Ruy Lopez\. After/})).toHaveCount(0);
 await expect(page.locator('[data-historic]')).toHaveCount(0);
 await page.getByLabel('Find an opening').fill('Ruy');await expect(page.getByRole('button',{name:'Ruy Lopez',exact:true})).toHaveCount(0);
 await page.getByLabel('Find an opening').fill('Sicilian');await page.getByRole('button',{name:'Sicilian Defense',exact:true}).click();
 await expect(page.locator('.atlas-inspector .square').first()).toHaveAttribute('title',/h1/);
 const popupPromise=page.waitForEvent('popup');await page.getByRole('link',{name:'Play from here'}).click();const practice=await popupPromise;
 await expect(practice.getByLabel('Your side')).toHaveValue('b');await practice.getByRole('button',{name:'Start practice'}).click();
 await expect(practice.getByLabel('Practice moves')).not.toHaveText('No moves played yet.');await expect(practice.getByRole('status')).toHaveText('Your turn');await practice.close();
 await page.getByRole('button',{name:'♔ White openings',exact:true}).click();await expect(page.getByRole('button',{name:/^Ruy Lopez\. After/})).toBeVisible();await expect(page.getByRole('button',{name:/^Sicilian Defense\. After/})).toHaveCount(0);
 await page.getByRole('button',{name:'All openings',exact:true}).click();await expect(page.locator('[data-historic]')).toHaveCount(2);
});
test('approaching a position centers its actual board and reset restores the camera',async({page})=>{
 await page.goto('/');await selectOpera(page);const node=page.locator('[data-historic="opera-1858"]');const original=await node.getAttribute('transform');
 await page.getByRole('button',{name:'Move closer to this position'}).click();await expect(node).toHaveAttribute('transform','translate(500,350)');await expect(node.locator('.position-glyph')).toBeVisible();
 await page.getByRole('button',{name:'Reset view',exact:true}).click();await expect(node).toHaveAttribute('transform',original!);
});
