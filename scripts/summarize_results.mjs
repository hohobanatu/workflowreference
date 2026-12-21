import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { evaluateBatch } from '../dist/batch-model.js';
import { checkTexts } from '../dist/reference.js';
import { validateInputs } from '../dist/validation.js';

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

function analyze(directory) {
  const root = resolve(directory);
  const ids = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((id) => existsSync(join(root, id, 'expected.json')))
    .sort();
  const outcomes = { pass: 0, fail: 0, unknown: 0, invalid: 0 };
  const referenceMismatches = [];
  const batchMismatches = [];
  for (const id of ids) {
    const base = join(root, id);
    const scenario = readFileSync(join(base, 'scenario.json'), 'utf8');
    const trace = readFileSync(join(base, 'trace.jsonl'), 'utf8');
    const expected = JSON.parse(readFileSync(join(base, 'expected.json'), 'utf8'));
    outcomes[expected.verdict] += 1;
    const actual = checkTexts(scenario, trace);
    if (actual.exitCode !== expected.exitCode || JSON.stringify(normalized(actual.output)) !== JSON.stringify(normalized(expected))) {
      referenceMismatches.push(id);
    }
    if (expected.verdict !== 'invalid') {
      const batch = evaluateBatch(validateInputs(scenario, trace));
      if (JSON.stringify(normalized(batch)) !== JSON.stringify(normalized(expected))) batchMismatches.push(id);
    }
  }
  return { cases: ids.length, outcomes, referenceMismatches, batchMismatches };
}

const hand = analyze('cases');
const generated = analyze('generated-cases');
const mutation = JSON.parse(readFileSync('mutation-results.json', 'utf8'));
const comparison = JSON.parse(readFileSync('comparison.json', 'utf8'));
const generatedComparison = JSON.parse(readFileSync('generated-comparison.json', 'utf8'));
const manifest = JSON.parse(readFileSync('generated-cases/manifest.json', 'utf8'));
const coverage = JSON.parse(readFileSync('coverage-summary.json', 'utf8'));
const stryker = JSON.parse(readFileSync('stryker-results.json', 'utf8'));
const sbom = JSON.parse(readFileSync('sbom.cyclonedx.json', 'utf8'));
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
const strykerCounts = { Killed: 0, Survived: 0, Timeout: 0 };
for (const file of Object.values(stryker.files)) {
  for (const mutant of file.mutants) {
    if (Object.hasOwn(strykerCounts, mutant.status)) strykerCounts[mutant.status] += 1;
  }
}
const strykerTotal = Object.values(strykerCounts).reduce((total, count) => total + count, 0);
const strykerScore = strykerTotal === 0 ? 0 : Number((((strykerCounts.Killed + strykerCounts.Timeout) / strykerTotal) * 100).toFixed(2));
const verificationPath = resolve('verification-summary.json');
const results = {
  version: 1,
  contract: 'MANDATORY INTEROPERABILITY CONTRACT v1',
  handLabeled: hand,
  generated,
  generator: {
    seed: manifest.seed,
    count: manifest.count,
    algorithm: manifest.algorithm,
    bounds: manifest.bounds,
  },
  mutation: {
    mutantCount: mutation.mutantCount,
    caught: mutation.faults.filter((fault) => fault.caught).length,
    survivors: mutation.survivors,
  },
  qualityGates: {
    coverage,
    stryker: {
      score: strykerScore,
      total: strykerTotal,
      ...strykerCounts,
      thresholds: stryker.thresholds,
    },
    sbom: {
      bomFormat: sbom.bomFormat,
      specVersion: sbom.specVersion,
      components: sbom.components.length,
    },
  },
  tooling: {
    node: packageJson.engines.node,
    typescript: packageJson.devDependencies.typescript,
    fastCheck: packageJson.devDependencies['fast-check'],
    stryker: packageJson.devDependencies['@stryker-mutator/core'],
  },
  comparisons: {
    hand: comparison.summary,
    generated: generatedComparison.summary,
  },
  ...(existsSync(verificationPath)
    ? { verification: JSON.parse(readFileSync(verificationPath, 'utf8')) }
    : {}),
};
writeFileSync('results.json', `${JSON.stringify(results, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ hand: hand.cases, generated: generated.cases, mutants: mutation.mutantCount })}\n`);
