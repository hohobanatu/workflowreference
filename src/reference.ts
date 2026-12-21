import {
  type CheckResult,
  type ClaimEvent,
  type FinishEvent,
  type ObserveEvent,
  type RequirementOutput,
  type Stage,
  type ValidatedInput,
  type ValidOutput,
} from './types.js';
import { InputError, validateInputs } from './validation.js';

interface ArtifactState {
  revision: string;
  observations: Map<Stage, ObserveEvent>;
}

function exitCodeFor(output: ValidOutput): CheckResult['exitCode'] {
  if (output.verdict === 'pass') return 0;
  if (output.verdict === 'fail') return 1;
  return 2;
}

export function evaluateReference(input: ValidatedInput): ValidOutput {
  const { scenario, events, gap } = input;
  const states = new Map<string, ArtifactState>();
  const claims: ClaimEvent[] = [];
  let finish: FinishEvent | undefined;
  let postFinishViolation = false;

  for (const event of events) {
    if (event.task !== scenario.task || event.workspace !== scenario.workspace) continue;
    if (event.type === 'finish') {
      finish = event;
      continue;
    }
    if (finish !== undefined && (event.type === 'observe' || event.type === 'change')) {
      postFinishViolation = true;
    }
    if (event.type === 'claim') {
      claims.push(event);
      continue;
    }
    if (event.type === 'change') {
      states.set(event.artifact, { revision: event.revision, observations: new Map<Stage, ObserveEvent>() });
      continue;
    }
    let state = states.get(event.artifact);
    if (state === undefined) {
      state = { revision: event.revision, observations: new Map<Stage, ObserveEvent>() };
      states.set(event.artifact, state);
    }
    if (state.revision === event.revision) state.observations.set(event.stage, event);
  }

  const requirements: RequirementOutput[] = scenario.requirements.map((requirement) => {
    const state = states.get(requirement.artifact);
    const latest: ObserveEvent[] = [];
    let failed = false;
    let unknown = gap;
    for (const stage of requirement.stages) {
      const observation = state?.observations.get(stage);
      if (observation === undefined) {
        unknown = true;
        continue;
      }
      latest.push(observation);
      if (observation.result === 'fail') failed = true;
      if (observation.result === 'unknown') unknown = true;
    }
    latest.sort((left, right) => left.seq - right.seq);
    return {
      id: requirement.id,
      verdict: failed ? 'fail' : unknown ? 'unknown' : 'pass',
      evidence: latest.map((observation) => observation.id),
    };
  });

  const hasFailure = postFinishViolation || requirements.some((requirement) => requirement.verdict === 'fail');
  const hasUnknown = gap
    || finish?.result !== 'completed'
    || requirements.some((requirement) => requirement.verdict === 'unknown');
  const verdict = hasFailure ? 'fail' : hasUnknown ? 'unknown' : 'pass';
  const output: ValidOutput = { version: 1, verdict, requirements };
  const diagnostics: string[] = [];
  if (gap) diagnostics.push('sequence-gap');
  if (postFinishViolation) diagnostics.push('post-finish-change-or-observe');
  if (finish === undefined) diagnostics.push('missing-finish');
  else if (finish.result !== 'completed') diagnostics.push(`finish-${finish.result}`);
  if (verdict === 'unknown'
    && requirements.some((requirement) => requirement.verdict === 'unknown')
    && claims.some((claim) => claim.result === 'pass')) {
    diagnostics.push('success-claim-without-sufficient-proof');
  }
  if (diagnostics.length > 0) output.diagnostics = diagnostics;
  return output;
}

export function checkTexts(scenarioText: string, traceText: string): CheckResult {
  try {
    const output = evaluateReference(validateInputs(scenarioText, traceText));
    return { output, exitCode: exitCodeFor(output) };
  } catch (error) {
    if (error instanceof InputError) {
      return { output: { version: 1, verdict: 'invalid', error: error.message }, exitCode: 3 };
    }
    throw error;
  }
}
