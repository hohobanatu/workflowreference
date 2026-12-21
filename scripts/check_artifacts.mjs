import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const checks = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function hash(path) {
  return createHash('sha256').update(readFileSync(join(root, path))).digest('hex');
}

function zipEntries(archive) {
  const result = spawnSync('unzip', ['-Z1', join(root, archive)], { encoding: 'utf8' });
  check(result.status === 0, `${archive}: unable to list archive`);
  return result.status === 0 ? result.stdout.split('\n').filter(Boolean) : [];
}

const required = [
  'source.zip',
  'dist.zip',
  'evidence.zip',
  'results.json',
  'verification.log',
  'SHA256SUMS',
  'sbom.cyclonedx.json',
  'coverage-summary.json',
  'stryker-results.json',
];
for (const path of required) check(existsSync(join(root, path)), `missing ${path}`);

if (existsSync(join(root, 'SHA256SUMS'))) {
  const lines = readFileSync(join(root, 'SHA256SUMS'), 'utf8').split('\n').filter(Boolean);
  check(lines.length >= 5, 'SHA256SUMS has too few entries');
  for (const line of lines) {
    const match = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(line);
    check(match !== null, `malformed SHA256SUMS line: ${line}`);
    if (match === null) continue;
    const [, expected, path] = match;
    const safe = !path.startsWith('/') && !path.split('/').includes('..');
    check(safe, `unsafe checksum path: ${path}`);
    if (!safe) continue;
    if (existsSync(join(root, path))) check(hash(path) === expected, `checksum mismatch: ${path}`);
    else errors.push(`checksum target missing: ${path}`);
  }
  checks.push('SHA256SUMS');
}

for (const archive of ['source.zip', 'dist.zip', 'evidence.zip']) {
  if (!existsSync(join(root, archive))) continue;
  const entries = zipEntries(archive);
  for (const entry of entries) {
    check(!entry.startsWith('/') && !entry.split('/').includes('..'), `${archive}: unsafe entry ${entry}`);
    const candidateOutput = entry.startsWith('candidate-output/') || entry.startsWith('generated-candidate-output/');
    check(
      !entry.includes('node_modules/')
        && !entry.startsWith('.git/')
        && (archive === 'evidence.zip' || !candidateOutput),
      `${archive}: forbidden entry ${entry}`,
    );
  }
  checks.push(`${archive} contents`);
}

if (existsSync(join(root, 'source.zip'))) {
  const entries = new Set(zipEntries('source.zip'));
  for (const entry of [
    'package-lock.json',
    'src/reference.ts',
    'cases/pass-basic/expected.json',
    'generated-cases/manifest.json',
    'sbom.cyclonedx.json',
    '.github/workflows/ci.yml',
    '.github/dependabot.yml',
    'stryker.conf.json',
    'test/property.test.mjs',
    'scripts/normalize_sbom.mjs',
    'scripts/normalize_stryker.mjs',
  ]) {
    check(entries.has(entry), `source.zip missing ${entry}`);
  }
}
if (existsSync(join(root, 'dist.zip'))) {
  const entries = new Set(zipEntries('dist.zip'));
  for (const entry of ['dist/cli.js', 'package.json']) check(entries.has(entry), `dist.zip missing ${entry}`);
}
if (existsSync(join(root, 'evidence.zip'))) {
  const entries = new Set(zipEntries('evidence.zip'));
  for (const entry of ['results.json', 'verification.log', 'stryker-results.json', 'sbom.cyclonedx.json', 'coverage-summary.json']) {
    check(entries.has(entry), `evidence.zip missing ${entry}`);
  }
}

if (existsSync(join(root, 'sbom.cyclonedx.json'))) {
  try {
    const sbom = JSON.parse(readFileSync(join(root, 'sbom.cyclonedx.json'), 'utf8'));
    check(sbom.bomFormat === 'CycloneDX', 'SBOM bomFormat is not CycloneDX');
    check(Array.isArray(sbom.components), 'SBOM components are missing');
  } catch {
    errors.push('SBOM is not valid JSON');
  }
  checks.push('SBOM');
}
if (existsSync(join(root, 'coverage-summary.json'))) {
  try {
    const coverage = JSON.parse(readFileSync(join(root, 'coverage-summary.json'), 'utf8'));
    check(coverage.passed === true, 'coverage thresholds did not pass');
  } catch {
    errors.push('coverage summary is not valid JSON');
  }
  checks.push('coverage thresholds');
}
if (existsSync(join(root, 'coverage-core@1.json'))) {
  try {
    const coverage = JSON.parse(readFileSync(join(root, 'coverage-core@1.json'), 'utf8'));
    check(coverage.passed === true, 'core@1 coverage thresholds did not pass');
  } catch {
    errors.push('core@1 coverage summary is not valid JSON');
  }
  checks.push('core@1 coverage thresholds');
}
if (existsSync(join(root, 'stryker-results.json'))) {
  try {
    const stryker = JSON.parse(readFileSync(join(root, 'stryker-results.json'), 'utf8'));
    check(typeof stryker === 'object' && stryker !== null, 'Stryker report is not an object');
  } catch {
    errors.push('Stryker report is not valid JSON');
  }
  checks.push('Stryker report');
}

const report = { version: 1, passed: errors.length === 0, checks, errors };
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (errors.length > 0) process.exitCode = 1;
