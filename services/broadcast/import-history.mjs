import {mkdir,writeFile,open,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {client,parseRound} from './lichess.mjs';
import {atomicJson} from './live.mjs';
const root=resolve('data/championship');await mkdir(root,{recursive:true});
const lock=await open(resolve(root,'writer.lock'),'wx');await lock.writeFile(JSON.stringify({pid:process.pid}));
try {
 const request=client({token:process.env.LICHESS_API_TOKEN ?? '',userAgent:process.env.LICHESS_USER_AGENT || undefined});
 const tourId='n3yHJI5Y';
 const metadataRaw=await request(`/api/broadcast/${tourId}`), metadata=JSON.parse(metadataRaw);
 if(metadata.tour.id!==tourId || metadata.tour.name!=='FIDE World Championship 2024') throw new Error('Unexpected historical tournament');
 const directory=resolve(root,'history-2024');await mkdir(directory,{recursive:true});
 await writeFile(resolve(directory,'tournament.json'),metadataRaw);
 const games=[],quarantined=[];
 for(const round of metadata.rounds.filter(r=>r.finished)) {
  if(!/^[a-zA-Z0-9]{8}$/.test(round.id)) throw new Error('Invalid historical round identifier');
  const pgn=await request(`/api/broadcast/round/${round.id}.pgn?clocks=false&comments=false`);
  await writeFile(resolve(directory,`${round.id}.pgn`),pgn);
  const record=parseRound(pgn,round,metadata.tour,new Date().toISOString(),{tourId,playerIds:['46616543','8603677']});
  if(record.issues.length || !record.finished || record.result==='*' || !record.reportedDate.startsWith('2024-')) {quarantined.push({id:round.id,issues:record.issues});continue;}
  games.push({...record,eligibleForHistory:true,review:{mode:'retrospective_only',checks:['legal_standard_moves','expected_FIDE_IDs','PGN_date_matches_broadcast_schedule','completed_result'],publishedAt:null,reviewedAt:new Date().toISOString()}});
 }
 const corpus={version:1,id:'world-championship-2024',title:'2024 World Championship — Gukesh vs Ding',mode:'retrospective_only',source:metadata.tour.url,license:'https://creativecommons.org/licenses/by-sa/4.0/',reviewedAt:new Date().toISOString(),games,quarantined};
 await writeFile(resolve(directory,'review.json'),JSON.stringify(corpus,null,2));
 await writeFile(resolve(directory,'ATTRIBUTION.txt'),'Lichess official broadcasts: https://lichess.org/broadcast/-/n3yHJI5Y\nCC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/\nMoves normalized; annotations omitted; source dates cross-checked against broadcast schedule. Original publication dates unknown; retrospective use only.\n');
 if(!games.length) throw new Error('No historical games passed review');
 await atomicJson(resolve(root,'history.json'),corpus);
 console.log(JSON.stringify({accepted:games.length,quarantined:quarantined.length,mode:corpus.mode}));
} finally {await lock.close();await unlink(resolve(root,'writer.lock'));}
