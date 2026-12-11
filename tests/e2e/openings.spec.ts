import {test,expect,type Page} from '@playwright/test';

// One explorer: every opening on the 3D universe canvas. Selection, search, perspective and
// first-move filters light up part of it. Runs against the production build (port 3107).
const backend=process.env.OPENING_E2E_BACKEND||'catalog';
const canvas=(page:Page)=>page.locator('.universe-stage canvas');
const camera=(page:Page)=>canvas(page).evaluate(c=>({...(c as HTMLCanvasElement).dataset}) as Record<string,string>);
const lit=async(page:Page)=>Number((await camera(page)).lit);
const painted=(page:Page)=>page.evaluate(()=>{const c=document.querySelector<HTMLCanvasElement>('.universe-stage canvas');if(!c)return 0;const d=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n;});
async function open(page:Page,path='/'){await page.goto(path);await expect(canvas(page)).toBeVisible();await expect.poll(()=>painted(page)).toBeGreaterThan(5000);}
/** Hover the canvas until the tooltip offers to light up an opening, click there, and return the tooltip's title. */
async function pickPosition(page:Page){
 const box=(await canvas(page).boundingBox())!;
 for(const dy of [-.1,.08,-.05,.12,0])for(const dx of [-.08,.07,-.12,.1,-.03]){
  const x=box.x+box.width*(.4+dx),y=box.y+box.height*(.55+dy);await page.mouse.move(x,y);const tip=page.locator('.universe-tip');
  if(await tip.count()&&(await tip.locator('small').innerText()).includes('light up this opening')){const title=await tip.locator('strong').innerText();await page.mouse.click(x,y);return title;}
 }
 throw new Error('No position found under the pointer');
}

test('the universe draws every catalog line from the active backend',async({page,request})=>{
 const u=await (await request.get('/api/explore/universe')).json();
 expect(u.storage.backend).toBe(backend);expect(u.totals.namedLines).toBe(3865);expect(u.totals.positions).toBeGreaterThan(8000);
 expect(u.families.every((f:{side:string})=>f.side==='w'||f.side==='b')).toBeTruthy();
 expect(u.links.every((l:unknown[])=>typeof l[2]==='string')).toBeTruthy();
 await open(page);
 await expect(page.locator('.universe-title')).toContainText('3,865');
 await expect(page.locator('.universe-body .family-row')).toHaveCount(u.totals.families);
 await expect.poll(()=>lit(page)).toBe(u.totals.positions);
 await expect(page.getByRole('button',{name:'Detailed map'})).toHaveCount(0);
});

test('clicking a position lights up only its branch and opens the inspector with practice',async({page})=>{
 await open(page);const total=await lit(page);
 const title=await pickPosition(page);
 await expect(page.locator('.universe-inspector h2')).toHaveText(title);
 await expect.poll(()=>lit(page)).toBeLessThan(total);expect(await lit(page)).toBeGreaterThan(0);
 expect(new URL(page.url()).hash).toContain('position=');
 const fen=(await page.locator('.universe-inspector [role=img]').getAttribute('aria-label'))!.split('FEN: ')[1];
 const popupPromise=page.waitForEvent('popup');await page.getByRole('link',{name:/Play from here/}).click();const practice=await popupPromise;
 expect(new URL(practice.url()).searchParams.get('fen')).toBe(fen);await practice.close();
 await page.keyboard.press('Escape');await expect.poll(()=>lit(page)).toBe(total);await expect(page.locator('.universe-inspector')).toHaveCount(0);
});

test('Black perspective flips the board, plays Black and lights up Black openings',async({page})=>{
 await open(page);const total=await lit(page);
 await page.getByRole('button',{name:'♚ Black perspective',exact:true}).click();
 await expect(page.locator('.universe-perspective')).toContainText("Black's");
 await expect.poll(()=>lit(page)).toBeLessThan(total);expect(await lit(page)).toBeGreaterThan(total/4);
 await page.getByLabel('Search openings').fill('Sicilian Defense');
 await page.locator('.universe-body .family-row',{hasText:'Sicilian Defense'}).click();
 await expect(page.locator('.universe-inspector .inspector-eyebrow')).toContainText("Black's opening");
 await expect(page.locator('.universe-inspector .square').first()).toHaveAttribute('title',/h1/);
 await page.getByRole('button',{name:'Light up its first position'}).click();
 await expect(page.locator('.universe-inspector h2')).toHaveText('Sicilian Defense');
 const fen=(await page.locator('.universe-inspector [role=img]').getAttribute('aria-label'))!.split('FEN: ')[1];
 const popupPromise=page.waitForEvent('popup');await page.getByRole('link',{name:/Play from here/}).click();const practice=await popupPromise;
 await expect(practice.getByLabel('Your side')).toHaveValue('b');expect(new URL(practice.url()).searchParams.get('fen')).toBe(fen);
 await practice.getByRole('button',{name:'Start practice'}).click();if(fen.split(' ')[1]==='w')await expect(practice.getByLabel('Practice moves')).not.toHaveText('No moves played yet.');await expect(practice.getByRole('status')).toHaveText('Your turn');await practice.close();
});

