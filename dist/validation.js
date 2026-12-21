import { STAGES, } from './types.js';
export class InputError extends Error {
    name = 'InputError';
}
function invalid(message) {
    throw new InputError(message);
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isNonEmptyString(value) {
    return typeof value === 'string' && value.length > 0;
}
function isStage(value) {
    return typeof value === 'string' && STAGES.includes(value);
}
function isObserveResult(value) {
    return value === 'pass' || value === 'fail' || value === 'unknown';
}
function isFinishResult(value) {
    return value === 'completed' || value === 'blocked' || value === 'cancelled';
}
export function isCanonicalArtifact(value) {
    if (!isNonEmptyString(value))
        return false;
    if (value.startsWith('/') || value.includes('\\'))
        return false;
    if (/^[A-Za-z]:/.test(value))
        return false;
    if (/[\u0000-\u001f\u007f-\u009f]/.test(value))
        return false;
    const components = value.split('/');
    return components.every((component) => component.length > 0 && component !== '.' && component !== '..');
}
function validateArtifact(value, label) {
    if (!isCanonicalArtifact(value))
        invalid(`${label} must be a canonical relative POSIX artifact path`);
    return value;
}
const SCENARIO_KEYS = new Set(['version', 'task', 'workspace', 'requirements', 'profile']);
const REQUIREMENT_KEYS = new Set(['id', 'artifact', 'stages']);
function validateScenario(value) {
    if (!isRecord(value))
        invalid('scenario must be a JSON object');
    for (const key of Object.keys(value)) {
        if (!SCENARIO_KEYS.has(key))
            invalid(`scenario has unknown key ${key}`);
    }
    if (value.profile !== undefined && value.profile !== 'core@1')
        invalid('scenario profile must be core@1');
    if (value.version !== 1)
        invalid('scenario version must be 1');
    if (!isNonEmptyString(value.task))
        invalid('scenario task must be a nonempty string');
    if (!isNonEmptyString(value.workspace))
        invalid('scenario workspace must be a nonempty string');
    if (!Array.isArray(value.requirements) || value.requirements.length === 0) {
        invalid('scenario requirements must be a nonempty array');
    }
    const ids = new Set();
    const requirements = value.requirements.map((entry, index) => {
        if (!isRecord(entry))
            invalid(`requirement ${index} must be an object`);
        for (const key of Object.keys(entry)) {
            if (!REQUIREMENT_KEYS.has(key))
                invalid(`requirement ${index} has unknown key ${key}`);
        }
        if (!isNonEmptyString(entry.id))
            invalid(`requirement ${index} id must be a nonempty string`);
        if (ids.has(entry.id))
            invalid(`duplicate requirement id at index ${index}`);
        ids.add(entry.id);
        const artifact = validateArtifact(entry.artifact, `requirement ${index} artifact`);
        if (!Array.isArray(entry.stages) || entry.stages.length === 0) {
            invalid(`requirement ${index} stages must be a nonempty array`);
        }
        if (!entry.stages.every(isStage))
            invalid(`requirement ${index} has an unknown stage`);
        const stages = entry.stages;
        if (new Set(stages).size !== stages.length)
            invalid(`requirement ${index} has duplicate stages`);
        return { id: entry.id, artifact, stages: [...stages] };
    });
    return {
        version: 1,
        task: value.task,
        workspace: value.workspace,
        requirements,
        ...(value.profile === undefined ? {} : { profile: 'core@1' }),
    };
}
function validateEvent(value, label) {
    if (!isRecord(value))
        invalid(`${label} must be an object`);
    if (typeof value.seq !== 'number' || !Number.isSafeInteger(value.seq) || value.seq <= 0) {
        invalid(`${label} seq must be a positive safe integer`);
    }
    if (!isNonEmptyString(value.id))
        invalid(`${label} id must be a nonempty string`);
    if (!isNonEmptyString(value.task))
        invalid(`${label} task must be a nonempty string`);
    if (!isNonEmptyString(value.workspace))
        invalid(`${label} workspace must be a nonempty string`);
    if (typeof value.type !== 'string')
        invalid(`${label} type must be a string`);
    const base = { seq: value.seq, id: value.id, task: value.task, workspace: value.workspace };
    switch (value.type) {
        case 'observe': {
            if (!isCanonicalArtifact(value.artifact))
                invalid(`${label} artifact is not canonical`);
            if (!isNonEmptyString(value.revision))
                invalid(`${label} revision must be a nonempty string`);
            if (!isStage(value.stage))
                invalid(`${label} has an unknown stage`);
            if (!isObserveResult(value.result))
                invalid(`${label} has an unknown observation result`);
            const event = {
                ...base,
                type: 'observe',
                artifact: value.artifact,
                revision: value.revision,
                stage: value.stage,
                result: value.result,
            };
            return event;
        }
        case 'change': {
            if (!isCanonicalArtifact(value.artifact))
                invalid(`${label} artifact is not canonical`);
            if (!isNonEmptyString(value.revision))
                invalid(`${label} revision must be a nonempty string`);
            const event = { ...base, type: 'change', artifact: value.artifact, revision: value.revision };
            return event;
        }
        case 'claim': {
            if (!isCanonicalArtifact(value.artifact))
                invalid(`${label} artifact is not canonical`);
            if (!isNonEmptyString(value.revision))
                invalid(`${label} revision must be a nonempty string`);
            if (!isStage(value.stage))
                invalid(`${label} has an unknown stage`);
            if (!isObserveResult(value.result))
                invalid(`${label} has an unknown claim result`);
            const event = {
                ...base,
                type: 'claim',
                artifact: value.artifact,
                revision: value.revision,
                stage: value.stage,
                result: value.result,
            };
            return event;
        }
        case 'finish': {
            if (!isFinishResult(value.result))
                invalid(`${label} has an unknown finish result`);
            const event = { ...base, type: 'finish', result: value.result };
            return event;
        }
        default:
            return invalid(`${label} has an unknown event type`);
    }
}
function parseJson(text, label) {
    try {
        return JSON.parse(text);
    }
    catch {
        return invalid(`${label} is not valid JSON`);
    }
}
export function validateInputs(scenarioText, traceText) {
    const scenario = validateScenario(parseJson(scenarioText, 'scenario'));
    const events = [];
    const eventIds = new Set();
    const finishes = new Map();
    let previousSeq = 0;
    let gap = false;
    const lines = traceText.split(/\r\n|\n|\r/);
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        if (line === undefined || line.trim().length === 0)
            continue;
        const event = validateEvent(parseJson(line, `trace line ${index + 1}`), `trace line ${index + 1}`);
        if (eventIds.has(event.id))
            invalid(`duplicate event id at trace line ${index + 1}`);
        eventIds.add(event.id);
        if (event.seq <= previousSeq)
            invalid(`trace sequence is not strictly increasing at line ${index + 1}`);
        if (event.seq !== previousSeq + 1)
            gap = true;
        if (event.type === 'finish') {
            let workspaces = finishes.get(event.task);
            if (workspaces === undefined) {
                workspaces = new Set();
                finishes.set(event.task, workspaces);
            }
            if (workspaces.has(event.workspace))
                invalid(`duplicate finish for task and workspace at line ${index + 1}`);
            workspaces.add(event.workspace);
        }
        events.push(event);
        previousSeq = event.seq;
    }
    if (events.length === 0)
        gap = true;
    return { scenario, events, gap };
}
