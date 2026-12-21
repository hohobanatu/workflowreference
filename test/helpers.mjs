import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function caseIds(directory = 'cases') {
  return readdirSync(join(root, directory), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => {
      try {
        readFileSync(join(root, directory, name, 'expected.json'));
        return true;
      } catch {
        return false;
      }
    })
    .sort();
}

export function readCase(caseId, directory = 'cases') {
  const base = join(root, directory, caseId);
  return {
    scenario: readFileSync(join(base, 'scenario.json'), 'utf8'),
    trace: readFileSync(join(base, 'trace.jsonl'), 'utf8'),
    expected: JSON.parse(readFileSync(join(base, 'expected.json'), 'utf8')),
  };
}

export function comparableOutput(output) {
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

export function comparableExpected(expected) {
  if (expected.verdict === 'invalid') return { version: expected.version, verdict: expected.verdict };
  return comparableOutput(expected);
}

export function matchesExpected(actual, expected) {
  return actual.exitCode === expected.exitCode
    && JSON.stringify(comparableOutput(actual.output)) === JSON.stringify(comparableExpected(expected));
}
