// Load the authored fixture into PostgreSQL for HISTORY_BACKEND=postgres. Replaces the
// target database's game data. Usage: node services/ingestion/load-fixture.mjs [--database name]
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { buildFixture } from './core.mjs';
import { importGames } from './importer.mjs';
import { fromFixture } from './projection.mjs';
import { storeConfig } from './stores/config.mjs';
import { PostgresStore } from './stores/postgres.mjs';
import { fixtureProvenance } from './provenance.mjs';

export async function loadFixture(database) {
  const source = JSON.parse(await readFile(new URL('../../data/fixtures/source.json', import.meta.url), 'utf8'));
  const fixture = buildFixture(source);
  const provenance = fixtureProvenance(fixture);
  const config = storeConfig().postgres;
  const store = await PostgresStore.connect({ ...config, database: database ?? config.database });
  try {
    await store.reset();
    await store.upsertProvenance(provenance.sources, provenance.evidence);
    await store.upsertPlayers(source.players);
    const result = await importGames(store, [], fromFixture(fixture));
    return { database: database ?? config.database, ...result, ...(await store.counts()) };
  } finally {
    await store.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { database: { type: 'string' } } });
  console.log(JSON.stringify(await loadFixture(values.database), null, 2));
}
