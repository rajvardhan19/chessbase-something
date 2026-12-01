import { readFile, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { buildFixture, buildProjection, queryMoves } from './core.mjs';
const source = JSON.parse(await readFile(new URL('../../data/fixtures/source.json', import.meta.url), 'utf8'));
const started = performance.now();
const fixture = buildFixture(source), projection = buildProjection(fixture.games);
const importMs = performance.now() - started;
const current = fixture.games.find(g => g.id === fixture.currentGameId);
const timings = [];
for (let i = 0; i < 100; i++) {
  const start = performance.now();
  queryMoves(fixture.games, current.positions[(i % 10)].key, fixture.event.startDate, current.id);
  timings.push(performance.now() - start);
}
timings.sort((a, b) => a - b);
const result = {
  scope: 'Synthetic in-process JavaScript fixture spike. NOT a Neo4j, API, cache, or production-scale benchmark.',
  measuredAt: new Date().toISOString(), platform: `${os.platform()} ${os.arch()}`, cpu: os.cpus()[0]?.model, node: process.version,
  games: fixture.games.length, positions: projection.positions.length, moveEdges: projection.moves.length,
  occurrences: projection.occurrences.length, projectionJsonBytes: Buffer.byteLength(JSON.stringify(projection)),
  importMs, querySamples: timings.length, queryP50Ms: timings[49], queryP95Ms: timings[94],
  limitation: 'Query rebuilds a tiny projection. No warm/cold Neo4j measurement possible without a running database. M0 scale/performance gate remains open.'
};
await mkdir(new URL('../../docs/milestones/', import.meta.url), {recursive: true});
await writeFile(new URL('../../docs/milestones/fixture-benchmark.json', import.meta.url), JSON.stringify(result, null, 2)+'\n');
console.log(JSON.stringify(result, null, 2));
