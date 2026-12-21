import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateBatch } from '../dist/batch-model.js';
import { checkTexts } from '../dist/reference.js';
import { validateInputs } from '../dist/validation.js';
import { caseIds, comparableExpected, comparableOutput, matchesExpected, readCase } from './helpers.mjs';

function valuesFor(fixture, selector) {
  const input = validateInputs(fixture.scenario, fixture.trace);
  const values = new Set();
  for (const value of selector(input)) values.add(value);
  return [...values];
}

function makeMap(values, prefix, artifact = false) {
  const result = new Map();
  let index = 0;
  for (const value of values) {
    let replacement;
    do {
      replacement = artifact
        ? `renamed artifacts/${index} fișier ${index}.zip`
        : `renamed-${prefix}-${index}`;
      index += 1;
    } while ([...result.values()].includes(replacement));
    result.set(value, replacement);
  }
  return result;
}

function mapsFor(fixture) {
  const input = validateInputs(fixture.scenario, fixture.trace);
  return {
    task: makeMap(valuesFor(fixture, ({ scenario, events }) => [scenario.task, ...events.map((event) => event.task)]), 'task'),
    workspace: makeMap(valuesFor(fixture, ({ scenario, events }) => [scenario.workspace, ...events.map((event) => event.workspace)]), 'workspace'),
    requirement: makeMap(input.scenario.requirements.map((requirement) => requirement.id), 'requirement'),
    event: makeMap(input.events.map((event) => event.id), 'event'),
    artifact: makeMap(valuesFor(fixture, ({ scenario, events }) => [
      ...scenario.requirements.map((requirement) => requirement.artifact),
      ...events.filter((event) => 'artifact' in event).map((event) => event.artifact),
    ]), 'artifact', true),
    revision: makeMap(valuesFor(fixture, ({ events }) => events.filter((event) => 'revision' in event).map((event) => event.revision)), 'revision'),
  };
}

function renamed(fixture, maps) {
  const input = validateInputs(fixture.scenario, fixture.trace);
  const scenario = {
    ...input.scenario,
    task: maps.task.get(input.scenario.task),
    workspace: maps.workspace.get(input.scenario.workspace),
    requirements: input.scenario.requirements.map((requirement) => ({
      ...requirement,
      id: maps.requirement.get(requirement.id),
      artifact: maps.artifact.get(requirement.artifact),
      stages: [...requirement.stages],
    })),
  };
  const events = input.events.map((event) => ({
    ...event,
    id: maps.event.get(event.id),
    task: maps.task.get(event.task),
    workspace: maps.workspace.get(event.workspace),
    ...('artifact' in event ? { artifact: maps.artifact.get(event.artifact) } : {}),
    ...('revision' in event ? { revision: maps.revision.get(event.revision) } : {}),
  }));
  const expected = fixture.expected.verdict === 'invalid' ? fixture.expected : {
    ...fixture.expected,
    requirements: fixture.expected.requirements.map((requirement) => ({
      ...requirement,
      id: maps.requirement.get(requirement.id),
      evidence: requirement.evidence.map((id) => maps.event.get(id)),
    })),
  };
  return {
    scenario: JSON.stringify(scenario),
    trace: events.map((event) => JSON.stringify(event)).join('\n') + (events.length > 0 ? '\n' : ''),
    expected,
  };
}

function inverse(map) {
  return new Map([...map.entries()].map(([key, value]) => [value, key]));
}

test('bijective identifier replacement preserves exact outputs and inverse renaming', () => {
  let count = 0;
  for (const id of caseIds()) {
    const fixture = readCase(id);
    if (fixture.expected.verdict === 'invalid') continue;
    count += 1;
    const maps = mapsFor(fixture);
    for (const map of Object.values(maps)) assert.equal(map.size, new Set(map.values()).size);
    const changed = renamed(fixture, maps);
    const actual = checkTexts(changed.scenario, changed.trace);
    assert.ok(matchesExpected(actual, changed.expected), `rename ${id}`);
    const inverseMaps = Object.fromEntries(Object.entries(maps).map(([key, map]) => [key, inverse(map)]));
    const restored = renamed(changed, inverseMaps);
    assert.deepEqual(comparableOutput(checkTexts(restored.scenario, restored.trace).output), comparableExpected(fixture.expected), `inverse ${id}`);
  }
  assert.ok(count >= 50);
});

