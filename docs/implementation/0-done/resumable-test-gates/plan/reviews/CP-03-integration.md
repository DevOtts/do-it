checkpoint: CP-03
round: 1
verdict: PASS (no HIGH, no MEDIUM; 4 LOW, 1 of them a flake to fix before release)
tree: <do-it>/.worktrees/rtg-13int, branch rtg/1.3-int @fd9a281
reviewer: independent (built none of this code). Experiments ran in scratch repos built from fixtures (nothing under the tree was edited; the evidence files the catalog suite rewrites were restored with `git checkout`).

## Run results (fd9a281, every run wrapped in `do-it gate queue --label cp03`, [REAL] env sourced)

| suite | tests | pass | fail | skipped |
|---|---|---|---|---|
| core/gates/tests/jest | 24 | 24 | 0 | 0 |
| core/gates/tests/pytest | 19 | 19 | 0 | 0 |
| core/gates/tests/vitest | 25 | 25 | 0 | 0 |
| core/spine/test/g1 | 34 | 34 | 0 | 0 |
| core/spine/test/g2 | 36 | 36 | 0 | 0 |
| core/spine/test/g3 | 33 | 33 | 0 | 0 |
| core/spine/test/g4 | 38 | 38 | 0 | 0 |
| core/spine/test/s2 | 112 | 111 | 0 | 1 (T-S1-06, needs `DO_IT_PILOT_DOIT` = a consumer `.do-it/`; the sourced env points at the do-it repo itself, so it skipped, labelled IMPLEMENTED-NOT-VERIFIED) |
| tests/catalog | 34 | 34 | 0 | 0 |

Run per directory (each in its own process), T-V1-18 and T-V2-16 both passed; the T-V1-18 ENOENT did not recur (see F-1: it needs a concurrent gate run).
Another reviewer (cp04) shared the queue; runs were serialised, none stacked.

## CP-02 round 2: F-1 closed
Real jest 29.7, `gate run --runner jest`. Specs: `const p='./v1'; jest.requireActual(p)`; `require.call(null,'./v3')`; `fs.promises.readFile(__dirname+'/v4.js')`; `createRequire(__filename)('./v6')`; `const mod = require; mod('./v5')`; `eval('require')('./v2')`; plus a literal-require control. Run 1 FRESH 7/7; edit every dependency; run 2: `[FAIL push: 6 of 7 files FAIL ... 7 ran now · 0 reused]`. All six reviewer forms rerun and fail; nothing reused. Closed.

## Findings

| ID | Sev | Where | What is wrong |
|---|---|---|---|
| F-1 | LOW (flake, fix before release) | `core/spine/test/g2/gate-real.test.mjs:134` (T-V1-18 sets `DO_IT_GATE_KEEP_RUN_DIR`), `core/spine/src/gate-run.mjs:236-264,373` | Sweep race is test-only (hypothesis a), see below. T-V1-18 keeps its run dir after the child exits and then reads it; a concurrent real `gate run` from another test file in the same `os.tmpdir()` sweeps it (owner pid is dead, so removal is correct). Fix: give T-V1-18 (and any KEEP_RUN_DIR user) its own `TMPDIR` so `gateRunSweep` cannot see it. Product code is right. |
| F-2 | LOW | `core/spine/src/gate-train.mjs:~395-425` (`gateTrainCheckTree`) | `--check-tree` does not compare the record with the current settings. Probe: declared gate (`node -e process.exit(1)`), real `gate train` = TRAIN_FAILED; then hand-edit `gate-train.json` to the skip line and the two board rows to DONE with evidence `runs/<id>/gate-train.json`: `--check-tree HEAD` exits 0 `TRAIN_SKIPPED`. It also passes (honestly) when a gate was declared after a legitimate skip. The same hand edit can forge a pass line, so this is the existing "files agree" integrity level, not a new hole, and `gate train --set gates.on_train_complete=` is refused (`SETTINGS_INVALID`). Cheap close: in check-tree, a `skip` record while `gatesStage(values,'on_train_complete').declared` is TRAIN_RECORD_MISMATCH. Not blocking. |
| F-3 | LOW | `core/spine/src/gate-run.mjs:419-440` (A27) | When `select` prints nothing, no runner starts and the runner command is never validated. `gate run --runner vitest -- test/nonexistent` (a garbage command) after a full PASS prints `[COMPOSED edit: 8/8 files PASS · 8 reused ... · 0 ran now]` exit 0, whereas jest would say `runner did not start`. The line is honest (0 ran now, reused rows are real PASS rows on the same keys) so no false PASS; note it in A27. |
| F-4 | LOW | T-Q1-10 `core/spine/test/g3/q1-admission.test.mjs:294-336` | The marker scan of the real queue (b) only sees an entry that is still there, and tickets are removed on release (the real queue keeps only `seq`), so a transient leak would pass. The proof that carries the weight is (a): the queue root derives from HOME and the sandbox queue exists. Accept as written (see readings). |

