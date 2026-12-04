import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const python = path.resolve(root, '..', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const commands = [
  [existsSync(python) ? python : 'python', ['scripts/generate_contracts.py', '--check']],
  [process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']],
  [process.execPath, ['node_modules/eslint/bin/eslint.js', '.']],
  [process.execPath, ['node_modules/vitest/vitest.mjs', '--run']],
  [process.execPath, ['--test', 'scripts/core.test.mjs']],
  [process.execPath, ['node_modules/vite/bin/vite.js', 'build']],
];
for (const [command, args] of commands) {
  process.stdout.write(`\nChecking: ${args.join(' ')}\n`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: false });
  if (result.error || result.status !== 0) { if (result.error) process.stderr.write(result.error.message + '\n'); process.exit(result.status ?? 1); }
}
process.stdout.write('\nWeb code checks passed. Browser acceptance and a current dependency audit are separate checks.\n');
