import { STAGES } from '../dist/types.js';

export const faults = [
  { name: 'first-observation-wins', description: 'Keep the first observation for a stage instead of the last.' },
  { name: 'change-keeps-evidence', description: 'A change updates the revision without clearing old evidence.' },
  { name: 'change-ignored', description: 'Ignore change events completely.' },
  { name: 'all-revisions-count', description: 'Count observations from non-current revisions.' },
  { name: 'claims-count', description: 'Treat actor claims as observations.' },
  { name: 'missing-finish-passes', description: 'Do not require a finish event.' },
  { name: 'blocked-finishes-pass', description: 'Treat blocked and cancelled finishes as completed.' },
  { name: 'gap-ignored', description: 'Ignore sequence gaps.' },
  { name: 'missing-passes', description: 'Treat missing required observations as passing.' },
  { name: 'explicit-unknown-passes', description: 'Treat explicit unknown observations as passing.' },
  { name: 'fail-ignored', description: 'Do not propagate failed required stages.' },
  { name: 'post-finish-ignored', description: 'Ignore post-finish changes and observations.' },
  { name: 'other-contexts-count', description: 'Evaluate events from other tasks and workspaces.' },
  { name: 'evidence-stage-order', description: 'Order evidence by stage rather than sequence.' },
  { name: 'evidence-reverse-sequence', description: 'Reverse evidence sequence order.' },
  { name: 'requirements-reversed', description: 'Reverse scenario requirement order.' },
  { name: 'top-unknown-precedence', description: 'Let unknown override a top-level failure.' },
  { name: 'finish-claims-violation', description: 'Treat claims after finish as post-finish violations.' },
];

function exitCode(verdict) {
  return verdict === 'pass' ? 0 : verdict === 'fail' ? 1 : 2;
}

export function runFaulty(input, fault) {
  const { scenario } = input;
  const gap = fault === 'gap-ignored' ? false : input.gap;
  const states = new Map();
  let finish;
  let postFinishViolation = false;
  const selected = fault === 'other-contexts-count'
    ? input.events
    : input.events.filter((event) => event.task === scenario.task && event.workspace === scenario.workspace);

  function applyObservation(event) {
    let state = states.get(event.artifact);
    if (state === undefined) {
      state = { revision: event.revision, observations: new Map() };
      states.set(event.artifact, state);
    }
    if (state.revision === event.revision || fault === 'all-revisions-count') {
      if (fault !== 'first-observation-wins' || !state.observations.has(event.stage)) {
        state.observations.set(event.stage, event);
      }
    }
  }

  for (const event of selected) {
    if (event.type === 'finish') {
      finish = event;
      continue;
    }
    if (finish !== undefined && (event.type === 'observe' || event.type === 'change')
      && fault !== 'post-finish-ignored') postFinishViolation = true;
    if (event.type === 'claim') {
      if (finish !== undefined && fault === 'finish-claims-violation') postFinishViolation = true;
      if (fault === 'claims-count') applyObservation(event);
      continue;
    }
    if (event.type === 'change') {
      if (fault === 'change-ignored') continue;
      const previous = states.get(event.artifact);
      states.set(event.artifact, {
        revision: event.revision,
        observations: fault === 'change-keeps-evidence' && previous !== undefined
          ? previous.observations
          : new Map(),
      });
      continue;
    }
    applyObservation(event);
  }

  const requirements = scenario.requirements.map((requirement) => {
    const state = states.get(requirement.artifact);
    const latest = [];
    let failed = false;
    let unknown = gap;
    for (const stage of requirement.stages) {
      const observation = state?.observations.get(stage);
      if (observation === undefined) {
        if (fault !== 'missing-passes') unknown = true;
        continue;
      }
      latest.push(observation);
      if (observation.result === 'fail' && fault !== 'fail-ignored') failed = true;
      if (observation.result === 'unknown' && fault !== 'explicit-unknown-passes') unknown = true;
    }
    if (fault === 'evidence-reverse-sequence') latest.sort((left, right) => right.seq - left.seq);
    else if (fault === 'evidence-stage-order') {
      latest.sort((left, right) => STAGES.indexOf(left.stage) - STAGES.indexOf(right.stage));
    } else latest.sort((left, right) => left.seq - right.seq);
    return {
      id: requirement.id,
      verdict: failed ? 'fail' : unknown ? 'unknown' : 'pass',
      evidence: latest.map((observation) => observation.id),
    };
  });
  if (fault === 'requirements-reversed') requirements.reverse();
  const hasFailure = postFinishViolation || requirements.some((requirement) => requirement.verdict === 'fail');
  let finishUnknown = finish?.result !== 'completed';
  if (fault === 'missing-finish-passes' && finish === undefined) finishUnknown = false;
  if (fault === 'blocked-finishes-pass' && finish !== undefined && finish.result !== 'completed') finishUnknown = false;
  const hasUnknown = gap || finishUnknown || requirements.some((requirement) => requirement.verdict === 'unknown');
  const verdict = fault === 'top-unknown-precedence'
    ? hasUnknown ? 'unknown' : hasFailure ? 'fail' : 'pass'
    : hasFailure ? 'fail' : hasUnknown ? 'unknown' : 'pass';
  return { output: { version: 1, verdict, requirements }, exitCode: exitCode(verdict) };
}