## Sweep race (task 4): hypothesis (a), test-only. Not a product bug.
- Code read: owner pid and `pid_start` are written with `gateProcStart(process.pid)` (`gate-run.mjs:375,379`) and compared with `gateProcStart(owner.pid)` (`:256`): same function, same `ps -o lstart=` format. `spine.json` is written after `mkdir`, and a dir with no readable `spine.json` or no owner is kept (`:245-247`), so the mkdir-to-write window is safe. A failed `ps` yields null and keeps the dir. Pid reuse needs the owner to be dead first.
- Experiment A (two concurrent real `gate run`s, real jest, two temp repos): run A holds one 25 s test (its run dir `do-it-gate-g-...-ba13` listed live at t=8 s); four B runs (each a new commit, so each really ran and swept) started during it. Every B reported `swept=0`; A finished `[FRESH push: 1/1 files PASS]`. A live run's dir is never removed.
- Experiment B (hypothesis a): `DO_IT_GATE_KEEP_RUN_DIR=1 gate run` exits and leaves `do-it-gate-g-...-36d1`; the next ordinary `gate run` reports `swept=1` and the dir is gone. That is T-V1-18's mechanism: another test file's gate run sweeps its kept dir.
- Conclusion: (a). Severity of the product is none; the flake is F-1.

## Readings judged

| Reading | Verdict | Reason |
|---|---|---|
| T-V2-16 pollution through the shared `os` object | Accept | Since A17 any fs use makes a spec WIDE, so the old temp-file channel can no longer hide behind reuse; a shared core-module object is a channel the closure scan cannot see, which is what the case must prove. Step 2 asserts `29 reused`, step 3 the nightly run FAILs `b-victim` and `gate results` shows `UNSTABLE_UNDER_REUSE`, step 5 passes after revert. Order-dependent on alphabetical file order and `--runInBand`, both set by the fixture. |
| cp03-r3/-r4/-r5/-stopgate counts 10 to 11 | Accept | Diff of a201da2 is count-only (10 to 11, "0 of 11 closed", "11 OPEN rows"), exactly the one added `gate-train` row of the feature preset; no assertion was loosened. |
| T-A2-09 `13 - nonGuard`, nonGuard 5..8 | Accept | The size is asserted exactly against the measured count from the killed run's own finish rows (guard always re-listed, `decideCalls` 1, a fresh PASS row per listed file, every finished file not re-run). The 5..8 window only bounds how far the kill landed. Not a free parameter. |
| T-Q1-10 isolation proof | Accept with F-4 | See F-4; the second test (planted marker, misconfigured path) keeps it live. |
| A23 train exit ruling (NOT_PASSED, RECORD_MISMATCH exit 1; exit 3 only for cannot-proceed-yet) | Accept | Matches T-S2-11/12 and the law: any non-zero `--check-tree` means do not ship. Probe: before train, TRAIN_NOT_PASSED exit 1. |
| A24 no-gate train fallback | Accept | The skip path is taken only when `gatesStage(...).declared` is false (`gate-train.mjs:306`), which is a string-length test on the merged settings; `--set gates.on_train_complete=` is `SETTINGS_INVALID`, so a declared gate cannot be turned off from the command line. The declared path keeps the strict `gateTrainTarget` and PD7 detection (T-S2-05d/e: TRAIN_NO_BRANCH, TRAIN_INCOMPLETE exit 3). Residue: F-2 (file edits, same level as a forged pass). |
| vitest empty select to no runner plus all_reused report | Accept | Verdict `[COMPOSED edit: 8/8 files PASS · 8 reused from 1 run · 0 ran now · 0 skipped]` is honest. Probes: zero test files (all deleted) is `[FAIL edit: 0 test files listed]`; a failing file is never reused as PASS (reran each time, FAIL, then revert reuses 8); a new failing untracked file FAILs with 7 reused. A failed or unreadable select runs unfiltered. See F-3. |
| pytest memoisation, keys byte-identical | Accept (reproduced) | I ran old (`a989964~1`) and new adapters through `py-driver.py` on 200 test files of the pytest pilot (git archive copy): `keys` output sha256 `c491ce0d...` and `closure` output `21def995...` identical for both; 101.5 s to 7.3 s. The diff memoises only per-module edges keyed by the module path (they depend on the module text and directory) and member hashes per `build_keys` call, and `start`/conftest filtering still runs after the memo. |

## Governance probes (own, real runners)
1. No false PASS, honest line. Real jest: `-t nomatch` gives `[FAIL push: 0 files PASS (all 7 skipped)]`; `--testPathPattern f1` does not narrow the verdict (all 7 ran, `7/7 PASS`); `--bail` after a failing file gives `8 of 8 files FAIL (... no result ...)` (unrun files fail closed) and the rerun reruns the failed file and the unrun ones; decide unavailable gives `[FAIL push: 0 test files listed]` and `reuse unavailable: decide failed`. Dirty trees carry the `for WORKING TREE (dirty)` suffix.
2. Stale reuse. The six F-1 forms (above); vitest edit-fail-revert cycle (reuse only after revert, on the original key); pytest 55-form dynamic matrix is in the suite and passed.
3. Train cannot be forged through the CLI: `--set` empty is refused; `--check-tree` before any train is TRAIN_NOT_PASSED; hand-editing both the record and the board is the only route (F-2).

## Not reviewed in depth
Linux paths in queue/ps handling, vitest on a `jsdom` project (A28), the pilot-board [REAL] T-S1-06 (needs a consumer `.do-it/`).
