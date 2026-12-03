// Storage correctness against live local databases. Opt-in: it WIPES the PostgreSQL
// `chess_test` database and all local Neo4j data. STORE_TESTS=1 npm run test:stores
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFixture, validatePositions } from './core.mjs';
import { syntheticGames } from './corpus.mjs';
import { importGames } from './importer.mjs';
import { delta, fromFixture } from './projection.mjs';
import { storeConfig } from './stores/config.mjs';
import { Neo4jStore } from './stores/neo4j.mjs';
import { PostgresStore } from './stores/postgres.mjs';
import { fixtureProvenance } from './provenance.mjs';

const enabled = process.env.STORE_TESTS === '1';
const source = JSON.parse(readFileSync(new URL('../../data/fixtures/source.json', import.meta.url), 'utf8'));
const games = fromFixture(buildFixture(source));
const byId = id => games.find(g => g.id === id);

/** Reference next-move counts straight from game records, independent of either store. */
function reference(all, key, cutoff, perspective) {
  const totals = new Map();
  for (const game of all) {
    if (!(game.date < cutoff) || (perspective === 'as_known_then' && !(game.known < cutoff))) continue;
    const seen = new Set();
    game.positions.forEach((p, i) => {
      if (!i || game.positions[i - 1].key !== key || seen.has(p.uci)) return;
      seen.add(p.uci);
      const row = totals.get(p.uci) ?? { uci: p.uci, san: p.san, n: 0, w: 0, d: 0, b: 0 };
      row.n++; row.w += +(game.result === '1-0'); row.d += +(game.result === '1/2-1/2'); row.b += +(game.result === '0-1');
      totals.set(p.uci, row);
    });
  }
  return [...totals.values()].sort((a, b) => b.n - a.n || a.uci.localeCompare(b.uci));
}

