import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFixture } from './core.mjs';
import { fixtureProvenance, validateProvenance } from './provenance.mjs';
import { PostgresStore } from './stores/postgres.mjs';
import { storeConfig } from './stores/config.mjs';
import { importGames } from './importer.mjs';
import { fromFixture } from './projection.mjs';
import { loadProvenance } from './load-provenance.mjs';

const source = JSON.parse(readFileSync(new URL('../../data/fixtures/source.json', import.meta.url), 'utf8'));
const fixture = buildFixture(source);
const metadata = fixtureProvenance(fixture);

test('fixture provenance is explicit fiction and retains original locators', () => {
  assert.equal(metadata.sources.length, 1);
  assert.match(metadata.sources[0].license, /no public license assigned/);
  assert.deepEqual(metadata.evidence.map(({ sourceId, ...record }) => record), fixture.evidence);
  assert.ok(metadata.evidence.every(e => e.sourceId === 'authored-fixture'));
  assert.throws(() => fixtureProvenance({ evidence: [{ ...fixture.evidence[0], synthetic: false }] }), /synthetic/);
});

test('invalid dates, duplicate IDs, and incomplete metadata are rejected', () => {
  for (const publishedAt of ['2026-02-30', '2026-1-01', '0000-01-01', '2026-01-01T00:00:00Z']) {
    assert.throws(() => validateProvenance(metadata.sources, [{ ...metadata.evidence[0], publishedAt }]), /publication date/);
  }
  assert.throws(() => validateProvenance(metadata.sources, [metadata.evidence[0], metadata.evidence[0]]), /Duplicate/);
  assert.throws(() => validateProvenance(metadata.sources, [{ ...metadata.evidence[0], description: '' }]), /Required/);
  assert.throws(() => validateProvenance([{ ...metadata.sources[0], license: '' }], []), /Required/);
});

test('durable provenance on isolated PostgreSQL', { skip: process.env.STORE_TESTS !== '1' && 'set STORE_TESTS=1; resets only chess_provenance_test' }, async t => {
  const store = await PostgresStore.connect({ ...storeConfig().postgres, database: 'chess_provenance_test' });
  t.after(() => store.close());
  await store.reset();
  await store.upsertPlayers(source.players);
  const games = fromFixture(fixture);

  await t.test('game import refuses missing evidence without partial writes', async () => {
    const before = await store.counts();
    await assert.rejects(importGames(store, [], games), /Missing evidence/);
    assert.deepEqual(await store.counts(), before);
  });

  await store.upsertProvenance(metadata.sources, metadata.evidence);
  await importGames(store, [], games);
  const baseline = await store.counts();
  const records = async () => (await store.pool.query('select * from evidence order by id')).rows;
  const original = await records();

  await t.test('metadata reimport and non-destructive backfill preserve game data', async () => {
    await store.upsertProvenance(metadata.sources, metadata.evidence);
    assert.deepEqual(await records(), original);
    assert.deepEqual(await store.counts(), baseline);
    const result = await loadProvenance('chess_provenance_test');
    assert.deepEqual(result.gameCountsBefore, result.gameCountsAfter);
    assert.deepEqual(result.gameCountsAfter, baseline);
  });

  await t.test('description updates persist without rewriting aggregates', async () => {
    const changed = { ...metadata.evidence[0], description: 'Corrected fixture description' };
    await store.upsertProvenance([], [changed]);
    assert.equal((await store.pool.query('select description from evidence where id=$1', [changed.id])).rows[0].description, changed.description);
    assert.deepEqual(await store.counts(), baseline);
    await store.upsertProvenance([], [metadata.evidence[0]]);
  });

  await t.test('publication updates and invalid source batches roll back atomically', async () => {
    await assert.rejects(store.upsertProvenance([{ ...metadata.sources[0], title: 'Should roll back' }], [{ ...metadata.evidence[0], publishedAt: '2026-01-16' }]), /atomic game reimport/);
    assert.equal((await store.pool.query('select title from sources where id=$1', ['authored-fixture'])).rows[0].title, metadata.sources[0].title);
    await assert.rejects(store.upsertProvenance([], [{ ...metadata.evidence[0], sourceId: 'unknown' }]), /Missing evidence source/);
    assert.deepEqual(await records(), original);
    assert.deepEqual(await store.counts(), baseline);
  });

  await t.test('new games cannot disagree with evidence publication dates', async () => {
    await assert.rejects(importGames(store, [], [{ ...games[0], id: 'wrong-date', known: '2026-01-16' }]), /publication date mismatch/);
    assert.deepEqual(await store.counts(), baseline);
  });
});
