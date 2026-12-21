import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compareDirectories } from '../dist/compare.js';
import { root } from './helpers.mjs';

function output(exitCode, verdict, evidence = ['e1']) {
  return {
    exitCode,
    version: 1,
    verdict,
    ...(verdict === 'invalid' ? { error: 'candidate error' } : {
      requirements: [{ id: 'r', verdict, evidence }],
    }),
  };
}

test('compare CLI reports differences without executing candidate files', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'workflow-referee-compare-'));
  const cases = join(temporary, 'cases');
  const candidates = join(temporary, 'candidates');
  mkdirSync(cases);
  mkdirSync(candidates);
  const expected = {
    good: output(0, 'pass'),
    'bad-accepted': output(1, 'fail'),
    'unknown-missed': output(2, 'unknown'),
    'good-rejected': output(0, 'pass'),
    'evidence-order': { ...output(0, 'pass'), requirements: [{ id: 'r', verdict: 'pass', evidence: ['e1', 'e2'] }] },
    'invalid-error-varies': { exitCode: 3, version: 1, verdict: 'invalid', error: '*' },
    missing: output(2, 'unknown'),
    malformed: output(0, 'pass'),
  };
  for (const [id, value] of Object.entries(expected)) {
    const directory = join(cases, id);
    mkdirSync(directory);
    writeFileSync(join(directory, 'expected.json'), JSON.stringify(value));
  }
  const actual = {
    good: output(0, 'pass'),
    'bad-accepted': output(0, 'pass'),
    'unknown-missed': output(1, 'fail'),
    'good-rejected': output(1, 'fail'),
    'evidence-order': output(0, 'pass', ['e2', 'e1']),
    'invalid-error-varies': { ...output(3, 'invalid'), error: 'different text' },
  };
  for (const [id, value] of Object.entries(actual)) writeFileSync(join(candidates, `${id}.json`), JSON.stringify(value));
  writeFileSync(join(candidates, 'malformed.json'), '{not json');
  const report = compareDirectories(cases, candidates);
  const byId = new Map(report.cases.map((entry) => [entry.caseId, entry]));
  assert.equal(byId.get('good').status, 'match');
  assert.equal(byId.get('invalid-error-varies').status, 'match');
  assert.equal(byId.get('bad-accepted').falsePositive, true);
  assert.equal(byId.get('good-rejected').falseNegative, true);
  assert.equal(byId.get('unknown-missed').missedUnknown, true);
  assert.equal(byId.get('evidence-order').evidenceMatch, false);
  assert.equal(byId.get('missing').status, 'missing');
  assert.equal(byId.get('malformed').status, 'invalid-candidate');
  const reportPath = join(temporary, 'report.json');
  const cli = spawnSync(process.execPath, [
    'dist/compare.js', '--cases', cases, '--candidate', candidates, '--report', reportPath,
  ], { cwd: root, encoding: 'utf8' });
  assert.equal(cli.status, 1);
  assert.deepEqual(JSON.parse(readFileSync(reportPath, 'utf8')).summary, report.summary);
});
