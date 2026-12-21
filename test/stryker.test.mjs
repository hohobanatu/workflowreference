import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateBatch } from '../dist/batch-model.js';
import { checkTexts } from '../dist/reference.js';
import { validateInputs } from '../dist/validation.js';
import { caseIds, comparableExpected, comparableOutput, matchesExpected, readCase } from './helpers.mjs';

test('Stryker hand corpus verifies exact reference results', () => {
  for (const id of caseIds()) {
    const fixture = readCase(id);
    assert.ok(matchesExpected(checkTexts(fixture.scenario, fixture.trace), fixture.expected), id);
  }
});

test('Stryker hand corpus verifies independent batch agreement', () => {
  for (const id of caseIds()) {
    const fixture = readCase(id);
    if (fixture.expected.verdict === 'invalid') continue;
    const batch = evaluateBatch(validateInputs(fixture.scenario, fixture.trace));
    assert.deepEqual(comparableOutput(batch), comparableExpected(fixture.expected), id);
  }
});
