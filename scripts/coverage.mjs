import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const coreProfile = existsSync(join(root, 'cases/core-profile-index.json'));
const coverageFile = coreProfile ? 'coverage-core@1.json' : 'coverage-summary.json';
const logFile = coreProfile ? 'coverage-core@1.log' : 'coverage.log';
const testFiles = readdirSync(join(root, 'test'))
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()
  .map((name) => join('test', name));
const result = spawnSync(process.execPath, ['--experimental-test-coverage', '--test', ...testFiles], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 10 * 1024 * 1024,
});
const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
writeFileSync(join(root, logFile), output);
if (result.status !== 0) {
  process.stderr.write(output);
  process.exitCode = result.status ?? 1;
} else {
  const lines = output.split('\n');
  const readMetrics = (line) => {
    if (line === undefined) return undefined;
    const cells = line.split('|').map((cell) => cell.trim());
    const values = cells.slice(1, 4).map(Number);
    if (values.some((value) => !Number.isFinite(value))) return undefined;
    return { lines: values[0], branches: values[1], functions: values[2] };
  };
  const all = readMetrics(lines.find((line) => line.startsWith('# all files')));
  const cli = readMetrics(lines.find((line) => line.includes('cli.js')));
  if (all === undefined || cli === undefined) {
    process.stderr.write('unable to parse Node coverage output\n');
    process.exitCode = 1;
  } else {
    const thresholds = { lines: 95, branches: 90, functions: 95, cliLines: 80, cliBranches: 60 };
    const passed = all.lines >= thresholds.lines
      && all.branches >= thresholds.branches
      && all.functions >= thresholds.functions
      && cli.lines >= thresholds.cliLines
      && cli.branches >= thresholds.cliBranches;
    const summary = { version: 1, thresholds, coverage: { all, cli }, passed };
    writeFileSync(join(root, coverageFile), `${JSON.stringify(summary, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify(summary)}\n`);
    if (!passed) process.exitCode = 1;
  }
}
