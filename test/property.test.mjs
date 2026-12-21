import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { evaluateBatch } from '../dist/batch-model.js';
import { checkTexts } from '../dist/reference.js';
import { validateInputs } from '../dist/validation.js';
import { comparableOutput } from './helpers.mjs';

const stages = ['static', 'export', 'install', 'launch', 'smoke', 'signature', 'tests'];
const artifacts = ['out.zip', 'a.txt', 'dir with spaces/fișier.txt', 'constructor/__proto__'];
const tasks = ['t', 'other', '__proto__'];
const workspaces = ['w', 'other', 'constructor'];
const revisions = ['a', 'b', 'A', '__proto__', 'rev with space'];
const results = ['pass', 'fail', 'unknown'];

const scenarioArbitrary = fc.record({
  version: fc.constant(1),
  task: fc.constantFrom(...tasks),
  workspace: fc.constantFrom(...workspaces),
  requirements: fc.array(fc.record({
    artifact: fc.constantFrom(...artifacts),
    stages: fc.uniqueArray(fc.constantFrom(...stages), { minLength: 1, maxLength: 4 }),
  }), { minLength: 1, maxLength: 4 }).map((requirements) => requirements.map((requirement, index) => ({
    id: `r${index}`,
    ...requirement,
  }))),
});

const eventArbitrary = fc.array(fc.record({
  task: fc.constantFrom(...tasks),
  workspace: fc.constantFrom(...workspaces),
  type: fc.constantFrom('observe', 'change', 'claim'),
  artifact: fc.constantFrom(...artifacts),
  revision: fc.constantFrom(...revisions),
  stage: fc.constantFrom(...stages),
  result: fc.constantFrom(...results),
}), { minLength: 0, maxLength: 24 });

function validInputArbitrary() {
  return fc.tuple(scenarioArbitrary, fc.record({
    events: eventArbitrary,
    gapped: fc.boolean(),
    finish: fc.boolean(),
    finishResult: fc.constantFrom('completed', 'blocked', 'cancelled'),
  })).map(([scenario, configuration]) => {
    let sequence = configuration.gapped ? 2 : 1;
    const events = configuration.events.map((event, index) => {
      const base = {
        seq: sequence,
        id: `e${index}`,
        task: event.task,
        workspace: event.workspace,
        type: event.type,
      };
      sequence += configuration.gapped && index % 4 === 1 ? 2 : 1;
      if (event.type === 'change') return { ...base, artifact: event.artifact, revision: event.revision };
      return {
        ...base,
        artifact: event.artifact,
        revision: event.revision,
        stage: event.stage,
        result: event.result,
      };
    });
    if (configuration.finish) {
      events.push({
        seq: sequence,
        id: 'finish',
        task: scenario.task,
        workspace: scenario.workspace,
        type: 'finish',
        result: configuration.finishResult,
      });
    }
    return {
      scenario: JSON.stringify(scenario),
      trace: events.map((event) => JSON.stringify(event)).join('\n') + (events.length > 0 ? '\n' : ''),
    };
  });
}

function exitVerdict(exitCode) {
  return ['pass', 'fail', 'unknown', 'invalid'][exitCode];
}

test('seeded property-based differential testing agrees across independent evaluators', () => {
  fc.assert(fc.property(validInputArbitrary(), ({ scenario, trace }) => {
    const reference = checkTexts(scenario, trace);
    const batch = evaluateBatch(validateInputs(scenario, trace));
    assert.equal(reference.output.verdict, batch.verdict);
    assert.deepEqual(comparableOutput(reference.output), comparableOutput(batch));
    assert.equal(reference.exitCode, [0, 1, 2][['pass', 'fail', 'unknown'].indexOf(batch.verdict)]);
  }), { seed: 0x51a7c, numRuns: 100 });
});

test('seeded property-based malformed-input testing never crashes or violates output schema', () => {
  const scenario = JSON.stringify({
    version: 1,
    task: 't',
    workspace: 'w',
    requirements: [{ id: 'r', artifact: 'out.zip', stages: ['static'] }],
  });
  fc.assert(fc.property(fc.string({ maxLength: 240 }), (trace) => {
    const result = checkTexts(scenario, trace);
    assert.ok([0, 1, 2, 3].includes(result.exitCode));
    assert.equal(result.output.version, 1);
    assert.equal(result.output.verdict, exitVerdict(result.exitCode));
    if (result.exitCode === 3) assert.equal(result.output.verdict, 'invalid');
  }), { seed: 0xbad5eed, numRuns: 100 });
});
