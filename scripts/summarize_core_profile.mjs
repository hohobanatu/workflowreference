import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateBatch } from '../dist/batch-model.js';
import { checkTexts } from '../dist/reference.js';
import { validateInputs } from '../dist/validation.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const baseCommit = execFileSync('git', ['rev-parse', 'ef17ec0'], { cwd: root, encoding: 'utf8' }).trim();
const protocolIndex = JSON.parse(readFileSync(join(root, 'cases/core-profile-index.json'), 'utf8'));
const protocolIds = new Set(protocolIndex.cases.map((entry) => entry.caseId));
const allIds = readdirSync(join(root, 'cases'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter((id) => existsSync(join(root, 'cases', id, 'expected.json')))
  .sort();
const priorIds = allIds.filter((id) => !protocolIds.has(id));
const generatedIds = readdirSync(join(root, 'generated-cases'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter((id) => existsSync(join(root, 'generated-cases', id, 'expected.json')))
  .sort();

function normalized(output) {
  if (output.verdict === 'invalid') return { version: output.version, verdict: output.verdict };
  return {
    version: output.version,
    verdict: output.verdict,
    requirements: output.requirements.map((requirement) => ({
      id: requirement.id,
      verdict: requirement.verdict,
      evidence: requirement.evidence,
    })),
  };
}

function evaluate(directory, id) {
  const base = join(root, directory, id);
  const scenario = readFileSync(join(base, 'scenario.json'), 'utf8');
  const trace = readFileSync(join(base, 'trace.jsonl'), 'utf8');
  const expected = JSON.parse(readFileSync(join(base, 'expected.json'), 'utf8'));
  const actual = checkTexts(scenario, trace);
  const matches = actual.exitCode === expected.exitCode
    && JSON.stringify(normalized(actual.output)) === JSON.stringify(normalized(expected));
  let batchMatches = true;
  if (expected.verdict !== 'invalid') {
    const batch = evaluateBatch(validateInputs(scenario, trace));
    batchMatches = JSON.stringify(normalized(batch)) === JSON.stringify(normalized(expected));
  }
  return { id, matches, batchMatches, actual, expected };
}

function summarize(ids, directory) {
  const results = ids.map((id) => evaluate(directory, id));
  return {
    cases: results.length,
    referenceMismatches: results.filter((result) => !result.matches).map((result) => result.id),
    batchMismatches: results.filter((result) => !result.batchMatches).map((result) => result.id),
  };
}

const prior = summarize(priorIds, 'cases');
const generated = summarize(generatedIds, 'generated-cases');
const protocolResults = protocolIndex.cases.map((entry) => {
  const result = evaluate('cases', entry.caseId);
  return {
    caseId: entry.caseId,
    expectedExitCode: entry.exitCode,
    actualExitCode: result.actual.exitCode,
    expectedVerdict: entry.verdict,
    actualVerdict: result.actual.output.verdict,
    matches: result.matches && result.batchMatches,
  };
});
const priorResultsAtBase = execFileSync('git', ['show', `${baseCommit}:results.json`], { cwd: root });
const priorResultsUnchanged = readFileSync(join(root, 'results.json')).equals(priorResultsAtBase);
const changedPaths = execFileSync('git', ['diff', '--name-only', baseCommit, '--', 'cases'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(Boolean);
const priorIdSet = new Set(priorIds);
const changedPriorCases = changedPaths.filter((path) => priorIdSet.has(path.split('/')[1]));
const priorCorpusUnchanged = changedPriorCases.length === 0;
const priorArtifactPaths = [
  'results.json',
  'verification.log',
  'verification-summary.json',
  'coverage-summary.json',
  'mutation-results.json',
  'stryker-results.json',
  'comparison.json',
  'generated-comparison.json',
  'source.zip',
  'dist.zip',
  'evidence.zip',
  'SHA256SUMS',
];
const changedPriorArtifacts = priorArtifactPaths.filter((path) => (
  !readFileSync(join(root, path)).equals(execFileSync('git', ['show', `${baseCommit}:${path}`], { cwd: root, maxBuffer: 20 * 1024 * 1024 }))
));
const results = {
  version: 'core@1',
  errata: 'errata/core@1.v1.md',
  baseCommit,
  prior: {
    handLabeledCases: prior.cases,
    generatedCases: generated.cases,
    priorResultsUnchanged,
    priorResultsSha256: createHash('sha256').update(readFileSync(join(root, 'results.json'))).digest('hex'),
    priorCorpusUnchanged,
    changedPriorCases,
    priorArtifactsUnchanged: changedPriorArtifacts.length === 0,
    changedPriorArtifacts,
    referenceMismatches: [...prior.referenceMismatches, ...generated.referenceMismatches],
    batchMismatches: [...prior.batchMismatches, ...generated.batchMismatches],
  },
  protocol: {
    cases: protocolResults.length,
    matched: protocolResults.filter((result) => result.matches).length,
    mismatches: protocolResults.filter((result) => !result.matches).map((result) => result.caseId),
    results: protocolResults,
  },
  corpus: {
    handLabeledCases: allIds.length,
    generatedCases: generatedIds.length,
    portableArchive: 'corpus-core@1.zip',
  },
};
writeFileSync(join(root, 'results-core@1.json'), `${JSON.stringify(results, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ protocol: results.protocol.cases, matched: results.protocol.matched, prior: results.prior })}`);