function unrelatedObservation(fixture) {
  const input = validateInputs(fixture.scenario, fixture.trace);
  const last = input.events.at(-1);
  const task = input.scenario.task === 'unrelated-task' ? 'unrelated-task-2' : 'unrelated-task';
  const event = {
    seq: last === undefined ? 2 : last.seq + 1,
    id: `unrelated-${input.events.length}`,
    task,
    workspace: input.scenario.workspace,
    type: 'observe',
    artifact: input.scenario.requirements[0].artifact,
    revision: 'unrelated-revision',
    stage: input.scenario.requirements[0].stages[0],
    result: 'fail',
  };
  const events = [...input.events, event];
  return {
    scenario: JSON.stringify(input.scenario),
    trace: events.map((entry) => JSON.stringify(entry)).join('\n') + '\n',
  };
}

test('unrelated observations in other contexts do not change any result', () => {
  let count = 0;
  for (const id of caseIds()) {
    const fixture = readCase(id);
    if (fixture.expected.verdict === 'invalid') continue;
    const input = validateInputs(fixture.scenario, fixture.trace);
    if (input.events.at(-1)?.seq === Number.MAX_SAFE_INTEGER) continue;
    const changed = unrelatedObservation(fixture);
    const actual = checkTexts(changed.scenario, changed.trace);
    assert.ok(matchesExpected(actual, fixture.expected), `unrelated ${id}`);
    count += 1;
  }
  assert.ok(count >= 50);
});

function independentReorder(fixture) {
  const input = validateInputs(fixture.scenario, fixture.trace);
  const selected = (event) => event.task === input.scenario.task && event.workspace === input.scenario.workspace;
  const other = input.events.filter((event) => !selected(event)).reverse();
  const chosen = input.events.filter(selected);
  const segments = [];
  let current = [];
  for (const event of chosen) {
    if (event.type === 'finish') {
      segments.push({ events: current, finish: event });
      current = [];
    } else current.push(event);
  }
  segments.push({ events: current, finish: undefined });
  const reordered = segments.flatMap((segment) => {
    const sorted = segment.events.map((event, index) => ({ event, index })).sort((left, right) => {
      const leftArtifact = left.event.artifact;
      const rightArtifact = right.event.artifact;
      if (leftArtifact < rightArtifact) return -1;
      if (leftArtifact > rightArtifact) return 1;
      return left.index - right.index;
    }).map(({ event }) => event);
    return segment.finish === undefined ? sorted : [...sorted, segment.finish];
  });
  const events = [...other, ...reordered].map((event, index) => ({ ...event, seq: index + 1 }));
  return {
    scenario: JSON.stringify(input.scenario),
    trace: events.map((event) => JSON.stringify(event)).join('\n') + (events.length > 0 ? '\n' : ''),
  };
}

test('independent reordering with resequencing preserves exact evidence and verdicts', () => {
  let count = 0;
  for (const id of caseIds()) {
    const fixture = readCase(id);
    if (fixture.expected.verdict === 'invalid') continue;
    const input = validateInputs(fixture.scenario, fixture.trace);
    if (input.gap || input.events.length === 0) continue;
    const changed = independentReorder(fixture);
    const actual = checkTexts(changed.scenario, changed.trace);
    assert.ok(matchesExpected(actual, fixture.expected), `reorder ${id}: ${JSON.stringify(actual)}`);
    assert.deepEqual(comparableOutput(evaluateBatch(validateInputs(changed.scenario, changed.trace))), comparableExpected(fixture.expected), `batch reorder ${id}`);
    count += 1;
  }
  assert.ok(count >= 30);
});
