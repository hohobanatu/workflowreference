# Minimal mutant counterexamples

Each directory is named for one deliberately faulty reducer in `test/mutants.mjs`. It contains the shortest frozen case (by nonblank trace-line count, then case id) that distinguishes that mutant from the expected result, plus the mutant's actual output and the source case id.

Replay one example after building:

```sh
node dist/cli.js check --scenario counterexamples/first-observation-wins/scenario.json --trace counterexamples/first-observation-wins/trace.jsonl
```

The reference CLI should produce the verdict and exit code in `expected.json`; `actual.json` records the faulty local reducer's result. These are synthetic inputs only. `mutation-results.json` lists all catching cases and any survivors; there are no survivors in the verified run.
