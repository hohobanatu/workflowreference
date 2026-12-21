import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const casesRoot = join(root, 'cases');

function requirement(stages = ['static', 'export']) {
  return { id: 'r', artifact: 'out.zip', stages };
}

function scenario(profile, requirements = [requirement()]) {
  return {
    version: 1,
    task: 't',
    workspace: 'w',
    requirements,
    ...(profile === undefined ? {} : { profile }),
  };
}

function observe(id, stage, result = 'pass', options = {}) {
  return {
    seq: options.seq ?? null,
    id,
    task: options.task ?? 't',
    workspace: options.workspace ?? 'w',
    type: 'observe',
    artifact: 'out.zip',
    revision: 'a',
    stage,
    result,
  };
}

function finish(id, result = 'completed', options = {}) {
  return {
    seq: options.seq ?? null,
    id,
    task: options.task ?? 't',
    workspace: options.workspace ?? 'w',
    type: 'finish',
    result,
  };
}

function trace(...events) {
  let next = 1;
  return events.map((event) => {
    const copy = { ...event };
    if (copy.seq === null || copy.seq === undefined) copy.seq = next;
    next = copy.seq + 1;
    return copy;
  });
}

function basicEvents() {
  return [observe('o1', 'static'), observe('o2', 'export'), finish('f1')];
}

function result(id, verdict, evidence) {
  return { id, verdict, evidence };
}

function outcome(verdict, requirements) {
  return { exitCode: { pass: 0, fail: 1, unknown: 2 }[verdict], version: 1, verdict, requirements };
}

function invalid() {
  return { exitCode: 3, version: 1, verdict: 'invalid', error: '*' };
}

const definitions = [];
function add(id, scen, events, expected) {
  definitions.push({ id, scen, events, expected });
}

add('pass-profile-pair-control', scenario(), trace(...basicEvents()), outcome('pass', [result('r', 'pass', ['o1', 'o2'])]));
add('pass-core-profile-control', scenario('core@1'), trace(...basicEvents()), outcome('pass', [result('r', 'pass', ['o1', 'o2'])]));
add('invalid-lifecycle-profile', scenario('lifecycle'), trace(...basicEvents()), invalid());
add('invalid-unknown-scenario-key', { ...scenario(), unexpected: true }, trace(...basicEvents()), invalid());
add('invalid-unknown-requirement-key', scenario(undefined, [{ ...requirement(), unexpected: true }]), trace(...basicEvents()), invalid());

add('pass-single-finish-after-stages', scenario(), trace(...basicEvents()), outcome('pass', [result('r', 'pass', ['o1', 'o2'])]));
add('invalid-duplicate-same-result-finish-after-pass', scenario(), trace(
  ...basicEvents(),
  finish('f2'),
), invalid());
add('fail-post-finish-observation-valid', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
  observe('o3', 'static'),
), outcome('fail', [result('r', 'pass', ['o2', 'o3'])]));
add('fail-post-finish-observation-fail-result', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
  observe('o3', 'static', 'fail'),
), outcome('fail', [result('r', 'fail', ['o2', 'o3'])]));

const selectedEvents = () => [
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('selected-finish'),
];
add('pass-other-task-single-finish-control', scenario(), trace(
  ...selectedEvents(),
  finish('other-finish', 'completed', { task: 'other' }),
), outcome('pass', [result('r', 'pass', ['o1', 'o2'])]));
add('invalid-duplicate-same-result-finish-other-task', scenario(), trace(
  ...selectedEvents(),
  finish('other-finish-1', 'completed', { task: 'other' }),
  finish('other-finish-2', 'completed', { task: 'other' }),
), invalid());

add('pass-known-required-stage-core', scenario('core@1', [requirement(['static'])]), trace(
  observe('o1', 'static'),
  finish('f1'),
), outcome('pass', [result('r', 'pass', ['o1'])]));
add('invalid-unknown-required-stage-core', scenario('core@1', [requirement(['lifecycle'])]), [], invalid());

for (const definition of definitions) {
  const directory = join(casesRoot, definition.id);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'scenario.json'), `${JSON.stringify(definition.scen, null, 2)}\n`);
  writeFileSync(join(directory, 'trace.jsonl'), definition.events.map((event) => JSON.stringify(event)).join('\n') + (definition.events.length > 0 ? '\n' : ''));
  writeFileSync(join(directory, 'expected.json'), `${JSON.stringify(definition.expected, null, 2)}\n`);
}
writeFileSync(join(casesRoot, 'core-profile-index.json'), `${JSON.stringify({
  version: 'core@1',
  cases: definitions.map(({ id, expected }) => ({ caseId: id, exitCode: expected.exitCode, verdict: expected.verdict })),
}, null, 2)}\n`);
console.log(`froze ${definitions.length} core@1 protocol cases`);
