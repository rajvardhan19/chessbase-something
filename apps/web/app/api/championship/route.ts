import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { championshipView, type ChampionshipSnapshot } from '../../lib/championship';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  const headers = {'Cache-Control': 'no-store'};
  const candidates = process.env.CHAMPIONSHIP_SNAPSHOT_FILE ? [process.env.CHAMPIONSHIP_SNAPSHOT_FILE] : [resolve('data/championship/latest.json'), resolve('../../data/championship/latest.json')];
  let snapshot: ChampionshipSnapshot | undefined;
  let loadedPath = candidates[0];
  for (const path of candidates) {
    try { snapshot = JSON.parse(await readFile(path, 'utf8')); loadedPath=path; break; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return Response.json({detail: 'Championship snapshot is unavailable.'}, {status: 503, headers}); }
  }
  if (!snapshot || snapshot.version !== 1) return Response.json({detail: 'No championship snapshot has been captured yet.'}, {status: 503, headers});
  const query = new URL(request.url).searchParams;
  const optional = async (name: string) => {
    try {return JSON.parse(await readFile(resolve(dirname(loadedPath), name),'utf8'));}
    catch(error) {if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;throw error;}
  };
  try {
    const [corpus,feed] = await Promise.all([optional('history.json'),optional('feed.json')]);
    return Response.json(championshipView(snapshot, query.get('round'), query.get('ply'),corpus,feed), {headers});
  }
  catch { return Response.json({detail: 'Unknown round or unavailable replay position.'}, {status: 422, headers}); }
}