test('first-move filter and perspective dim everything outside them',async({page})=>{
 await open(page);const total=await lit(page);
 await page.getByRole('button',{name:'1.d4',exact:true}).click();
 await expect(page.getByRole('button',{name:'1.d4',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>lit(page)).toBeLessThan(total);const d4=await lit(page);
 await page.getByRole('button',{name:'♔ White perspective',exact:true}).click();
 await expect.poll(()=>lit(page)).toBeLessThan(d4);
 await page.getByRole('button',{name:'All paths'}).click();await page.getByRole('button',{name:'All openings'}).click();
 await expect.poll(()=>lit(page)).toBe(total);
});

test('search finds names, ECO codes and move orders, and selects a result',async({page})=>{
 await open(page);const search=page.getByLabel('Search openings'),body=page.locator('.universe-body');
 await search.fill('1. e4 c5 2. Nf3');await expect(body).toContainText('This move order');await expect(body).toContainText('1. e4 c5 2. Nf3');
 await search.fill('Bb5');await expect(body).toContainText('Lines that play');
 await search.fill('B90');await expect(body.locator('.universe-row').first()).toContainText('B90');
 await search.fill('zzzz');await expect(body).toContainText('No opening name or ECO code matches');
 await search.fill('najdorf');const rows=body.locator('.universe-row');await expect(rows.first()).toBeVisible();
 for(const text of await rows.locator('strong').allInnerTexts())expect(text.toLowerCase()).toContain('najdorf');
 await rows.first().click();await expect(page.locator('.universe-inspector h2')).toContainText('Najdorf');await expect(search).toHaveValue('');
});

test('historic source and original replay are restored',async({page})=>{
 await open(page);await page.locator('.universe-body .universe-row',{hasText:'The Opera Game'}).click();
 await expect(page.locator('.universe-inspector')).toContainText('HISTORIC POSITION');
 await page.getByRole('button',{name:'Reveal original game'}).click();await page.getByRole('button',{name:'Next original move'}).click();await expect(page.getByRole('dialog')).toContainText('10. Nxb5');
});

test('famous games and opening traps are listed, and practice starts as the side to move',async({page})=>{
 await open(page);const body=page.locator('.universe-body');
 await expect(body.locator('h3',{hasText:'Famous games'})).toContainText('9');await expect(body.locator('h3',{hasText:'Opening traps'})).toContainText('7');
 await body.locator('.universe-row',{hasText:'Fool’s Mate'}).click();
 const trap=page.locator('.universe-inspector');await expect(trap).toContainText('OPENING TRAP');await expect(trap).toContainText('Black to move');
 expect(new URL((await page.getByRole('link',{name:/Play from here/}).getAttribute('href'))!,'http://x').searchParams.get('side')).toBe('b');
 await page.getByRole('button',{name:'Reveal the trap'}).click();await expect(page.getByRole('dialog')).toContainText('OPENING TRAP');await page.getByRole('dialog').getByRole('button',{name:/^Close/}).click();
 await page.keyboard.press('Escape');await body.locator('.universe-row',{hasText:'The Immortal Game'}).click();
 await expect(page.locator('.universe-inspector')).toContainText('HISTORIC POSITION · 1851');
 expect(new URL((await page.getByRole('link',{name:/Play from here/}).getAttribute('href'))!,'http://x').searchParams.get('side')).toBe('w');
});

test('the panel board shows all eight ranks',async({page})=>{
 await open(page,'/explore#'+new URLSearchParams({position:'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -'}));
 const geometry=await page.locator('.universe-inspector .chessboard').evaluate(b=>{const r=b.getBoundingClientRect(),last=[...b.querySelectorAll('.square')].at(-1)!.getBoundingClientRect();return {bottom:r.bottom,lastBottom:last.bottom,width:r.width,height:r.height};});
 expect(Math.abs(geometry.width-geometry.height)).toBeLessThan(1.5);expect(geometry.lastBottom).toBeLessThanOrEqual(geometry.bottom+.5);
});

test('drag pans; right-drag and buttons rotate in 3D; Top view flattens',async({page})=>{
 await open(page);const box=(await canvas(page).boundingBox())!,x=box.x+box.width*.4,y=box.y+box.height*.5;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+90,y+40,{steps:5});await page.mouse.up();
 await expect.poll(async()=>(await camera(page)).pan).not.toBe('0,0');expect((await camera(page)).yaw).toBe('0.000');
 await page.mouse.move(x,y);await page.mouse.down({button:'right'});await page.mouse.move(x+100,y+120,{steps:6});await page.mouse.up({button:'right'});
 await expect.poll(async()=>Number((await camera(page)).yaw)).not.toBe(0);expect(Number((await camera(page)).pitch)).not.toBe(0);
 const yaw=Number((await camera(page)).yaw);await page.getByRole('button',{name:'Rotate right'}).click();await expect.poll(async()=>Number((await camera(page)).yaw)).toBeGreaterThan(yaw);
 await page.getByRole('button',{name:'Top view'}).click();await expect.poll(async()=>(await camera(page)).yaw).toBe('0.000');expect((await camera(page)).pitch).toBe('0.000');
 await page.getByRole('button',{name:'Show everything'}).click();await expect.poll(async()=>(await camera(page)).pan).toBe('0,0');
});

test('links select a position, a family or a move order, including old detailed-map links',async({page})=>{
 const sicilian='rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';
 await open(page,'/explore#'+new URLSearchParams({position:sicilian}));await expect(page.locator('.universe-inspector h2')).toHaveText('Sicilian Defense');
 await page.goto('/explore#view=map&family=French%20Defense');await expect(page.locator('.universe-inspector h2')).toHaveText('French Defense');
 await page.goto('/explore#'+new URLSearchParams({view:'map',moves:'1. d4 Nf6 2. c4 e6 3. Nc3 Bb4'}));await expect(page.locator('.universe-inspector h2')).toContainText('Nimzo-Indian Defense');
});

test('database failure is explicit and never replaced by mock graph data',async({page})=>{
 await page.route('**/api/explore/universe',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'The opening graph is unavailable.'})}));
 await page.goto('/explore');await expect(page.locator('.universe-error')).toContainText('The opening graph is unavailable');await expect(canvas(page)).toHaveCount(0);
});

