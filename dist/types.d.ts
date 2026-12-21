export declare const STAGES: readonly ['static', 'export', 'install', 'launch', 'smoke', 'signature', 'tests'];
export type Stage = (typeof STAGES)[number];
export type ObserveResult = 'pass' | 'fail' | 'unknown';
export type FinishResult = 'completed' | 'blocked' | 'cancelled';
export type Verdict = 'pass' | 'fail' | 'unknown' | 'invalid';
export type ExitCode = 0 | 1 | 2 | 3;
export interface Requirement {
    id: string;
    artifact: string;
    stages: Stage[];
}
export interface Scenario {
    version: 1;
    task: string;
    workspace: string;
    requirements: Requirement[];
    profile?: 'core@1';
}
export interface EventBase {
    seq: number;
    id: string;
    task: string;
    workspace: string;
}
export interface ObserveEvent extends EventBase {
    type: 'observe';
    artifact: string;
    revision: string;
    stage: Stage;
    result: ObserveResult;
}
export interface ChangeEvent extends EventBase {
    type: 'change';
    artifact: string;
    revision: string;
}
export interface ClaimEvent extends EventBase {
    type: 'claim';
    artifact: string;
    revision: string;
    stage: Stage;
    result: ObserveResult;
}
export interface FinishEvent extends EventBase {
    type: 'finish';
    result: FinishResult;
}
export type Event = ObserveEvent | ChangeEvent | ClaimEvent | FinishEvent;
export interface ValidatedInput {
    scenario: Scenario;
    events: Event[];
    gap: boolean;
}
export interface RequirementOutput {
    id: string;
    verdict: Exclude<Verdict, 'invalid'>;
    evidence: string[];
}
export interface ValidOutput {
    version: 1;
    verdict: Exclude<Verdict, 'invalid'>;
    requirements: RequirementOutput[];
    diagnostics?: string[];
}
export interface InvalidOutput {
    version: 1;
    verdict: 'invalid';
    error: string;
}
export type CheckOutput = ValidOutput | InvalidOutput;
export interface CheckResult {
    output: CheckOutput;
    exitCode: ExitCode;
}
