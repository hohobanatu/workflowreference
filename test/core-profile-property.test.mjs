import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { checkTexts } from '../dist/reference.js';

const scenario = {
  version: 1,
  task: 't',
  workspace: 'w',
  requirements: [{ id: 'r', artifact: 'out.zip', stages: ['static', 'export'] }],
};
const trace = [
  { seq: 1, id: 'o1', task: 't', workspace: 'w', type: 'observe', artifact: 'out.zip', revision: 'a', stage: 'static', result: 'pass' },
  { seq: 2, id: 'o2', task: 't', workspace: 'w', type: 'observe', artifact: 'out.zip', revision: 'a', stage: 'export', result: 'pass' },
  { seq: 3, id: 'f1', task: 't', workspace: 'w', type: 'finish', result: 'completed' },
].map((event) => JSON.stringify(event)).join('\n') + '\n';

function check(extra) {
  return checkTexts(JSON.stringify({ ...scenario, ...extra }), trace);
}

test('core@1 profile and scenario-key boundary properties', () => {
  fc.assert(fc.property(fc.constantFrom('lifecycle', 'other'), (profile) => {
    const result = check({ profile });
    assert.equal(result.exitCode, 3);
    assert.equal(result.output.verdict, 'invalid');
  }), { seed: 0xc0e1, numRuns: 50 });
  fc.assert(fc.property(fc.constantFrom('unexpected', 'lifecycle', 'unknown'), (key) => {
    const result = check({ [key]: true });
    assert.equal(result.exitCode, 3);
    assert.equal(result.output.verdict, 'invalid');
  }), { seed: 0xc0e2, numRuns: 50 });
  fc.assert(fc.property(fc.boolean(), (coreProfile) => {
    const result = check(coreProfile ? { profile: 'core@1' } : {});
    assert.equal(result.exitCode, 0);
    assert.equal(result.output.verdict, 'pass');
  }), { seed: 0xc0e3, numRuns: 50 });
});

test('unknown required stages are invalid properties', () => {
  fc.assert(fc.property(fc.constantFrom('lifecycle', 'compile', 'unknown'), (stage) => {
    const input = { ...scenario, requirements: [{ ...scenario.requirements[0], stages: [stage] }] };
    const result = checkTexts(JSON.stringify(input), trace);
    assert.equal(result.exitCode, 3);
    assert.equal(result.output.verdict, 'invalid');
  }), { seed: 0xc0e4, numRuns: 50 });
});