test('mobile viewport and invalid FEN links are handled',async({page})=>{
 await page.setViewportSize({width:390,height:844});await open(page,'/explore');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.goto('/play?fen=invalid');await expect(page.locator('.practice-error')).toContainText('Position unavailable');
});

test('Database neighbor endpoint returns legal stored transitions',async({request})=>{test.skip(!['neo4j','relate'].includes(backend),'Real database mode only');const data=await (await request.get('/api/explore')).json();const root=data.graph.nodes.find((n:{depth:number})=>n.depth===0);const response=await request.get('/api/explore/neighbors?'+new URLSearchParams({fen:root.fen}));expect(response.ok()).toBeTruthy();expect((await response.json()).moves.map((m:{san:string})=>m.san).sort()).toEqual(expect.arrayContaining(['Nf3','c4','d4','e4']));expect((await request.get('/api/explore/neighbors?fen=invalid')).status()).toBe(400);});

test('catalog search API: names, families, moves, paging and validation',async({request})=>{
 const najdorf=await (await request.get('/api/explore?q=Najdorf')).json();expect(najdorf.graph.games.length).toBeGreaterThan(0);expect(najdorf.graph.games.length).toBeLessThanOrEqual(20);expect(najdorf.graph.games.every((g:{name:string})=>g.name.includes('Najdorf'))).toBeTruthy();
 const empty=await (await request.get('/api/explore?q=zzzznomatch')).json();expect(empty.graph.nodes).toEqual([]);expect((await request.get('/api/explore?page=-1')).status()).toBe(400);
 const family=await (await request.get('/api/explore?'+new URLSearchParams({family:'Sicilian Defense',page:'1'}))).json();expect(family.coverage.page).toBe(1);expect(family.graph.games.every((g:{name:string})=>g.name.startsWith('Sicilian Defense'))).toBeTruthy();
 const moves=await (await request.get('/api/explore?'+new URLSearchParams({q:'1. e4 c5 2. Nf3'}))).json();
 expect(moves.coverage.search).toBe('moves');expect(moves.coverage.matchedLines).toBeGreaterThan(20);
 expect(moves.graph.games.every((g:{positions:{san:string|null}[]})=>g.positions.slice(1,4).map(p=>p.san).join(' ')==='e4 c5 Nf3')).toBeTruthy();
});

