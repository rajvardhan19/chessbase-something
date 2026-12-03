// Add or update fixture provenance without resetting or reimporting any game data.
// Usage: node services/ingestion/load-provenance.mjs [--database name]
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { fixtureProvenance } from './provenance.mjs';
import { storeConfig } from './stores/config.mjs';
import { PostgresStore } from './stores/postgres.mjs';

export async function loadProvenance(database) {
  const fixture = JSON.parse(await readFile(new URL('../../data/fixtures/demo.json', import.meta.url), 'utf8'));
  const provenance = fixtureProvenance(fixture);
  const config = storeConfig().postgres;
  const target = database ?? config.database;
  const store = await PostgresStore.connect({ ...config, database: target });
  try {
    const before = await store.counts();
    const result = await store.upsertProvenance(provenance.sources, provenance.evidence);
    return { database: target, ...result, gameCountsBefore: before, gameCountsAfter: await store.counts() };
  } finally { await store.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { database: { type: 'string' } } });
  console.log(JSON.stringify(await loadProvenance(values.database), null, 2));
}
