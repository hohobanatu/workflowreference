import { type ValidatedInput } from './types.js';
export declare class InputError extends Error {
    readonly name = "InputError";
}
export declare function isCanonicalArtifact(value: unknown): value is string;
export declare function validateInputs(scenarioText: string, traceText: string): ValidatedInput;