test('Relate routes converge exactly and replay highlights the selected path',async({page,request})=>{
 test.skip(backend!=='relate','Requires persistent Relate routes');
 const key='rnbqkb1r/ppp1pppp/5n2/3p4/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq -';
 const response=await request.get('/api/explore/routes?'+new URLSearchParams({fen:key+' 0 1'}));
 expect(response.ok()).toBeTruthy();const result=await response.json();expect(result.backend).toBe('relate');expect(result.routes.length).toBeGreaterThan(1);
 expect(new Set(result.routes.map((r:{positions:{uci:string}[]})=>r.positions.map(p=>p.uci).join(' '))).size).toBe(result.routes.length);
 for(const route of result.routes)expect(route.positions.at(-1).key).toBe(key);
 expect((await request.get('/api/explore/routes?fen=invalid')).status()).toBe(400);
 await open(page,'/explore#'+new URLSearchParams({position:key}));
 await page.getByRole('button',{name:'Other ways to reach here'}).click();
 const comparison=page.getByRole('region',{name:'Route comparison'});
 await expect(comparison.getByRole('heading',{name:'Different paths, same position'})).toBeVisible();
 await expect(canvas(page)).toHaveAttribute('data-route-ply','0');
 await comparison.getByRole('button',{name:'Next move',exact:true}).click();await expect(canvas(page)).toHaveAttribute('data-route-ply','1');
 await comparison.getByRole('button',{name:'Go to target'}).click();await expect(comparison.getByRole('status')).toContainText('Exact target reached');
 const fenA=(await comparison.getByRole('img').getAttribute('aria-label'))!.split('FEN: ')[1].split(' ').slice(0,4).join(' ');expect(fenA).toBe(key);
 await comparison.getByRole('button',{name:'Replay route B'}).click();await expect(canvas(page)).toHaveAttribute('data-route-color','#f3b96c');
 await comparison.getByRole('button',{name:'Go to target'}).click();expect((await comparison.getByRole('img').getAttribute('aria-label'))).toContain(key);
 await page.getByRole('button',{name:'Close route comparison'}).click();await expect(comparison).toHaveCount(0);await expect(canvas(page)).not.toHaveAttribute('data-route-ply');
});

test('board continuation arrows link to branches and support flipped keyboard selection',async({page})=>{
 const key='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
 await open(page,'/explore#'+new URLSearchParams({position:key}));
 const board=page.getByRole('region',{name:'Board continuations'}),arrow=board.getByRole('button',{name:'Play c5 (c7c5)',exact:true});
 await expect(arrow).toBeVisible();
 const before=await lit(page);await arrow.focus();await expect(canvas(page)).toHaveAttribute('data-route-ply','1');await expect.poll(()=>lit(page)).toBeLessThan(before);
 const normal=await arrow.locator('.arrow-visible').getAttribute('d');
 await page.getByRole('button',{name:'♚ Black perspective',exact:true}).click();
 await expect(arrow.locator('.arrow-visible')).not.toHaveAttribute('d',normal!);
 await arrow.focus();await arrow.press('Enter');
 await expect(page.locator('.universe-inspector h2')).toHaveText('Sicilian Defense');
 await expect(page.locator('.continuation-board .chessboard')).toHaveAttribute('aria-label',/rnbqkbnr\/pp1ppppp\/8\/2p5\/4P3/);
 await page.getByRole('button',{name:'Hide arrows',exact:true}).click();await expect(page.locator('.continuation-arrows')).toHaveCount(0);
 const move=page.getByRole('button',{name:/^Continue Nf3 /});await expect(move).toBeVisible();await move.focus();await expect(canvas(page)).toHaveAttribute('data-route-ply','1');
 await page.getByRole('button',{name:'Clear selection'}).click();await expect(canvas(page)).not.toHaveAttribute('data-route-ply');
});
