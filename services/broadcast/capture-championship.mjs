import { mkdir, writeFile, rename, open, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { capture, client } from './lichess.mjs';
const root = resolve('data/championship');
await mkdir(root,{recursive:true});
const lock=await open(resolve(root,'writer.lock'),'wx');
await lock.writeFile(JSON.stringify({pid:process.pid}));
try {
const result = await capture({ request: client({ token: process.env.LICHESS_API_TOKEN ?? '', userAgent: process.env.LICHESS_USER_AGENT || undefined }) });
const directory = resolve(root, result.snapshot.capturedAt.replaceAll(':', '-'));
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, 'tournament.json'), result.tournamentRaw);
for (const raw of result.raw) await writeFile(resolve(directory, `${raw.id}.pgn`), raw.pgn);
await writeFile(resolve(directory, 'snapshot.json'), JSON.stringify(result.snapshot, null, 2));
await writeFile(resolve(directory, 'ATTRIBUTION.txt'), 'Game records: Lichess broadcasts, https://database.lichess.org/#broadcasts\nCC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/\nRaw PGN retained; normalized display data documents changes per game. Photos not imported.\n');
const temporary = resolve(root, `latest-${process.pid}.tmp`);
await writeFile(temporary, JSON.stringify(result.snapshot, null, 2));
await rename(temporary, resolve(root, 'latest.json'));
console.log(JSON.stringify({ capturedAt: result.snapshot.capturedAt, games: result.snapshot.rounds.length, flagged: result.snapshot.rounds.filter(r => r.issues.length).map(r => ({ round: r.name, issues: r.issues })), path: resolve(root, 'latest.json') }, null, 2));

} finally {await lock.close();await unlink(resolve(root,'writer.lock'));}
