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
export declare function compareDirectories(casesDirectory: string, candidateDirectory: string): ComparisonReport;
export {};
