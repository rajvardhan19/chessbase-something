import {test, expect} from '@playwright/test';
test('captured championship replays legal moves with visible attribution',async({page,request})=>{
 const bootstrap=await request.get('/api/championship');
 test.skip(bootstrap.status()===503,'No local championship capture; CI must not download live sources');
 expect(bootstrap.ok()).toBeTruthy();
 const body=await bootstrap.json();
 expect(body.round.positions).toHaveLength(1);expect(body.round.result).toBe('*');
 expect(bootstrap.headers()['cache-control']).toBe('no-store');
 await page.goto('/championship');
 await expect(page.locator('.fixture-label')).toBeVisible();
 await expect(page.getByRole('link',{name:'CC BY-SA 4.0'})).toBeVisible();
 await expect(page.locator('.result-banner')).toHaveCount(0);
 await page.getByRole('button',{name:'Championship start',exact:true}).click();
 await page.getByRole('button',{name:'Next championship move',exact:true}).click();
 await expect(page.locator('.move-list button')).toHaveCount(1);
 await page.getByRole('button',{name:'Championship end',exact:true}).click();
 await expect(page.locator('.result-banner')).toBeVisible();
 await page.getByRole('button',{name:'Championship start',exact:true}).click();
 await expect(page.locator('.result-banner')).toHaveCount(0);
 await expect(page.locator('.move-list button')).toHaveCount(0);
});

test('reviewed real history opens a mini-board without changing the main cursor',async({page,request})=>{
 const response=await request.get('/api/championship');
 test.skip(response.status()===503,'No local championship data');
 const base=await response.json();
 test.skip(!base.context?.corpusSize,'No reviewed local historical corpus');
 let found: {id:string;ply:number}|undefined;
 for(const round of base.rounds) {
  for(const ply of [4,5,6,8]) {
   const r=await request.get(`/api/championship?round=${round.id}&ply=${ply}`);
   if(r.ok() && (await r.json()).context.matches.length) {found={id:round.id,ply};break;}
  }
  if(found) break;
 }
 expect(found,'A real shared opening position should be present').toBeTruthy();
 await page.goto('/championship');
 await expect(page.getByLabel('Championship game')).toBeVisible();
 await page.getByLabel('Championship game').selectOption(found!.id);
 await page.getByLabel('Championship position').fill(String(found!.ply));
 await page.getByRole('button',{name:'Explore historical game'}).first().click();
 const panel=page.getByRole('region',{name:'Real historical comparison'});
 await expect(panel).toBeVisible();
 await panel.getByRole('button',{name:'Next historical move'}).click();
 await expect(page.getByLabel('Championship position')).toHaveValue(String(found!.ply));
 await page.getByText('Sources & coverage', {exact:false}).click();
 await expect(page.getByText('Retrospective historical context')).toBeVisible();
});

test('following receives a takeback correction and reports reconnection',async({page,request})=>{
 const initial=await request.get('/api/championship');
 test.skip(initial.status()===503,'No local championship capture');
 const start=await initial.json();
 const next=await (await request.get(`/api/championship?round=${start.round.id}&ply=2`)).json();
 let corrected=false;
 await page.route('**/api/championship?*',async route=>{
  const latest=new URL(route.request().url()).searchParams.get('ply')==='latest';
  const body=structuredClone(latest?next:start);
  body.feed={state:corrected?'reconnecting':'connected',roundId:body.round.id,detail:'Test transport state',updatedAt:new Date().toISOString()};
  if(latest && corrected){body.round.positions=body.round.positions.slice(0,2);body.round.visiblePly=1;body.round.maxPly=1;body.round.revision=2;body.round.change={kind:'correction',changedFromPly:2};}
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/championship');
 await expect(page.getByText('Feed: connected',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Follow latest received'}).click();
 await expect(page.locator('.move-list button')).toHaveCount(2);
 corrected=true;
 await expect(page.locator('.move-list button')).toHaveCount(1,{timeout:12000});
 await expect(page.getByText(/Source correction applied from ply 2/)).toBeVisible();
 await expect(page.getByText('Feed: reconnecting',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Stop following'}).click();
 await expect(page.getByRole('button',{name:'Follow latest received'})).toBeVisible();
});


test('replay plays, pauses, and fits a mobile screen',async({page,request})=>{
 const response=await request.get('/api/championship');
 test.skip(response.status()===503,'No local championship capture');
 await page.setViewportSize({width:390,height:844});
 await page.goto('/championship');
 await page.getByRole('button',{name:'Championship start',exact:true}).click();
 await page.getByRole('button',{name:'Start watching',exact:true}).click();
 await expect(page.getByLabel('Championship position')).not.toHaveValue('0');
 await page.getByRole('button',{name:'Pause replay',exact:true}).click();
 const stopped=await page.getByLabel('Championship position').inputValue();
 await page.waitForTimeout(2300);
 await expect(page.getByLabel('Championship position')).toHaveValue(stopped);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 await expect(page.getByRole('button',{name:'Play replay',exact:true})).toBeVisible();
});


test('featured chapters explain the board and preserve historical comparison',async({page,request})=>{
 const response=await request.get('/api/championship?ply=featured');
 test.skip(response.status()===503,'No local championship capture');
 const data=await response.json();
 test.skip(!data.story?.chapters.length,'No reviewed featured chapters for this game');
 await page.goto('/championship');
 await expect(page.getByLabel('Championship position')).toHaveValue('8');
 await expect(page.getByRole('heading',{name:'The lines diverge at Black’s fourth move.'})).toBeVisible();
 await expect(page.getByText('Exact match through 4.Nf3 only. After Black’s reply, these are different positions.')).toBeVisible();
 await page.getByRole('button',{name:'Explore historical game'}).first().click();
 await expect(page.getByRole('region',{name:'Real historical comparison'})).toBeVisible();
 await page.getByRole('navigation',{name:'Game chapters'}).getByRole('button',{name:/The unusual capture/}).click();
 await expect(page.getByLabel('Championship position')).toHaveValue('48');
 await expect(page.getByRole('heading',{name:'The pawn that captures an empty square.'})).toBeVisible();
 await expect(page.locator('.champ-board .story-square')).toHaveCount(3);
 await page.getByRole('button',{name:'See the position before this move'}).click();
 await expect(page.getByLabel('Championship position')).toHaveValue('47');
 await expect(page.getByRole('heading',{name:'The pawn that captures an empty square.'})).toHaveCount(0);
});
