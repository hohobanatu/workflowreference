export interface GeneratorBounds {
    minCases: number;
    maxCases: number;
    maxRequirements: number;
    maxEvents: number;
    maxArtifactComponents: number;
}
export declare const generatorBounds: GeneratorBounds;
export declare function generate(seed: number, count: number, outputDirectory: string): void;
