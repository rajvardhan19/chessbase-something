import { open, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { client, TOUR_ID } from './lichess.mjs';
import { LiveStore, consume, retryDelay } from './live.mjs';
const {values} = parseArgs({options:{round:{type:'string'},seconds:{type:'string'}}});
if (values.round && !/^[a-zA-Z0-9]{8}$/.test(values.round)) throw new Error('Invalid round ID');
if (values.seconds && (!Number.isFinite(Number(values.seconds)) || Number(values.seconds)<=0)) throw new Error('seconds must be positive');
const root=resolve('data/championship'), lock=await open(resolve(root,'writer.lock'),'wx').catch(()=>{throw new Error('Another writer may be active. Inspect data/championship/writer.lock before restarting.');});
await lock.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));
const controller=new AbortController();
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>controller.abort());
const timer=values.seconds ? setTimeout(()=>controller.abort(),Number(values.seconds)*1000) : null;
const store=new LiveStore(root);let roundId=null, attempt=0;
const token=process.env.LICHESS_API_TOKEN ?? '';
const userAgent=process.env.LICHESS_USER_AGENT || 'ContinuumChess/0.1 (championship preview)';
try {
 await store.initialize();
 while(!controller.signal.aborted) {
  let status=0,retryAfter=null;
  try {
   const metadata=JSON.parse(await client({token,userAgent})(`/api/broadcast/${TOUR_ID}`));
   const available=metadata.rounds.filter(r=>!r.finished && r.startsAt<=Date.now()).sort((a,b)=>b.startsAt-a.startsAt);
   const round=metadata.rounds.find(r=>r.id===(values.round || available[0]?.id || metadata.defaultRoundId));
   if (!round || metadata.tour.id!==TOUR_ID) throw new Error('Round unavailable');
   roundId=round.id;
   await store.status('connecting',roundId);
   const session=AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]);
   const response=await fetch(`https://lichess.org/api/stream/broadcast/round/${roundId}.pgn?clocks=false&comments=false`,{redirect:'error',signal:session,headers:{'User-Agent':userAgent,...(token?{Authorization:`Bearer ${token}`}:{})}});
   status=response.status;retryAfter=response.headers.get('Retry-After');
   if(!response.ok) {await response.body?.cancel();throw new Error(`Stream returned HTTP ${status}`);}
   await store.status('connected',roundId);
   let pulse=Promise.resolve();
   const heartbeat=setInterval(()=>{pulse=pulse.then(()=>store.status('connected',roundId)).catch(()=>controller.abort());},10000);
   try {
    await consume(response,async pgn=>{const changed=await store.accept(pgn,round);console.log(JSON.stringify({roundId,changed,observedAt:new Date().toISOString()}));},session);
   } finally {clearInterval(heartbeat);await pulse;}
   attempt=0;
  } catch(error) {
   status=error.status ?? status;retryAfter=error.retryAfter ?? retryAfter;
   if(!controller.signal.aborted) console.error(error.message);
   if(status===401 || status===403) {await store.status('authentication_required',roundId,'Configure a server-side study:read token.');break;}
  }
  if(controller.signal.aborted) break;
  await store.status('reconnecting',roundId,'Last validated position retained while reconnecting.');
  await delay(retryDelay(attempt++,status,retryAfter),undefined,{signal:controller.signal}).catch(()=>{});
 }
} finally {
 if(timer) clearTimeout(timer);
 // Preserve an explicit authentication failure for the operator.
 if(controller.signal.aborted) await store.status('disconnected',roundId,'Consumer stopped; positions are retained.');
 await lock.close();await unlink(resolve(root,'writer.lock'));
}
