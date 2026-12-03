import { canonicalGame, delta, replay } from './projection.mjs';

/**
 * Idempotent import. `canonical` (PostgreSQL) decides what changed by content hash:
 * an identical re-import is a no-op, and a corrected record subtracts its previous
 * contribution (rebuilt from the stored moves) before adding the new one. Every store,
 * canonical first, then projections, receives the same delta in its own transaction.
 * If a projection fails after the canonical commit, it is stale and must be rebuilt.
 */
export async function importGames(canonical, projections, games, { onApply } = {}) {
  const latest = [...new Map(games.map(game => [game.id, game])).values()];
  const records = latest.map(canonicalGame);
  const existing = await canonical.existing(records.map(record => record.id));
  const add = [], addRecords = [], remove = [], replaced = [];
  let unchanged = 0;
  latest.forEach((game, index) => {
    const previous = existing.get(game.id);
    if (previous?.hash === records[index].hash) { unchanged++; return; }
    add.push(game); addRecords.push(records[index]);
    if (previous) { remove.push(replay(previous)); replaced.push(game.id); }
  });
  if (add.length) {
    const expected = Object.fromEntries(addRecords.map(record => [record.id, existing.get(record.id)?.hash ?? null]));
    const payload = { records: addRecords, replaced, expected, change: delta({ add, remove }) };
    for (const store of [canonical, ...projections]) {
      const started = performance.now();
      await store.apply(payload);
      onApply?.(store, performance.now() - started);
    }
  }
  return { inserted: add.length - replaced.length, corrected: replaced.length, unchanged };
}
