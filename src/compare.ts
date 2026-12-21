import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

interface CaseReport {
  caseId: string;
  status: 'match' | 'difference' | 'missing' | 'invalid-candidate';
  exitCodeMatch: boolean;
  verdictMatch: boolean;
  requirementsMatch: boolean;
  evidenceMatch: boolean;
  falsePositive: boolean;
  falseNegative: boolean;
  missedUnknown: boolean;
  differences: string[];
  counterexample: string;
  expectedVerdict: string;
  actualVerdict?: string;
}

interface ComparisonReport {
  version: 1;
  definitions: {
    falsePositive: 'expected non-pass and candidate pass';
    falseNegative: 'expected pass and candidate non-pass';
    missedUnknown: 'expected unknown and candidate not unknown';
    evidenceMatch: 'exact requirement evidence ids and sequence order';
  };
  cases: CaseReport[];
  unexpectedCandidates: string[];
  summary: {
    total: number;
    matches: number;
    differences: number;
    falsePositives: number;
    falseNegatives: number;
    missedUnknowns: number;
    evidenceMismatches: number;
    missingCandidates: number;
    invalidCandidates: number;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requirementsOf(value: unknown): unknown {
  if (!isRecord(value)) return undefined;
  if (!Array.isArray(value.requirements)) return undefined;
  return value.requirements.map((requirement) => {
    if (!isRecord(requirement)) return requirement;
    return { id: requirement.id, verdict: requirement.verdict, evidence: requirement.evidence };
  });
}

function evidenceOf(value: unknown): unknown {
  const requirements = requirementsOf(value);
  if (!Array.isArray(requirements)) return undefined;
  return requirements.map((requirement) => isRecord(requirement) ? requirement.evidence : undefined);
}

function candidateFile(candidateDirectory: string, caseId: string): string | undefined {
  const candidates = [
    join(candidateDirectory, `${caseId}.json`),
    join(candidateDirectory, caseId, 'output.json'),
    join(candidateDirectory, caseId, 'candidate.json'),
  ];
  return candidates.find((path) => existsSync(path));
}

function readCandidate(path: string): { value?: unknown; error?: string } {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    if (isRecord(parsed) && isRecord(parsed.output)) {
      return { value: { ...parsed.output, exitCode: parsed.exitCode } };
    }
    return { value: parsed };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'candidate is not readable JSON' };
  }
}

function compareCase(
  caseId: string,
  expected: unknown,
  candidate: { value?: unknown; error?: string },
  counterexample: string,
): CaseReport {
  const expectedRecord = isRecord(expected) ? expected : {};
  const expectedVerdict = typeof expectedRecord.verdict === 'string' ? expectedRecord.verdict : 'invalid';
  const differences: string[] = [];
  let actual: unknown;
  let status: CaseReport['status'] = 'difference';
  if (candidate.error !== undefined || candidate.value === undefined) {
    differences.push(candidate.error ?? 'candidate is missing');
    status = candidate.error === undefined ? 'missing' : 'invalid-candidate';
    actual = undefined;
  } else {
    actual = candidate.value;
  }
  const actualRecord = isRecord(actual) ? actual : {};
  const actualVerdict = typeof actualRecord.verdict === 'string' ? actualRecord.verdict : undefined;
  const exitCodeMatch = actualRecord.exitCode === expectedRecord.exitCode;
  const verdictMatch = actualVerdict === expectedRecord.verdict;
  const expectedRequirements = requirementsOf(expectedRecord);
  const actualRequirements = requirementsOf(actualRecord);
  const requirementsMatch = JSON.stringify(expectedRequirements) === JSON.stringify(actualRequirements);
  const evidenceMatch = JSON.stringify(evidenceOf(expectedRecord)) === JSON.stringify(evidenceOf(actualRecord));
  const versionMatch = actualRecord.version === expectedRecord.version;
  if (!exitCodeMatch) differences.push('exitCode');
  if (!versionMatch) differences.push('version');
  if (!verdictMatch) differences.push('verdict');
  if (!requirementsMatch) differences.push('requirements');
  if (!evidenceMatch) differences.push('evidence');
  if (differences.length === 0) status = 'match';
  const falsePositive = expectedVerdict !== 'pass' && actualVerdict === 'pass';
  const falseNegative = expectedVerdict === 'pass' && actualVerdict !== undefined && actualVerdict !== 'pass';
  const missedUnknown = expectedVerdict === 'unknown' && actualVerdict !== 'unknown';
  const report: CaseReport = {
    caseId,
    status,
    exitCodeMatch,
    verdictMatch,
    requirementsMatch,
    evidenceMatch,
    falsePositive,
    falseNegative,
    missedUnknown,
    differences,
    counterexample,
    expectedVerdict,
  };
  if (actualVerdict !== undefined) report.actualVerdict = actualVerdict;
  return report;
}

