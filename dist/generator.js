import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { evaluateBatch } from './batch-model.js';
import { STAGES } from './types.js';
import { validateInputs } from './validation.js';
const artifacts = [
    'out.zip',
    'a.txt',
    'b.txt',
    'dir with spaces/fișier final.txt',
    'constructor/__proto__',
    'nested/ρ.txt',
];
const tasks = ['t', 'other', '__proto__'];
const workspaces = ['w', 'other', 'constructor'];
const revisions = ['a', 'b', 'A', '__proto__', 'rev with space'];
const observeResults = ['pass', 'fail', 'unknown'];
const finishResults = ['completed', 'blocked', 'cancelled'];
export const generatorBounds = {
    minCases: 500,
    maxCases: 1000,
    maxRequirements: 4,
    maxEvents: 36,
    maxArtifactComponents: 3,
};
function makeRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}
function integer(random, minimum, maximum) {
    return minimum + Math.floor(random() * (maximum - minimum + 1));
}
function pick(random, values) {
    const value = values[Math.floor(random() * values.length)];
    if (value === undefined)
        throw new Error('empty random choice');
    return value;
}
function shuffledStages(random) {
    const stages = [...STAGES];
    for (let index = stages.length - 1; index > 0; index -= 1) {
        const other = integer(random, 0, index);
        const temporary = stages[index];
        const selected = stages[other];
        if (temporary === undefined || selected === undefined)
            throw new Error('stage shuffle failed');
        stages[index] = selected;
        stages[other] = temporary;
    }
    return stages;
}
function makeScenario(random) {
    const requirementCount = integer(random, 1, generatorBounds.maxRequirements);
    const requirements = Array.from({ length: requirementCount }, (_, index) => ({
        id: index === 0 && random() < 0.08 ? '__proto__' : `r${index}`,
        artifact: pick(random, artifacts),
        stages: shuffledStages(random).slice(0, integer(random, 1, 4)),
    }));
    return {
        version: 1,
        task: pick(random, tasks),
        workspace: pick(random, workspaces),
        requirements,
    };
}
function contextKey(task, workspace) {
    return JSON.stringify([task, workspace]);
}
function makeEvents(random, scenario) {
    const count = integer(random, 0, generatorBounds.maxEvents);
    const finished = new Set();
    const events = [];
    let seq = random() < 0.12 ? 2 : 1;
    for (let index = 0; index < count; index += 1) {
        const selectedContext = random() < 0.72;
        const task = selectedContext ? scenario.task : pick(random, tasks.filter((value) => value !== scenario.task));
        const workspace = selectedContext ? scenario.workspace : pick(random, workspaces);
        let type = pick(random, ['observe', 'observe', 'observe', 'change', 'claim', 'finish']);
        const key = contextKey(task, workspace);
        if (type === 'finish' && finished.has(key))
            type = 'observe';
        const event = {
            seq,
            id: `e${index + 1}`,
            task,
            workspace,
            type,
        };
        if (type === 'finish') {
            event.result = pick(random, finishResults);
            finished.add(key);
        }
        else {
            event.artifact = pick(random, artifacts);
            event.revision = pick(random, revisions);
            if (type === 'observe' || type === 'claim') {
                event.stage = pick(random, STAGES);
                event.result = pick(random, observeResults);
            }
        }
        events.push(event);
        seq += 1 + (random() < 0.1 ? 1 : 0);
    }
    return events;
}
function makePassingEvents(random, scenario) {
    const revisions = new Map();
    const observations = [];
    for (const requirement of scenario.requirements) {
        if (!revisions.has(requirement.artifact))
            revisions.set(requirement.artifact, pick(random, ['a', 'b', 'A']));
        for (const stage of requirement.stages) {
            observations.push({
                id: `p${observations.length + 1}`,
                task: scenario.task,
                workspace: scenario.workspace,
                type: 'observe',
                artifact: requirement.artifact,
                revision: revisions.get(requirement.artifact),
                stage,
                result: 'pass',
            });
        }
    }
    for (let index = observations.length - 1; index > 0; index -= 1) {
        const other = integer(random, 0, index);
        const temporary = observations[index];
        const selected = observations[other];
        if (temporary === undefined || selected === undefined)
            throw new Error('observation shuffle failed');
        observations[index] = selected;
        observations[other] = temporary;
    }
    const events = observations.map((event, index) => ({ seq: index + 1, ...event }));
    events.push({
        seq: events.length + 1,
        id: 'passing-finish',
        task: scenario.task,
        workspace: scenario.workspace,
        type: 'finish',
        result: 'completed',
    });
    return events;
}
function expectedFor(scenario, events) {
    const scenarioText = JSON.stringify(scenario);
    const traceText = events.map((event) => JSON.stringify(event)).join('\n') + (events.length > 0 ? '\n' : '');
    const output = evaluateBatch(validateInputs(scenarioText, traceText));
    const exitCode = output.verdict === 'pass' ? 0 : output.verdict === 'fail' ? 1 : 2;
    return { exitCode, version: 1, verdict: output.verdict, requirements: output.requirements };
}
function parseInteger(value, fallback, label) {
    if (value === undefined)
        return fallback;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed))
        throw new Error(`${label} must be a safe integer`);
    return parsed;
}
export function generate(seed, count, outputDirectory) {
    if (!Number.isSafeInteger(seed))
        throw new Error('seed must be a safe integer');
    if (count < generatorBounds.minCases || count > generatorBounds.maxCases) {
        throw new Error(`count must be between ${generatorBounds.minCases} and ${generatorBounds.maxCases}`);
    }
    const random = makeRandom(seed);
    mkdirSync(outputDirectory, { recursive: true });
    for (let index = 0; index < count; index += 1) {
        const scenario = makeScenario(random);
        const events = index % 5 === 0 ? makePassingEvents(random, scenario) : makeEvents(random, scenario);
        const directory = join(outputDirectory, `g${String(index + 1).padStart(6, '0')}`);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, 'scenario.json'), `${JSON.stringify(scenario, null, 2)}\n`);
        writeFileSync(join(directory, 'trace.jsonl'), events.map((event) => JSON.stringify(event)).join('\n') + (events.length > 0 ? '\n' : ''));
        writeFileSync(join(directory, 'expected.json'), `${JSON.stringify(expectedFor(scenario, events), null, 2)}\n`);
    }
    writeFileSync(join(outputDirectory, 'manifest.json'), `${JSON.stringify({
        version: 1,
        seed,
        count,
        algorithm: 'mulberry32',
        bounds: generatorBounds,
    }, null, 2)}\n`);
}
function main(args) {
    let seed = 1;
    let count = 600;
    let output = 'generated-cases';
    for (let index = 0; index < args.length; index += 1) {
        const argument = args[index];
        const value = args[index + 1];
        if (argument === '--seed' && value !== undefined) {
            seed = parseInteger(value, seed, 'seed');
            index += 1;
        }
        else if (argument === '--count' && value !== undefined) {
            count = parseInteger(value, count, 'count');
            index += 1;
        }
        else if (argument === '--out' && value !== undefined) {
            output = value;
            index += 1;
        }
        else {
            throw new Error('usage: node dist/generator.js --seed <integer> --count <500-1000> --out <directory>');
        }
    }
    generate(seed, count, resolve(output));
}
const invoked = process.argv[1];
if (invoked !== undefined && import.meta.url === pathToFileURL(invoked).href)
    main(process.argv.slice(2));
