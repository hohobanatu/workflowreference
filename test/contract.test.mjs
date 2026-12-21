import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { evaluateBatch } from '../dist/batch-model.js';
import { checkTexts } from '../dist/reference.js';
import { validateInputs } from '../dist/validation.js';
import { caseIds, comparableExpected, comparableOutput, matchesExpected, readCase, root } from './helpers.mjs';

test('105 frozen hand-labeled cases match exact verdicts, evidence order, and exit codes', () => {
  const ids = caseIds();
  assert.ok(ids.length >= 60);
  for (const id of ids) {
    const fixture = readCase(id);
    const actual = checkTexts(fixture.scenario, fixture.trace);
    assert.ok(matchesExpected(actual, fixture.expected), `${id}: ${JSON.stringify(actual)}`);
  }
});

test('the backward batch model independently agrees on every valid hand case', () => {
  for (const id of caseIds()) {
    const fixture = readCase(id);
    if (fixture.expected.verdict === 'invalid') continue;
    const input = validateInputs(fixture.scenario, fixture.trace);
    assert.deepEqual(
      comparableOutput(evaluateBatch(input)),
      comparableExpected(fixture.expected),
      id,
    );
  }
});

test('at least 500 generated cases match both evaluators', () => {
  const ids = caseIds('generated-cases');
  assert.ok(ids.length >= 500);
  for (const id of ids) {
    const fixture = readCase(id, 'generated-cases');
    const actual = checkTexts(fixture.scenario, fixture.trace);
    assert.ok(matchesExpected(actual, fixture.expected), id);
    const batch = evaluateBatch(validateInputs(fixture.scenario, fixture.trace));
    assert.deepEqual(comparableOutput(batch), comparableExpected(fixture.expected), id);
  }
});

test('the compiled CLI emits one JSON object and uses contract exit statuses', () => {
  const examples = [
    ['pass-basic', 0, 'pass'],
    ['fail-required-stage', 1, 'fail'],
    ['unknown-missing-static', 2, 'unknown'],
    ['invalid-malformed-json', 3, 'invalid'],
  ];
  for (const [id, exitCode, verdict] of examples) {
    const fixture = readCase(id);
    const result = spawnSync(process.execPath, [
      'dist/cli.js', 'check',
      '--scenario', `${root}/cases/${id}/scenario.json`,
      '--trace', `${root}/cases/${id}/trace.jsonl`,
    ], { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, exitCode, id);
    assert.equal(result.stderr, '', id);
    assert.equal(result.stdout.trim().split('\n').length, 1, id);
    assert.equal(JSON.parse(result.stdout).verdict, verdict, id);
  }
});
