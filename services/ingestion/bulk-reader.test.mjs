import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRecords } from './load-bulk.mjs';

const record = { id: 'reader-demo', date: '2026-01-01', known: '2026-01-02', result: '*', source: 'authored-fixture', evidenceId: 'reader-evidence', synthetic: true, moves: 'e2e4 e7e5 g1f3' };
const collect = async input => { const output = []; for await (const value of input) output.push(value); return output; };

test('NDJSON reader reconstructs legal positions and reports invalid source lines', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'chess-bulk-reader-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'records.ndjson');
  await writeFile(path, '\n' + JSON.stringify(record) + '\n');
  const games = await collect(readRecords(path));
  assert.equal(games[0].positions.length, 4);
  assert.equal(games[0].positions[3].san, 'Nf3');
  for (const invalid of [
    { ...record, moves: 'e2e5' }, { ...record, evidenceId: null }, { ...record, synthetic: undefined },
    { ...record, known: '2025-01-01' }, { ...record, date: '2026-02-30' }, { ...record, result: 'win' },
  ]) {
    await writeFile(path, JSON.stringify(record) + '\n' + JSON.stringify(invalid));
    await assert.rejects(collect(readRecords(path)), /Line 2:/);
  }
  await writeFile(path, 'not json');
  await assert.rejects(collect(readRecords(path)), /Line 1:/);
  await assert.rejects(collect(readRecords(join(dir, 'absent'))), /ENOENT/);
});
