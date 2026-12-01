import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const steps = [
  ['npm', ['ci', '--no-audit', '--no-fund']],
  ['uv', ['venv', '.venv']],
  ['uv', ['pip', 'sync', '--python', '.venv/bin/python', 'services/api/requirements.lock.txt']],
  ['npm', ['run', 'fixtures']],
];
for (const [command, args] of steps) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('Ready. Run npm run dev.');
