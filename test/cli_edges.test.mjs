import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../dist/cli.js';
import { root } from './helpers.mjs';

function invokeMain(args) {
  let stdout = '';
  const original = process.stdout.write;
  process.stdout.write = (chunk) => {
    stdout += chunk;
    return true;
  };
  try {
    const exitCode = main(args);
    return { exitCode, output: JSON.parse(stdout) };
  } finally {
    process.stdout.write = original;
  }
}

test('CLI argument and read failures return invalid JSON without throwing', () => {
  for (const args of [
    [],
    ['unknown'],
    ['check', '--scenario'],
    ['check', '--scenario', 'missing-scenario', '--trace', 'missing-trace'],
  ]) {
    const result = invokeMain(args);
    assert.equal(result.exitCode, 3);
    assert.equal(result.output.version, 1);
    assert.equal(result.output.verdict, 'invalid');
    assert.equal(typeof result.output.error, 'string');
  }
});

test('CLI rejects malformed UTF-8 and accepts paths with spaces and Romanian Unicode', () => {
  const directory = mkdtempSync(join(tmpdir(), 'workflow referee ă '));
  try {
    const scenario = join(directory, 'scenariu cu spații.json');
    const trace = join(directory, 'urmărire finală.jsonl');
    writeFileSync(scenario, readFileSync(join(root, 'cases/pass-spaces-unicode/scenario.json')));
    writeFileSync(trace, readFileSync(join(root, 'cases/pass-spaces-unicode/trace.jsonl')));
    const passed = invokeMain(['check', '--scenario', scenario, '--trace', trace]);
    assert.equal(passed.exitCode, 0);
    assert.equal(passed.output.verdict, 'pass');
    writeFileSync(trace, Buffer.from([0xff]));
    const invalid = invokeMain(['check', '--scenario', scenario, '--trace', trace]);
    assert.equal(invalid.exitCode, 3);
    assert.equal(invalid.output.verdict, 'invalid');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('compiled CLI and comparator usage errors retain their public exit contracts', () => {
  const cli = spawnSync(process.execPath, ['dist/cli.js'], { cwd: root, encoding: 'utf8' });
  assert.equal(cli.status, 3);
  assert.equal(JSON.parse(cli.stdout).verdict, 'invalid');
  const compare = spawnSync(process.execPath, ['dist/compare.js', '--unknown'], { cwd: root, encoding: 'utf8' });
  assert.equal(compare.status, 2);
  assert.match(compare.stderr, /usage:/);
  const missing = spawnSync(process.execPath, [
    'dist/compare.js', '--cases', 'does-not-exist', '--candidate', 'also-missing', '--report', 'unused.json',
  ], { cwd: root, encoding: 'utf8' });
  assert.equal(missing.status, 2);
});
