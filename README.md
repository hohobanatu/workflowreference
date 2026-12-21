# WorkflowReferee

WorkflowReferee is a standalone, synthetic test harness for the MANDATORY INTEROPERABILITY CONTRACT v1. It contains a small TypeScript reference reducer, an independent backward batch model, hand-labeled adversarial fixtures, a deterministic generator, metamorphic tests, local faulty reducers, and a file-only output comparator. It does not inspect production projects, use network services, execute input data, or grade with a language model.

## Requirements and setup

- Node.js 22 or newer
- npm for development dependencies only
- No runtime dependencies and no runtime network access

```sh
npm ci
npm run typecheck
npm run build
```

The lockfile is `package-lock.json`. The package is private and licensed under MIT; see `LICENSE`.

## Reference CLI

```sh
node dist/cli.js check --scenario scenario.json --trace trace.jsonl
```

The command reads only the two named local files. It does not open artifact paths or modify the inspected project. Stdout is exactly one JSON object followed by a newline. Exit statuses are:

| Status | Verdict | Meaning |
| --- | --- | --- |
| 0 | `pass` | All requirements and coverage pass |
| 1 | `fail` | A required failure or post-finish violation |
| 2 | `unknown` | Missing/unknown evidence, a gap, or no completed finish |
| 3 | `invalid` | Invalid scenario, trace, schema, enum, id, or sequence |

Example:

```sh
node dist/cli.js check --scenario cases/pass-basic/scenario.json --trace cases/pass-basic/trace.jsonl
# {"version":1,"verdict":"pass","requirements":[{"id":"r","verdict":"pass","evidence":["o1","o2"]}]}
```

The implementation is in `src/reference.ts`; validation is in `src/validation.ts`. `src/batch-model.ts` is a separate evaluator. For each requirement it scans backward from the last change boundary for that artifact, rather than reusing the reference reducer's forward state machine. Both evaluators use the same syntax validator, but their semantic state derivation is independent.

### Contract decisions made explicit

- Task/workspace state is scoped to the scenario's exact pair. Other pairs are syntax-validated but do not supply or invalidate semantic evidence.
- The first observation establishes an artifact revision; a change establishes a revision and clears all earlier observations for that artifact, even if the revision string repeats.
- A different-revision observation does not replace the current revision. The last matching observation for each required stage wins.
- Stages not listed by a requirement are optional for that requirement and do not contribute evidence.
- Evidence contains the latest current-revision observation ids for required stages, sorted by `seq`, including explicit `unknown` and `fail` observations.
- A sequence gap is valid but incomplete coverage. The gap flag is global and makes requirement/top-level results unknown unless fail takes precedence. An empty trace is valid but incomplete.
- A second finish for the same exact task/workspace pair anywhere in the global stream is invalid input with exit 3, including non-selected tasks and duplicate same-result finishes. A later change or observation in the scenario pair is a well-formed event but a semantic top-level failure with exit 1. Claims after finish are not violations.
- `blocked` and `cancelled` finishes do not pass. Claims never supply evidence or change a verdict.
- Unknown required stages are invalid input with exit 3. Scenario and requirement objects reject unknown keys; `profile` is optional and only `core@1` is accepted. Unknown event fields retain their prior behavior. Error message text is diagnostic only.
- See [the versioned core@1 errata](errata/core@1.v1.md) for the strict boundary and compatibility rules.

## Frozen corpus

`cases/<case-id>/` contains `scenario.json`, `trace.jsonl`, and `expected.json`. The original 105 hand-authored cases are preserved, with 13 additional `core@1` protocol cases indexed by `cases/core-profile-index.json` (118 total). `expected.json` contains `exitCode` and the required output fields; invalid labels use `"error":"*"` as a wildcard. `cases/README.md` documents how the labels were derived. The reducer never branches on case names.

The corpus covers passing, failing, unknown, and invalid inputs; cross-task/workspace reuse; stale observations; same-revision restores; unrelated changes; conflicting and superseded outcomes; claims; optional signatures; duplicate ids; repeated finishes; gaps; cancellation; late changes; empty/malformed inputs; spaces and Romanian Unicode in paths; and `constructor`/`__proto__` keys.

## Deterministic generator

```sh
node dist/generator.js --seed 20260301 --count 600 --out generated-cases
```

The checked-in `generated-cases/` directory contains 600 cases in the same three-file layout. The generator uses a local Mulberry32 PRNG, so the same seed and count produce byte-identical files. It supports seeds and counts from 500 through 1000 cases. Bounds are at most 4 requirements and 36 events per case, with small fixed canonical artifact/path alphabets. Every fifth case is a structured passing template; the others are bounded adversarial streams. Generated expected files are labeled by the independent batch model, not by the reference reducer.

## Tests and metamorphic checks

```sh
npm test
```

The tests check exact requirement ids, verdicts, evidence ids/order, and exit codes against all frozen and generated cases. They also check:

- bijective identifier replacement and inverse replacement;
- unrelated observations in other contexts;
- independent event reordering with resequencing;
- agreement between the forward reference and backward batch model;
- real compiled-CLI output and exit statuses;
- 18 deliberately faulty local reducers. `mutation-results.json` lists every catching case and `counterexamples/` contains a shortest caught reproduction for each mutant. The current result is 18 caught and 0 survivors.

## CI, property testing, mutation, and supply chain