test('storage spike against live databases', { skip: !enabled && 'set STORE_TESTS=1 to run (wipes chess_test and local Neo4j data)' }, async t => {
  const config = storeConfig();
  const pg = await PostgresStore.connect({ ...config.postgres, database: 'chess_test' });
  const graph = await Neo4jStore.connect(config.neo4j);
  const stores = [pg, graph];
  const load = list => importGames(pg, [graph], list);
  t.after(async () => { await pg.close(); await graph.close(); });
  await pg.reset(); await graph.reset();
  const provenance = fixtureProvenance(buildFixture(source));
  await pg.upsertProvenance(provenance.sources, provenance.evidence);

  const first = await load(games);
  assert.deepEqual(first, { inserted: games.length, corrected: 0, unchanged: 0 });
  const plies = games.reduce((n, g) => n + g.positions.length - 1, 0);
  const baseline = await pg.counts();

  await t.test('both stores hold the same projection, every occurrence kept', async () => {
    assert.equal(baseline.occurrences, games.reduce((n, g) => n + g.positions.length, 0));
    assert.equal(baseline.moveCount, plies);
    assert.deepEqual(await graph.counts(), baseline);
  });

  await t.test('different move orders merge into one position', async () => {
    const key = byId('demo-current').positions[8].key;
    assert.equal(key, byId('demo-mercer').positions[8].key);
    for (const store of stores) {
      const reached = (await store.recentGames(key, '2026-02-03', 'retrospective')).map(r => `${r.gameId}@${r.ply}`).sort();
      assert.deepEqual(reached, ['demo-current@8', 'demo-future@8', 'demo-mercer@8', 'demo-rowan@8', 'demo-vale@8']);
    }
  });

  await t.test('next-move counts match the reference at exact cutoffs and both perspectives', async () => {
    const keys = [...new Set(games.flatMap(g => g.positions.map(p => p.key)))];
    for (const cutoff of ['2025-08-21', '2025-08-22', '2025-11-11', '2025-11-12', '2026-01-15', '2026-02-02', '2026-02-03', '2026-12-31']) {
      for (const perspective of ['as_known_then', 'retrospective']) {
        for (const key of keys) {
          const expected = reference(games, key, cutoff, perspective);
          for (const store of stores) assert.deepEqual(await store.nextMoves(key, cutoff, perspective), expected, `${store.constructor.name} ${key.slice(0, 8)} ${cutoff} ${perspective}`);
        }
      }
    }
  });

  await t.test('monthly rollup plus within-month correction equals daily aggregates', async () => {
    await pg.refreshRollups();
    const keys = [...new Set(games.flatMap(g => g.positions.map(p => p.key)))];
    for (const cutoff of ['2025-08-01', '2025-08-22', '2025-08-23', '2025-11-01', '2025-11-11', '2025-11-12', '2025-12-01', '2025-12-05', '2026-01-01', '2026-01-15', '2026-03-01']) {
      for (const key of keys) assert.deepEqual(await pg.nextMovesRollup(key, cutoff), await pg.nextMoves(key, cutoff, 'as_known_then'), `${key.slice(0, 8)} ${cutoff}`);
    }
  });

  await t.test('publication after the cutoff hides a game only in as-known-then', async () => {
    const key = byId('demo-mercer').positions[8].key;
    for (const store of stores) {
      assert.ok(!(await store.recentGames(key, '2025-11-11')).some(r => r.gameId === 'demo-mercer'), 'published 2025-11-11');
      assert.ok((await store.recentGames(key, '2025-11-11', 'retrospective')).some(r => r.gameId === 'demo-mercer'));
    }
  });

  await t.test('re-import is a no-op', async () => {
    assert.deepEqual(await load(games), { inserted: 0, corrected: 0, unchanged: games.length });
    assert.deepEqual(await pg.counts(), baseline);
    assert.deepEqual(await graph.counts(), baseline);
  });

  await t.test('a correction replaces derived counts exactly once', async () => {
    const original = byId('demo-current');
    const corrected = { ...original, positions: validatePositions({ moves: 'e4 e5' }).map(p => ({ ...p, fen: p.fen.split(' ').slice(0, 4).join(' ') })) };
    const start = original.positions[0].key;
    assert.deepEqual(await load([corrected]), { inserted: 0, corrected: 1, unchanged: 0 });
    assert.deepEqual(await load([corrected]), { inserted: 0, corrected: 0, unchanged: 1 });
    const fixed = await pg.counts();
    assert.equal(fixed.occurrences, baseline.occurrences - original.positions.length + corrected.positions.length);
    assert.equal(fixed.moveCount, baseline.moveCount - (original.positions.length - 1) + 2);
    assert.deepEqual(await graph.counts(), fixed);
    const after = games.map(g => g.id === original.id ? corrected : g);
    for (const store of stores) assert.deepEqual(await store.nextMoves(start, '2026-12-31', 'retrospective'), reference(after, start, '2026-12-31', 'retrospective'));
    assert.deepEqual(await load([original]), { inserted: 0, corrected: 1, unchanged: 0 });
    assert.deepEqual(await pg.counts(), baseline);
    assert.deepEqual(await graph.counts(), baseline);
  });

  await t.test('repeated positions stay separate occurrences but count a game once', async () => {
    const shuffle = { id: 'repeat-test', date: '2025-01-01', known: '2025-01-02', result: '1/2-1/2', whiteId: 'alex', blackId: 'noor', source: 'authored-fixture', synthetic: true,
      positions: validatePositions({ moves: 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8' }).map(p => ({ ...p, fen: p.fen.split(' ').slice(0, 4).join(' ') })) };
    await load([shuffle]);
    const start = shuffle.positions[0].key;
    for (const store of stores) {
      assert.deepEqual((await store.recentGames(start, '2025-01-02', 'retrospective')).filter(r => r.gameId === 'repeat-test').map(r => r.ply), [0, 4, 8]);
      assert.equal((await store.nextMoves(start, '2025-01-02', 'retrospective')).find(m => m.uci === 'g1f3').n, 1);
    }
  });

  await t.test('a hash collision fails the batch and changes nothing', async () => {
    const before = await pg.counts();
    const key = byId('demo-current').positions[8].key;
    const forged = delta({ add: [] });
    forged.positions.set(key, '8/8/8/8/8/8/8/8 w - -');
    for (const store of stores) {
      await assert.rejects(store.apply({ records: [], replaced: [], change: forged }), /hash collision/);
      assert.equal(await store.fen(key), byId('demo-current').positions[8].fen);
    }
    assert.deepEqual(await pg.counts(), before);
    assert.deepEqual(await graph.counts(), before);
  });

  await t.test('synthetic batch: stores agree on early, middle, and absent positions', async () => {
    const sample = [...syntheticGames({ count: 150, seed: 99 })];
    assert.equal((await load(sample)).inserted, 150);
    const keys = [...new Set(sample.flatMap(g => [g.positions[2], g.positions[20], g.positions.at(-1)].filter(Boolean).map(p => p.key)))].slice(0, 60);
    keys.push('0'.repeat(64));
    await pg.refreshRollups();
    for (const key of keys) for (const cutoff of ['2021-03-01', '2021-03-17', '2023-06-01']) assert.deepEqual(await pg.nextMovesRollup(key, cutoff), await pg.nextMoves(key, cutoff));
    for (const key of keys) {
      for (const perspective of ['as_known_then', 'retrospective']) {
        const [a, b] = [await pg.nextMoves(key, '2023-06-01', perspective), await graph.nextMoves(key, '2023-06-01', perspective)];
        assert.deepEqual(b, a);
        assert.deepEqual(a, reference([...games, ...sample], key, '2023-06-01', perspective));
        assert.deepEqual(await graph.recentGames(key, '2023-06-01', perspective), await pg.recentGames(key, '2023-06-01', perspective));
      }
    }
  });
});
