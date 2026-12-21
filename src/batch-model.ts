import {
  type ChangeEvent,
  type FinishEvent,
  type ObserveEvent,
  type RequirementOutput,
  type Stage,
  type ValidatedInput,
  type ValidOutput,
} from './types.js';

type ArtifactEvent = ObserveEvent | ChangeEvent;

function requirementFromBackwardScan(
  input: ValidatedInput,
  requirementIndex: number,
): RequirementOutput {
  const { scenario, events, gap } = input;
  const requirement = scenario.requirements[requirementIndex];
  if (requirement === undefined) throw new Error('requirement index is out of range');
  const selected = events.filter((event) => event.task === scenario.task && event.workspace === scenario.workspace);
  const artifactEvents = selected.filter((event): event is ArtifactEvent => (
    (event.type === 'observe' || event.type === 'change') && event.artifact === requirement.artifact
  ));
  let lastChange = -1;
  for (let index = artifactEvents.length - 1; index >= 0; index -= 1) {
    if (artifactEvents[index]?.type === 'change') {
      lastChange = index;
      break;
    }
  }
  let currentRevision: string | undefined;
  let firstCandidate = 0;
  if (lastChange >= 0) {
    const boundary = artifactEvents[lastChange];
    if (boundary?.type === 'change') {
      currentRevision = boundary.revision;
      firstCandidate = lastChange + 1;
    }
  } else {
    for (const event of artifactEvents) {
      if (event.type === 'observe') {
        currentRevision = event.revision;
        break;
      }
    }
  }
  const latest = new Map<Stage, ObserveEvent>();
  if (currentRevision !== undefined) {
    for (let index = firstCandidate; index < artifactEvents.length; index += 1) {
      const event = artifactEvents[index];
      if (event?.type === 'observe' && event.revision === currentRevision) latest.set(event.stage, event);
    }
  }
  const observations: ObserveEvent[] = [];
  let failed = false;
  let unknown = gap;
  for (const stage of requirement.stages) {
    const observation = latest.get(stage);
    if (observation === undefined) {
      unknown = true;
      continue;
    }
    observations.push(observation);
    if (observation.result === 'fail') failed = true;
    if (observation.result === 'unknown') unknown = true;
  }
  observations.sort((left, right) => left.seq - right.seq);
  return {
    id: requirement.id,
    verdict: failed ? 'fail' : unknown ? 'unknown' : 'pass',
    evidence: observations.map((observation) => observation.id),
  };
}

export function evaluateBatch(input: ValidatedInput): ValidOutput {
  const { scenario, events } = input;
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
  }
  const requirements = scenario.requirements.map((_, index) => requirementFromBackwardScan(input, index));
  const hasFailure = postFinishViolation || requirements.some((requirement) => requirement.verdict === 'fail');
  const hasUnknown = input.gap
    || finish?.result !== 'completed'
    || requirements.some((requirement) => requirement.verdict === 'unknown');
  const verdict = hasFailure ? 'fail' : hasUnknown ? 'unknown' : 'pass';
  return { version: 1, verdict, requirements };
}
