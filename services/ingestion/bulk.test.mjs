import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFixture } from './core.mjs';
import { fixtureProvenance } from './provenance.mjs';
import { fromFixture, canonicalGame, delta } from './projection.mjs';
import { importGames } from './importer.mjs';
import { PostgresStore } from './stores/postgres.mjs';
import { storeConfig } from './stores/config.mjs';

const source = JSON.parse(readFileSync(new URL('../../data/fixtures/source.json', import.meta.url), 'utf8'));
const fixture = buildFixture(source);
const games = fromFixture(fixture);

test('atomic bulk load and incremental rollups', { skip: process.env.STORE_TESTS !== '1' && 'set STORE_TESTS=1; resets only chess_bulk_test and chess_bulk_reference_test' }, async t => {
  const store = await PostgresStore.connect({ ...storeConfig().postgres, database: 'chess_bulk_test' });
  const reference = await PostgresStore.connect({ ...storeConfig().postgres, database: 'chess_bulk_reference_test' });
  t.after(() => Promise.all([store.close(), reference.close()]));
  const metadata = fixtureProvenance(fixture);
  for (const target of [store, reference]) {
    await target.reset();
    await target.upsertProvenance(metadata.sources, metadata.evidence);
    await target.upsertPlayers(source.players);
  }
  const snapshot = async target => {
    const result = {};
    for (const table of ['games', 'positions', 'occurrences', 'move_daily', 'move_monthly_known', 'rollup_policy']) {
      const exists = (await target.pool.query('select to_regclass($1) as relation', [table])).rows[0].relation;
      result[table] = exists ? (await target.pool.query(`select row_to_json(t)::text as row from ${table} t order by row_to_json(t)::text`)).rows : null;
    }
    return result;
  };
  const indexes = async () => (await store.pool.query("select indexname from pg_indexes where schemaname='public' order by indexname")).rows;
  const compareCounts = async () => {
    for (const key of new Set(games.flatMap(g => g.positions.map(p => p.key)))) {
      for (const cutoff of ['2025-11-01', '2025-11-12', '2026-01-01', '2026-01-15', '2026-02-03', '2027-01-01']) {
        assert.deepEqual(await store.nextMovesRollup(key, cutoff), await store.nextMoves(key, cutoff), `${key} ${cutoff}`);
      }
    }
  };
  await t.test('invalid batch size is rejected before import', async () => {
    for (const batchSize of [0, -1, 1.5, 10001]) await assert.rejects(store.bulkLoad(games, { batchSize }), /batchSize/);
  });
  await t.test('late invalid record rolls back earlier batches and index changes', async () => {
    const before = await snapshot(store), beforeIndexes = await indexes();
    await assert.rejects(store.bulkLoad([...games, { ...games[0], id: 'broken', evidenceId: 'missing' }], { batchSize: 2 }), /Missing evidence/);
    assert.deepEqual(await snapshot(store), before);
    assert.deepEqual(await indexes(), beforeIndexes);
  });
  await t.test('stream failure also rolls back the initial load', async () => {
    const before = await snapshot(store);
    async function* broken() { yield games[0]; throw new Error('input interrupted'); }
    await assert.rejects(store.bulkLoad(broken(), { batchSize: 1 }), /input interrupted/);
    assert.deepEqual(await snapshot(store), before);
  });
  await t.test('streamed bulk load equals incremental import and rebuild', async () => {
    async function* input() { for (const game of games) yield game; }
    const result = await store.bulkLoad(input(), { batchSize: 2, minDailyRows: 2 });
    assert.equal(result.inserted, games.length);
    await importGames(reference, [], games);
    await reference.refreshRollups(null, 2);
    assert.deepEqual(await snapshot(store), await snapshot(reference));
    assert.ok((await indexes()).some(i => i.indexname === 'occurrences_by_position'));
    assert.ok((await indexes()).some(i => i.indexname === 'move_daily_by_known'));
    await compareCounts();
  });
  await t.test('populated corpus is refused without changing any data', async () => {
    const before = await snapshot(store);
    await assert.rejects(store.bulkLoad(games), /empty game corpus/);
    assert.deepEqual(await snapshot(store), before);
  });
  await t.test('idempotence and corrections update rollups without a rebuild', async () => {
    const before = await snapshot(store);
    assert.equal((await importGames(store, [], games)).unchanged, games.length);
    assert.deepEqual(await snapshot(store), before);
    const corrected = { ...games[0], result: '1-0', positions: games[0].positions.slice(0, 10) };
    await importGames(store, [], [corrected]);
    await importGames(reference, [], [corrected]);
    await reference.refreshRollups(null, 2);
    assert.deepEqual(await snapshot(store), await snapshot(reference));
    const moved = { ...corrected, date: '2024-01-01', known: '2024-02-10', evidenceId: null };
    await importGames(store, [], [moved]);
    await importGames(reference, [], [moved]);
    await reference.refreshRollups(null, 2);
    assert.deepEqual(await snapshot(store), await snapshot(reference));
    await compareCounts();
  });
  await t.test('stale precomputed delta is refused without double counting', async () => {
    const fresh = { ...games[0], id: 'new-unsourced', evidenceId: null };
    const payload = { records: [canonicalGame(fresh)], replaced: [], expected: { [fresh.id]: null }, change: delta({ add: [fresh] }) };
    await store.apply(payload);
    const before = await snapshot(store);
    await assert.rejects(store.apply(payload), /Concurrent import/);
    assert.deepEqual(await snapshot(store), before);
    await compareCounts();
  });
  await t.test('CLI loads legal NDJSON into an explicitly named empty database', async () => {
    await store.reset();
    const dir = await mkdtemp(join(tmpdir(), 'chess-bulk-cli-'));
    try {
      const input = join(dir, 'games.ndjson'), metadataPath = join(dir, 'metadata.json');
      await writeFile(input, games.map(g => JSON.stringify(canonicalGame(g))).join('\n'));
      await writeFile(metadataPath, JSON.stringify({ ...metadata, players: source.players }));
      const { stdout } = await promisify(execFile)(process.execPath, ['services/ingestion/load-bulk.mjs', '--database', 'chess_bulk_test', '--input', input, '--metadata', metadataPath, '--batch', '2']);
      assert.equal(JSON.parse(stdout).inserted, games.length);
      assert.equal((await store.counts()).games, games.length);
      await compareCounts();
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  await t.test('moves enter and leave the sparse rollup when daily-row counts cross the threshold', async () => {
    await store.reset();
    const first = { ...games[0], id: 'threshold-a', evidenceId: null, date: '2024-01-01', known: '2024-01-02', positions: games[0].positions.slice(0, 2) };
    const second = { ...first, id: 'threshold-b', date: '2024-02-01', known: '2024-02-02' };
    await importGames(store, [], [first]);
    await store.refreshRollups(null, 2);
    const rows = async () => (await store.pool.query('select count(*)::int as n from move_monthly_known')).rows[0].n;
    assert.equal(await rows(), 0);
    await importGames(store, [], [second]);
    assert.equal(await rows(), 2);
    await compareCounts();
    await importGames(store, [], [{ ...second, date: first.date, known: first.known }]);
    assert.equal(await rows(), 0);
    await compareCounts();
  });
  await t.test('bounded multi-batch stream loads 1000 synthetic records', async () => {
    await store.reset();
    async function* input() {
      for (let i = 0; i < 1000; i++) yield { ...games[i % games.length], id: `bulk-scale-${i}`, evidenceId: null };
    }
    const result = await store.bulkLoad(input(), { batchSize: 128 });
    assert.equal(result.inserted, 1000);
    assert.equal((await store.counts()).games, 1000);
    t.diagnostic(`1000 repeated fictional game records loaded in ${result.ms}ms; smoke check, not a representative corpus benchmark`);
    await compareCounts();
  });

});
