import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkTexts } from '../dist/reference.js';
import { matchesExpected, readCase, root } from './helpers.mjs';

const protocolIds = [
  'pass-profile-pair-control',
  'pass-core-profile-control',
  'invalid-lifecycle-profile',
  'invalid-unknown-scenario-key',
  'invalid-unknown-requirement-key',
  'pass-single-finish-after-stages',
  'invalid-duplicate-same-result-finish-after-pass',
  'fail-post-finish-observation-valid',
  'fail-post-finish-observation-fail-result',
  'pass-other-task-single-finish-control',
  'invalid-duplicate-same-result-finish-other-task',
  'pass-known-required-stage-core',
  'invalid-unknown-required-stage-core',
];

test('core@1 protocol fixtures match their frozen expected results', () => {
  for (const id of protocolIds) {
    const fixture = readCase(id);
    assert.ok(matchesExpected(checkTexts(fixture.scenario, fixture.trace), fixture.expected), id);
  }
});

test('core@1 negative protocols have paired positive controls', () => {
  const pairs = [
    ['pass-profile-pair-control', 'invalid-lifecycle-profile'],
    ['pass-profile-pair-control', 'invalid-unknown-requirement-key'],
    ['pass-core-profile-control', 'invalid-lifecycle-profile'],
    ['pass-single-finish-after-stages', 'invalid-duplicate-same-result-finish-after-pass'],
    ['pass-other-task-single-finish-control', 'invalid-duplicate-same-result-finish-other-task'],
    ['pass-known-required-stage-core', 'invalid-unknown-required-stage-core'],
  ];
  for (const [positive, negative] of pairs) {
    assert.equal(readCase(positive).expected.exitCode, 0, positive);
    assert.equal(readCase(negative).expected.exitCode, 3, negative);
  }
  assert.equal(readCase('fail-post-finish-observation-valid').expected.exitCode, 1);
});

test('the prior results artifact remains intact', () => {
  const prior = JSON.parse(readFileSync(join(root, 'results.json'), 'utf8'));
  assert.equal(prior.handLabeled.cases, 105);
  assert.equal(prior.generated.cases, 600);
});
