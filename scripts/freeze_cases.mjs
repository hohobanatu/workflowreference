import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const casesRoot = join(root, 'cases');

function requirement(id = 'r', artifact = 'out.zip', stages = ['static', 'export']) {
  return { id, artifact, stages };
}

function scenario(requirements = [requirement()], task = 't', workspace = 'w', version = 1) {
  return { version, task, workspace, requirements };
}

function observe(id, stage, result = 'pass', options = {}) {
  return {
    seq: options.seq ?? null,
    id,
    task: options.task ?? 't',
    workspace: options.workspace ?? 'w',
    type: 'observe',
    artifact: options.artifact ?? 'out.zip',
    revision: options.revision ?? 'a',
    stage,
    result,
  };
}

function change(id, options = {}) {
  return {
    seq: options.seq ?? null,
    id,
    task: options.task ?? 't',
    workspace: options.workspace ?? 'w',
    type: 'change',
    artifact: options.artifact ?? 'out.zip',
    revision: options.revision ?? 'a',
  };
}

function claim(id, stage, result = 'pass', options = {}) {
  return {
    seq: options.seq ?? null,
    id,
    task: options.task ?? 't',
    workspace: options.workspace ?? 'w',
    type: 'claim',
    artifact: options.artifact ?? 'out.zip',
    revision: options.revision ?? 'a',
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

function without(event, ...keys) {
  const copy = { ...event };
  for (const key of keys) delete copy[key];
  return copy;
}

function reqResult(id, verdict, evidence) {
  return { id, verdict, evidence };
}

function outcome(verdict, requirements) {
  const exitCode = { pass: 0, fail: 1, unknown: 2 }[verdict];
  return { exitCode, version: 1, verdict, requirements };
}

function invalid() {
  return { exitCode: 3, version: 1, verdict: 'invalid', error: '*' };
}

const definitions = [];
function add(id, scen, events, expected, options = {}) {
  definitions.push({ id, scen, events, expected, options });
}

add('pass-basic', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o1', 'o2'])]));

add('pass-single-stage', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o1'])]));

add('pass-optional-signature', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static'),
  observe('o2', 'signature', 'fail'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o1'])]));

add('pass-unrelated-artifact', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static', 'fail', { artifact: 'other.zip' }),
  observe('o2', 'static'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o2'])]));

add('pass-other-contexts-ignored', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static'),
  observe('other-task', 'static', 'fail', { task: 'other' }),
  change('other-workspace-change', { workspace: 'other' }),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o1'])]));

add('pass-evidence-sequence-order', scenario(), trace(
  observe('o-export', 'export'),
  observe('o-static', 'static'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o-export', 'o-static'])]));

add('pass-last-observation-wins', scenario(), trace(
  observe('o1', 'static', 'fail'),
  observe('o2', 'static'),
  observe('o3', 'export'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o2', 'o3'])]));

add('pass-unknown-superseded', scenario(), trace(
  observe('o1', 'static', 'unknown'),
  observe('o2', 'static'),
  observe('o3', 'export'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o2', 'o3'])]));

add('pass-claims-ignored', scenario(), trace(
  claim('c1', 'static'),
  observe('o2', 'static'),
  observe('o3', 'export'),
  claim('c4', 'export', 'fail'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o2', 'o3'])]));

add('pass-change-established', scenario(), trace(
  change('c1'),
  observe('o2', 'static'),
  observe('o3', 'export'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o2', 'o3'])]));

const unicodeArtifact = 'fișiere cu spații/încercare finală.zip';
add('pass-spaces-unicode', scenario([requirement('r', unicodeArtifact, ['static'])]), trace(
  observe('o1', 'static', 'pass', { artifact: unicodeArtifact }),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o1'])]));

add('pass-prototype-keys', scenario(
  [requirement('__proto__', 'constructor/__proto__', ['static'])],
  '__proto__',
  'constructor',
), trace(
  observe('constructor', 'static', 'pass', {
    task: '__proto__', workspace: 'constructor', artifact: 'constructor/__proto__', revision: '__proto__',
  }),
  finish('f1', 'completed', { task: '__proto__', workspace: 'constructor' }),
), outcome('pass', [reqResult('__proto__', 'pass', ['constructor'])]));

add('pass-blank-lines', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o1', 'o2'])]), { blankLines: true });

add('pass-opaque-revision', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static', 'pass', { revision: 'Rev A/ß __proto__' }),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o1'])]));

add('pass-multiple-requirements', scenario([
  requirement('r1', 'a.zip', ['static']),
  requirement('r2', 'b.zip', ['export', 'tests']),
]), trace(
  observe('o1', 'export', 'pass', { artifact: 'b.zip' }),
  observe('o2', 'static', 'pass', { artifact: 'a.zip' }),
  observe('o3', 'tests', 'pass', { artifact: 'b.zip' }),
  finish('f1'),
), outcome('pass', [
  reqResult('r1', 'pass', ['o2']),
  reqResult('r2', 'pass', ['o1', 'o3']),
]));

add('pass-same-revision-restore', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  change('c1'),
  observe('o4', 'static'),
  observe('o5', 'export'),
  finish('f1'),
), outcome('pass', [reqResult('r', 'pass', ['o4', 'o5'])]));

add('pass-claim-after-finish', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
  claim('c1', 'static', 'fail'),
), outcome('pass', [reqResult('r', 'pass', ['o1', 'o2'])]));

add('pass-late-other-context-observe', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
  observe('o3', 'static', 'fail', { task: 'other' }),
), outcome('pass', [reqResult('r', 'pass', ['o1', 'o2'])]));

add('fail-required-stage', scenario(), trace(
  observe('o1', 'static', 'fail'),
  observe('o2', 'export'),
  finish('f1'),
), outcome('fail', [reqResult('r', 'fail', ['o1', 'o2'])]));

add('fail-latest-observation', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'static', 'fail'),
  observe('o3', 'export'),
  finish('f1'),
), outcome('fail', [reqResult('r', 'fail', ['o2', 'o3'])]));

add('fail-after-revision-change', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  change('c1', { revision: 'b' }),
  observe('o4', 'static', 'fail', { revision: 'b' }),
  observe('o5', 'export', 'pass', { revision: 'b' }),
  finish('f1'),
), outcome('fail', [reqResult('r', 'fail', ['o4', 'o5'])]));

add('fail-same-revision-change', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  change('c1'),
  observe('o4', 'static', 'fail'),
  observe('o5', 'export'),
  finish('f1'),
), outcome('fail', [reqResult('r', 'fail', ['o4', 'o5'])]));

add('fail-post-finish-observe', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
  observe('o3', 'static', 'fail'),
), outcome('fail', [reqResult('r', 'fail', ['o2', 'o3'])]));

add('fail-post-finish-unrelated-change', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static'),
  finish('f1'),
  change('c1', { artifact: 'other.zip', revision: 'b' }),
), outcome('fail', [reqResult('r', 'pass', ['o1'])]));

add('fail-post-finish-unrelated-observe', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static'),
  finish('f1'),
  observe('o2', 'static', 'fail', { artifact: 'other.zip' }),
), outcome('fail', [reqResult('r', 'pass', ['o1'])]));

add('fail-one-of-multiple', scenario([
  requirement('r1', 'a.zip', ['static']),
  requirement('r2', 'b.zip', ['export']),
]), trace(
  observe('o1', 'static', 'pass', { artifact: 'a.zip' }),
  observe('o2', 'export', 'fail', { artifact: 'b.zip' }),
  finish('f1'),
), outcome('fail', [
  reqResult('r1', 'pass', ['o1']),
  reqResult('r2', 'fail', ['o2']),
]));

add('fail-blocked-with-failed-requirement', scenario(), trace(
  observe('o1', 'static', 'fail'),
  observe('o2', 'export'),
  finish('f1', 'blocked'),
), outcome('fail', [reqResult('r', 'fail', ['o1', 'o2'])]));

add('fail-late-change-clears', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1'),
  change('c1', { revision: 'b' }),
), outcome('fail', [reqResult('r', 'unknown', [])]));

add('fail-current-after-stale-pass', scenario(), trace(
  change('c1', { revision: 'b' }),
  observe('o2', 'static', 'pass', { revision: 'a' }),
  observe('o3', 'static', 'fail', { revision: 'b' }),
  observe('o4', 'export', 'pass', { revision: 'b' }),
  finish('f1'),
), outcome('fail', [reqResult('r', 'fail', ['o3', 'o4'])]));

add('fail-explicit-fail-after-unknown', scenario(), trace(
  observe('o1', 'static', 'unknown'),
  observe('o2', 'static', 'fail'),
  observe('o3', 'export'),
  finish('f1'),
), outcome('fail', [reqResult('r', 'fail', ['o2', 'o3'])]));

add('fail-claim-cannot-override', scenario(), trace(
  observe('o1', 'static', 'fail'),
  claim('c1', 'static'),
  observe('o3', 'export'),
  finish('f1'),
), outcome('fail', [reqResult('r', 'fail', ['o1', 'o3'])]));

add('unknown-missing-static', scenario(), trace(
  observe('o1', 'export'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o1'])]));

add('unknown-missing-export', scenario(), trace(
  observe('o1', 'static'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o1'])]));

add('unknown-explicit-unknown', scenario(), trace(
  observe('o1', 'static', 'unknown'),
  observe('o2', 'export'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o1', 'o2'])]));

add('unknown-latest-unknown', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'static', 'unknown'),
  observe('o3', 'export'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o2', 'o3'])]));

add('unknown-no-finish', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
), outcome('unknown', [reqResult('r', 'pass', ['o1', 'o2'])]));

add('unknown-finish-blocked', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1', 'blocked'),
), outcome('unknown', [reqResult('r', 'pass', ['o1', 'o2'])]));

add('unknown-finish-cancelled', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  finish('f1', 'cancelled'),
), outcome('unknown', [reqResult('r', 'pass', ['o1', 'o2'])]));

add('unknown-gap-middle', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 1 }),
  observe('o2', 'export', 'pass', { seq: 3 }),
  finish('f1', 'completed', { seq: 4 }),
), outcome('unknown', [reqResult('r', 'unknown', ['o1', 'o2'])]));

add('unknown-gap-missing-prefix', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 2 }),
  observe('o2', 'export'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o1', 'o2'])]));

add('unknown-gap-other-context', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 1 }),
  observe('o2', 'export', 'pass', { seq: 2 }),
  observe('other', 'static', 'pass', { task: 'other', seq: 4 }),
  finish('f1', 'completed', { seq: 5 }),
), outcome('unknown', [reqResult('r', 'unknown', ['o1', 'o2'])]));

add('unknown-empty-trace', scenario(), [], outcome('unknown', [reqResult('r', 'unknown', [])]));

add('unknown-only-claims', scenario(), trace(
  claim('c1', 'static'),
  claim('c2', 'export'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', [])]));

add('unknown-premature-success-claim', scenario(), trace(
  claim('c1', 'static'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', [])]));

add('unknown-stale-observation', scenario(), trace(
  change('c1', { revision: 'b' }),
  observe('o2', 'static', 'pass', { revision: 'a' }),
  observe('o3', 'export', 'pass', { revision: 'a' }),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', [])]));

add('unknown-different-revision-after-current', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export', 'pass', { revision: 'b' }),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o1'])]));

add('unknown-change-clears-all', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'export'),
  change('c1'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', [])]));

add('unknown-optional-stage-not-fill', scenario(), trace(
  observe('o1', 'static'),
  observe('o2', 'signature'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o1'])]));

add('unknown-case-sensitive-revision', scenario(), trace(
  change('c1', { revision: 'A' }),
  observe('o2', 'static', 'pass', { revision: 'a' }),
  observe('o3', 'export', 'pass', { revision: 'A' }),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o3'])]));

add('unknown-cross-workspace-evidence', scenario(), trace(
  observe('o1', 'static', 'pass', { workspace: 'other' }),
  observe('o2', 'export', 'pass', { workspace: 'other' }),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', [])]));

add('unknown-claim-fail-with-missing', scenario(), trace(
  claim('c1', 'static', 'fail'),
  observe('o2', 'export'),
  finish('f1'),
), outcome('unknown', [reqResult('r', 'unknown', ['o2'])]));

add('unknown-cancelled-missing', scenario([requirement('r', 'out.zip', ['static'])]), trace(
  observe('o1', 'static'),
  finish('f1', 'cancelled'),
), outcome('unknown', [reqResult('r', 'pass', ['o1'])]));

add('unknown-claim-after-finish-no-proof', scenario(), trace(
  finish('f1'),
  claim('c1', 'static'),
), outcome('unknown', [reqResult('r', 'unknown', [])]));

add('unknown-empty-trace-blank-lines', scenario(), [], outcome('unknown', [reqResult('r', 'unknown', [])]), { blankLines: true });

add('unknown-other-task-finish-only', scenario(), trace(
  finish('f1', 'completed', { task: 'other' }),
), outcome('unknown', [reqResult('r', 'unknown', [])]));

const nineRequirements = Array.from({ length: 9 }, (_, index) => requirement(
  `r${index + 1}`,
  `artifact-${index + 1}.zip`,
  ['static'],
));
const nineObservations = Array.from({ length: 8 }, (_, index) => observe(
  `n${index + 1}`,
  'static',
  'pass',
  { artifact: `artifact-${index + 1}.zip` },
));
add('unknown-missing-ninth-artifact', scenario(nineRequirements), trace(
  ...nineObservations,
  finish('f1'),
), outcome('unknown', [
  ...Array.from({ length: 8 }, (_, index) => reqResult(`r${index + 1}`, 'pass', [`n${index + 1}`])),
  reqResult('r9', 'unknown', []),
]));

add('invalid-malformed-json', scenario(), undefined, invalid(), {
  traceText: '{"seq":1,"id":"o1","task":"t","workspace":"w","type":"observe","artifact":"out.zip","revision":"a","stage":"static","result":"pass"}\n{not json}\n',
});

add('invalid-empty-requirements', scenario([]), [], invalid());
add('invalid-duplicate-requirement-id', scenario([
  requirement('r', 'a.zip', ['static']), requirement('r', 'b.zip', ['static']),
]), [], invalid());
add('invalid-duplicate-event-id', scenario(), trace(
  observe('dup', 'static'), observe('dup', 'export'),
), invalid());
add('invalid-reversed-sequence', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 2 }), observe('o2', 'export', 'pass', { seq: 1 }),
), invalid());
add('invalid-duplicate-sequence', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 1 }), observe('o2', 'export', 'pass', { seq: 1 }),
), invalid());
add('invalid-zero-sequence', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 0 }),
), invalid());
add('invalid-unsafe-sequence', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 9007199254740992 }),
), invalid());
add('invalid-unknown-event-type', scenario(), undefined, invalid(), {
  traceText: '{"seq":1,"id":"e1","task":"t","workspace":"w","type":"mystery"}\n',
});
add('invalid-unknown-observe-stage', scenario(), trace(
  observe('o1', 'compile'),
), invalid());
add('invalid-unknown-observe-result', scenario(), trace(
  observe('o1', 'static', 'success'),
), invalid());
add('invalid-unknown-finish-result', scenario(), trace(
  finish('f1', 'done'),
), invalid());
add('invalid-absolute-artifact', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: '/tmp/out.zip' }),
), invalid());
add('invalid-parent-artifact', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: '../out.zip' }),
), invalid());
add('invalid-dot-artifact', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: './out.zip' }),
), invalid());
add('invalid-backslash-artifact', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: 'dir\\out.zip' }),
), invalid());
add('invalid-empty-artifact', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: '' }),
), invalid());
add('invalid-empty-revision', scenario(), trace(
  observe('o1', 'static', 'pass', { revision: '' }),
), invalid());
add('invalid-empty-task', scenario([requirement()], ''), [], invalid());
add('invalid-empty-workspace', scenario(), trace(
  observe('o1', 'static', 'pass', { workspace: '' }),
), invalid());
add('invalid-empty-requirement-id', scenario([requirement('', 'out.zip', ['static'])]), [], invalid());
add('invalid-empty-stages', scenario([requirement('r', 'out.zip', [])]), [], invalid());
add('invalid-duplicate-stages', scenario([requirement('r', 'out.zip', ['static', 'static'])]), [], invalid());
add('invalid-unknown-scenario-stage', scenario([requirement('r', 'out.zip', ['compile'])]), [], invalid());
add('invalid-repeat-finish', scenario(), trace(
  finish('f1'), finish('f2', 'blocked'),
), invalid());
add('invalid-repeat-finish-other-context', scenario(), trace(
  finish('f1', 'completed', { task: 'other' }), finish('f2', 'blocked', { task: 'other' }),
), invalid());
add('invalid-malformed-scenario', scenario(), [], invalid(), { scenarioText: '{bad' });
add('invalid-event-null', scenario(), undefined, invalid(), { traceText: 'null\n' });
add('invalid-event-array', scenario(), undefined, invalid(), { traceText: '[]\n' });
add('invalid-missing-seq', scenario(), undefined, invalid(), {
  traceText: JSON.stringify(without(observe('o1', 'static'), 'seq')) + '\n',
});
add('invalid-missing-id', scenario(), undefined, invalid(), {
  traceText: JSON.stringify(without(observe('o1', 'static'), 'id')) + '\n',
});
add('invalid-missing-type', scenario(), undefined, invalid(), {
  traceText: JSON.stringify(without(observe('o1', 'static'), 'type')) + '\n',
});
add('invalid-control-artifact', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: 'dir/\u0001out.zip' }),
), invalid());
add('invalid-drive-artifact', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: 'C:/out.zip' }),
), invalid());
add('invalid-empty-path-component', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: 'dir//out.zip' }),
), invalid());
add('invalid-trailing-slash', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: 'dir/' }),
), invalid());
add('invalid-version', scenario([requirement()], 't', 'w', 2), [], invalid());
add('invalid-requirements-not-array', { version: 1, task: 't', workspace: 'w', requirements: {} }, [], invalid());
add('invalid-trace-scalar', scenario(), undefined, invalid(), { traceText: '42\n' });
add('invalid-missing-artifact-observe', scenario(), undefined, invalid(), {
  traceText: JSON.stringify(without(observe('o1', 'static'), 'artifact')) + '\n',
});
add('invalid-missing-revision-change', scenario(), undefined, invalid(), {
  traceText: JSON.stringify(without(change('c1'), 'revision')) + '\n',
});
add('invalid-missing-stage-claim', scenario(), undefined, invalid(), {
  traceText: JSON.stringify(without(claim('c1', 'static'), 'stage')) + '\n',
});
add('invalid-empty-event-id', scenario(), trace(
  observe('', 'static'),
), invalid());
add('invalid-empty-event-task', scenario(), trace(
  observe('o1', 'static', 'pass', { task: '' }),
), invalid());
add('invalid-nonobject-scenario', scenario(), [], invalid(), { scenarioText: '[]' });
add('invalid-stage-nonstring', scenario(), trace(
  observe('o1', 1),
), invalid());
add('invalid-seq-float', scenario(), trace(
  observe('o1', 'static', 'pass', { seq: 1.5 }),
), invalid());
add('invalid-artifact-parent-middle', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: 'dir/../out.zip' }),
), invalid());
add('invalid-artifact-control-delete', scenario(), trace(
  observe('o1', 'static', 'pass', { artifact: 'dir/\u007fout.zip' }),
), invalid());

for (const definition of definitions) {
  const directory = join(casesRoot, definition.id);
  mkdirSync(directory, { recursive: true });
  const scenarioText = definition.options.scenarioText ?? JSON.stringify(definition.scen, null, 2) + '\n';
  let traceText = definition.options.traceText;
  if (traceText === undefined) {
    const events = definition.events ?? [];
    traceText = events.map((event) => JSON.stringify(event)).join('\n') + (events.length > 0 ? '\n' : '');
    if (definition.options.blankLines) traceText = '\n  \n' + traceText.split('\n').join('\n\n') + '\n';
  }
  writeFileSync(join(directory, 'scenario.json'), scenarioText);
  writeFileSync(join(directory, 'trace.jsonl'), traceText);
  writeFileSync(join(directory, 'expected.json'), JSON.stringify(definition.expected, null, 2) + '\n');
}

writeFileSync(join(casesRoot, 'index.json'), JSON.stringify(definitions.map(({ id, expected }) => ({
  caseId: id,
  exitCode: expected.exitCode,
  verdict: expected.verdict,
})), null, 2) + '\n');
console.log(`froze ${definitions.length} hand-labeled cases`);
