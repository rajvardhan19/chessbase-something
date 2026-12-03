// Initial import into an explicitly named, empty game database. Never resets data.
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { replay } from './projection.mjs';
import { PostgresStore } from './stores/postgres.mjs';
import { storeConfig } from './stores/config.mjs';

export async function* readRecords(path) {
  const stream = createReadStream(path, { encoding: 'utf8' });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  let lineNumber = 0;
  try {
    for await (const line of lines) {
      lineNumber++;
      if (!line.trim()) continue;
      try {
        const record = JSON.parse(line);
        for (const field of ['id', 'date', 'known', 'result', 'source']) {
          if (typeof record[field] !== 'string' || !record[field]) throw new Error(`Missing ${field}`);
        }
        for (const field of ['date', 'known']) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(record[field]) || !Number.isFinite(Date.parse(record[field])) || new Date(record[field]).toISOString().slice(0, 10) !== record[field]) throw new Error(`Invalid ${field}`);
        }
        if (record.known < record.date) throw new Error('known must not precede date');
        if (!['*', '1-0', '0-1', '1/2-1/2'].includes(record.result)) throw new Error('Invalid result');
        if (typeof record.moves !== 'string') throw new Error('moves must be a space-separated UCI string');
        if (typeof record.synthetic !== 'boolean') throw new Error('synthetic must be explicit');
        if (!record.evidenceId) throw new Error('evidenceId is required for a served corpus');
        yield replay(record);
      } catch (error) { throw new Error(`Line ${lineNumber}: ${error.message}`, { cause: error }); }
    }
  } finally { lines.close(); stream.destroy(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { database: { type: 'string' }, input: { type: 'string' }, metadata: { type: 'string' }, batch: { type: 'string', default: '500' } } });
  if (!values.database || !values.input) throw new Error('Required: --database NAME --input records.ndjson; optional --metadata metadata.json --batch 500');
  const batchSize = Number(values.batch);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 10000) throw new Error('batch must be between 1 and 10000');
  const store = await PostgresStore.connect({ ...storeConfig().postgres, database: values.database });
  try {
    // Metadata is an explicit separate preparation step; it survives a failed game load.
    if (values.metadata) {
      const metadata = JSON.parse(await readFile(values.metadata, 'utf8'));
      await store.upsertProvenance(metadata.sources, metadata.evidence);
      if (metadata.players) await store.upsertPlayers(metadata.players);
    }
    console.log(JSON.stringify({ database: values.database, ...await store.bulkLoad(readRecords(values.input), { batchSize }), ...await store.counts() }, null, 2));
  } finally { await store.close(); }
}