function caseIds(casesDirectory: string): string[] {
  return readdirSync(casesDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(casesDirectory, name, 'expected.json')))
    .sort();
}

function unexpectedCandidateIds(candidateDirectory: string, expectedIds: Set<string>): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(candidateDirectory, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      const id = entry.name.slice(0, -'.json'.length);
      if (!expectedIds.has(id)) result.push(id);
    }
    if (entry.isDirectory() && !expectedIds.has(entry.name)) result.push(entry.name);
  }
  return result.sort();
}

export function compareDirectories(casesDirectory: string, candidateDirectory: string): ComparisonReport {
  const ids = caseIds(casesDirectory);
  const reports = ids.map((caseId) => {
    const expected = JSON.parse(readFileSync(join(casesDirectory, caseId, 'expected.json'), 'utf8')) as unknown;
    const path = candidateFile(candidateDirectory, caseId);
    const counterexample = `${basename(casesDirectory)}/${caseId}`;
    if (path === undefined) {
      return compareCase(caseId, expected, {}, counterexample);
    }
    return compareCase(caseId, expected, readCandidate(path), counterexample);
  });
  const summary = {
    total: reports.length,
    matches: reports.filter((report) => report.status === 'match').length,
    differences: reports.filter((report) => report.status !== 'match').length,
    falsePositives: reports.filter((report) => report.falsePositive).length,
    falseNegatives: reports.filter((report) => report.falseNegative).length,
    missedUnknowns: reports.filter((report) => report.missedUnknown).length,
    evidenceMismatches: reports.filter((report) => !report.evidenceMatch).length,
    missingCandidates: reports.filter((report) => report.status === 'missing').length,
    invalidCandidates: reports.filter((report) => report.status === 'invalid-candidate').length,
  };
  return {
    version: 1,
    definitions: {
      falsePositive: 'expected non-pass and candidate pass',
      falseNegative: 'expected pass and candidate non-pass',
      missedUnknown: 'expected unknown and candidate not unknown',
      evidenceMatch: 'exact requirement evidence ids and sequence order',
    },
    cases: reports,
    unexpectedCandidates: unexpectedCandidateIds(candidateDirectory, new Set(ids)),
    summary,
  };
}

function main(args: string[]): number {
  let cases = 'cases';
  let candidate = 'candidate-output';
  let report = 'comparison.json';
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const value = args[index + 1];
    if (argument === '--cases' && value !== undefined) {
      cases = value;
      index += 1;
    } else if (argument === '--candidate' && value !== undefined) {
      candidate = value;
      index += 1;
    } else if (argument === '--report' && value !== undefined) {
      report = value;
      index += 1;
    } else {
      process.stderr.write('usage: node dist/compare.js --cases <dir> --candidate <dir> --report <file>\n');
      return 2;
    }
  }
  try {
    const result = compareDirectories(resolve(cases), resolve(candidate));
    writeFileSync(resolve(report), `${JSON.stringify(result, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify(result.summary)}\n`);
    return result.summary.differences === 0 && result.unexpectedCandidates.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : 'comparison failed'}\n`);
    return 2;
  }
}

const invoked = process.argv[1];
if (invoked !== undefined && import.meta.url === pathToFileURL(invoked).href) process.exitCode = main(process.argv.slice(2));
