import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildFixture, buildProjection } from './core.mjs';

const root = new URL('../../', import.meta.url);
const source = JSON.parse(await readFile(new URL('data/fixtures/source.json', root), 'utf8'));
const fixture = buildFixture(source);
const graph = buildProjection(fixture.games);
await mkdir(new URL('data/fixtures/', root), { recursive: true });
await writeFile(new URL('data/fixtures/demo.json', root), JSON.stringify(fixture, null, 2) + '\n');
await writeFile(new URL('data/fixtures/graph.json', root), JSON.stringify(graph, null, 2) + '\n');
console.log(JSON.stringify({ fixture: fileURLToPath(new URL('data/fixtures/demo.json', root)), games: fixture.games.length, positions: graph.positions.length, occurrences: graph.occurrences.length, moveEdges: graph.moves.length }, null, 2));
