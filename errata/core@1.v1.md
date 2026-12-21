# Errata: core@1, version 1

This errata clarifies the strict `core@1` protocol boundary. It does not rewrite the original 105 hand-labeled fixtures or the prior `results.json` artifact. Thirteen protocol cases are added under `cases/` and indexed by `cases/core-profile-index.json`.

## Scenario and requirement keys

The scenario object accepts only `version`, `task`, `workspace`, `requirements`, and the optional `profile` key. The only accepted profile value is `core@1`; `profile: "lifecycle"` and every other profile value are invalid input with exit status 3. Unknown scenario keys are invalid with exit status 3.

Each requirement object accepts only `id`, `artifact`, and `stages`; unknown requirement keys are also invalid with exit status 3. Scenarios without a `profile` key remain valid and have the same result as the paired `profile: "core@1"` positive control. Unknown event fields retain their prior behavior; this errata changes the scenario/requirement boundary, not the event schema.

## Required stages

A required stage must be one of `static`, `export`, `install`, `launch`, `smoke`, `signature`, or `tests`. An unknown required stage, including `lifecycle`, is invalid input with exit status 3. This is a schema error, not an unknown-evidence verdict.

## Finish and post-finish protocol

At most one `finish` event is allowed for each exact `(task, workspace)` pair in the entire global event stream. A duplicate finish is invalid with exit status 3 even when:

- the pair is not the scenario's selected task/workspace;
- both finishes have the same result; or
- all required stages passed before the finishes.

This validation happens before semantic evaluation. By contrast, a well-formed `observe` or `change` after a finish in the selected pair is not invalid input. It causes a top-level `fail` verdict with exit status 1; events from other task/workspace pairs remain semantically ignored.

## Compatibility and artifacts

The original corpus and `results.json` remain intact. New protocol expectations, property tests, and the separate `results-core@1.json` artifact describe this errata. `corpus-core@1.zip` is the portable corpus for this branch; prior archives are not rewritten.
