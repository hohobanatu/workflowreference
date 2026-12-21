# Hand-labeled corpus

The original 105 cases were authored before the reference reducer and are preserved unchanged. Thirteen `core@1` protocol cases are indexed separately in `core-profile-index.json`, for 118 cases total. Each directory contains `scenario.json`, `trace.jsonl`, and `expected.json`; `index.json` and `core-profile-index.json` are convenience indexes. The expected files are labels, not output from the reducer. See `errata/core@1.v1.md` for the strict profile boundary.

The labels were derived by applying the contract directly to each event stream:

- A current revision comes from the first observation of an artifact, or from the latest `change`; a `change` clears that artifact's earlier observations even when the revision string is unchanged.
- Only observations in the scenario's exact task and workspace and at the current revision are candidates. The last candidate for each required stage supplies one evidence id. Evidence is sorted by `seq`, not by stage order.
- A required `fail` makes that requirement fail. Missing evidence, an explicit `unknown`, or a sequence gap makes it unknown unless a failure takes precedence. Unlisted stages and artifacts are optional and do not contribute evidence.
- A completed finish is required for a top-level pass. `blocked`, `cancelled`, and missing finishes produce unknown unless a requirement or a post-finish change/observation produces fail. Claims never supply evidence or change a verdict.
- Sequence gaps are valid input but incomplete coverage. The gap flag is global, so it makes requirement and top-level verdicts unknown unless fail takes precedence. Empty traces are valid but incomplete.
- A second finish for the same task/workspace pair is invalid input, including when that pair is not the scenario pair. A later change or observation in the scenario pair is instead a semantic top-level failure.
- Invalid cases use `"error": "*"` as a wildcard because error text is intentionally not part of the interoperability contract.

The corpus includes pass, confirmed failure, unknown, and invalid inputs; interleaved tasks/workspaces; stale and restored revisions; superseded and conflicting outcomes; actor claims; optional signature observations; duplicate ids; repeated finishes; gaps; cancellation; late changes; empty and malformed input; paths containing spaces and Romanian Unicode; and the keys `constructor` and `__proto__`.

No case name is read by the reducer or by the comparison logic. The fixtures contain no credentials or production data.