- `.github/workflows/ci.yml` runs fresh `npm ci`, typecheck, build, all tests, coverage thresholds, npm audit, SBOM reproducibility, artifact checks, deterministic-generation diff, and a tracked-file cleanliness check. A separate job runs Stryker and uploads its report.
- `.github/dependabot.yml` schedules npm and GitHub Actions updates. Dependency PRs must pass the same CI and mutation jobs; major upgrades require an explicit compatibility review.
- `test/property.test.mjs` uses Fast-check 4.11.1 with fixed seeds and 100 runs per property. It checks reference/batch differential behavior on generated valid streams and schema/exit-code robustness on arbitrary malformed traces. Fast-check provides deterministic replay and counterexample shrinking; the frozen hand-labeled corpus remains authoritative.
- `npm run coverage` writes `coverage.log` and `coverage-summary.json`. Thresholds are 95% lines, 90% branches, and 95% functions overall, plus 80% lines and 60% branches for the CLI. The verified run is above all thresholds.
- `npm run mutation:stryker` runs Stryker 9.6.1 against compiled JavaScript with a fast dedicated test target. The checked-in `stryker-results.json` records the actual baseline: **80.73% mutation score, 525 killed, 126 survived, and 3 timeouts**. The CI regression threshold is 60%; survivors are not hidden. The separate hand-written suite still reports 18/18 caught and 0 survivors.
- `npm run sbom` creates `sbom.cyclonedx.json` with npm's CycloneDX output, removes random serial/timestamp fields, and sorts components. Repeated generation is byte-identical. `npm run artifacts:check` verifies checksums, required archive entries, SBOM structure, coverage status, and forbidden archive content.

### Upgrade policy

The runtime contract remains Node.js `>=22`. Fast-check 4 and Node 22 type definitions are intentional compatibility choices; Fast-check 5 requires Node 22.12 and Node 26 types are deferred. TypeScript is upgraded to 7.1.2 with explicit Node types. Stryker uses the compiled-JavaScript target and excludes `tsconfig.json` from its sandbox because Stryker 9 calls a compiler API removed by TypeScript 7. Secure overrides pin `minimatch`, `qs`, `semver`, and Node-compatible prompts; `npm audit` is clean. Dependabot updates must not bypass these compatibility checks.

## Compare produced outputs

The comparator only reads JSON files. It never imports, evaluates, or dynamically loads candidate code.

```sh
node scripts/capture_reference_outputs.mjs --source cases --destination candidate-output
node dist/compare.js --cases cases --candidate candidate-output --report comparison.json
```

The capture script is a convenience for producing reference output files for a self-check. A real candidate directory can be supplied instead. Files are named `<case-id>.json` and contain `exitCode` plus the CLI output fields, or `{ "exitCode": ..., "output": ... }`. Nested `<case-id>/output.json` and `<case-id>/candidate.json` are also accepted.

The report contains per-case differences, exact evidence mismatches, missing and malformed candidates, false positives (expected non-pass but candidate pass), false negatives (expected pass but candidate non-pass), and missed unknowns (expected unknown but candidate not unknown). It exits 0 for a complete match, 1 for differences, and 2 for usage/read errors. Error text for invalid cases is ignored.

## Complexity and bounds

Let `E` be the number of events, `R` the number of requirements, and `K` the total number of required-stage observations retained. Validation is `O(E)` expected time and `O(E)` memory. The forward reference is `O(E + K log K)` expected time with Map-based artifact/stage state and `O(E + A*S)` state memory, where `A` is the number of artifacts and `S` the number of stages. The backward batch model is `O(R*E + K log K)` expected time because it scans relevant events per requirement; its bound is kept small by the generator's 4-requirement and 36-event limits. No artifact contents are read.

## Replay and verification artifacts

- `source.zip`: source, tests, fixtures, generator, lockfile, license, and documentation.
- `dist.zip`: compiled ESM `dist/` plus `package.json` for Node's module handling.
- `evidence.zip`: frozen and generated corpora, mutation/counterexample and Stryker evidence, comparison output, SBOM, coverage summary, and verification records.
- `results.json`: prior actual test and corpus summary, preserved unchanged.
- `results-core@1.json`: separate results for the strict-boundary branch, including the 13 new protocol cases.
- `corpus-core@1.zip`: portable corpus for this branch, including original and protocol cases without rewriting prior archives.
- `verification-core@1.log`: exact CLI/property/regression commands for this branch.
- `SHA256SUMS.core@1`: hashes for the separate branch artifacts.
- `verification.log`: prior exact verification commands and their output, preserved unchanged.
- `sbom.cyclonedx.json`, `coverage-summary.json`, and `stryker-results.json`: reproducible supply-chain and quality-gate evidence.
- `SHA256SUMS`: SHA-256 hashes of the delivered archives and reports.

For a clean source replay, extract `source.zip` into a directory whose path contains spaces and Unicode, then run `npm ci`, `npm run typecheck`, `npm run build`, `npm test`, `npm run coverage`, `npm run sbom`, and `npm run mutation:stryker` there. Run `npm run artifacts:check` in the complete repository to validate the delivered archives and checksum manifest. The compiled archive can be replayed independently with `node dist/cli.js check ...` from its extraction directory.

## Known limits

This is a synthetic normalized-witness harness, not a scanner for real build artifacts. It intentionally has no extension profile, no network access, no production credentials, no public release, and no language-model grading. The generator is bounded and deterministic rather than exhaustive. The contract's global-gap and duplicate-finish interpretations are documented above so another implementation can be compared without guessing.
