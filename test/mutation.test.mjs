import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateInputs } from '../dist/validation.js';
import { caseIds, matchesExpected, readCase } from './helpers.mjs';
import { faults, runFaulty } from './mutants.mjs';

const outputRoot = mkdtempSync(join(tmpdir(), 'workflow-referee-mutation-'));

function invalidResult(message) {
  return { output: { version: 1, verdict: 'invalid', error: message }, exitCode: 3 };
}

export function runMutationAnalysis() {
  const fixtures = caseIds().map((id) => ({ id, ...readCase(id) }));
  const results = faults.map((fault) => {
    const caught = [];
    for (const fixture of fixtures) {
      let actual;
      try {
        actual = runFaulty(validateInputs(fixture.scenario, fixture.trace), fault.name);
      } catch (error) {
        actual = invalidResult(error instanceof Error ? error.message : 'invalid input');
      }
      if (!matchesExpected(actual, fixture.expected)) {
        caught.push({
          caseId: fixture.id,
          traceLines: fixture.trace.split('\n').filter((line) => line.trim().length > 0).length,
          actual,
          fixture,
        });
      }
    }
    caught.sort((left, right) => left.traceLines - right.traceLines || left.caseId.localeCompare(right.caseId));
    return { ...fault, caughtBy: caught.map((entry) => entry.caseId), caught, survivor: caught.length === 0 };
  });
  const counterexamplesRoot = join(outputRoot, 'counterexamples');
  mkdirSync(counterexamplesRoot, { recursive: true });
  for (const result of results) {
    const directory = join(counterexamplesRoot, result.name);
    rmSync(directory, { recursive: true, force: true });
    if (result.caught.length === 0) continue;
    const counterexample = result.caught[0];
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'scenario.json'), counterexample.fixture.scenario);
    writeFileSync(join(directory, 'trace.jsonl'), counterexample.fixture.trace);
    writeFileSync(join(directory, 'expected.json'), `${JSON.stringify(counterexample.fixture.expected, null, 2)}\n`);
    writeFileSync(join(directory, 'actual.json'), `${JSON.stringify(counterexample.actual, null, 2)}\n`);
    writeFileSync(join(directory, 'case-id.txt'), `${counterexample.caseId}\n`);
  }
  const report = {
    version: 1,
    mutantCount: results.length,
    faults: results.map(({ caught, ...result }) => ({
      ...result,
      caught: !result.survivor,
      counterexample: result.survivor ? undefined : `counterexamples/${result.name}`,
    })),
    survivors: results.filter((result) => result.survivor).map((result) => result.name),
  };
  writeFileSync(join(outputRoot, 'mutation-results.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

test('18 deliberately faulty reducers are caught and have reproducible counterexamples', () => {
  const report = runMutationAnalysis();
  assert.equal(report.mutantCount, 18);
  assert.deepEqual(report.survivors, []);
  for (const fault of report.faults) {
    assert.ok(fault.caughtBy.length > 0, fault.name);
    assert.ok(readFileSync(join(outputRoot, fault.counterexample, 'actual.json'), 'utf8').length > 0);
  }
});
