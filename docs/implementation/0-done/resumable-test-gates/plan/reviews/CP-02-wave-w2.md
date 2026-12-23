checkpoint: CP-02
round: 1
verdict: FAIL
tree: <do-it>/.worktrees/rtg-w2fix, branch fix/w2-a1-decide @ 3c90f87
reviewer: independent (built none of this code); experiments ran in a temp copy of `core/`, deleted afterwards

Why FAIL: one MEDIUM (F-1, a stale-reuse hole in the jest closure scan: a dependency edit is not seen, so a stale PASS is reused). Everything else passes or is LOW.

## Run results (3c90f87, every run wrapped in `do-it gate queue --label cp02`, [REAL] env set)

| suite | tests | pass | fail | skipped |
|---|---|---|---|---|
| core/spine/test/g1 (L1, F1) | 32 | 32 | 0 | 0 |
| core/spine/test/g2 (V1 + V2 + [REAL] T-V1-16/17/18, T-V2-16) | 36 | 36 | 0 | 0 |
| core/spine/test/g3 (Q1 + Q2, incl. [REAL] T-Q2-10, T-Q2-15) | 32 | 32 | 0 | 0 |
| core/spine/test/g4 (S1) | 17 | 17 | 0 | 0 |
| core/gates/tests (A1, stand-in decide) | 21 | 21 | 0 | 0 |
| core/gates/tests with `A1_DECIDE_ENTRY` = real `gate decide` | 21 | 21 | 0 | 0 |
| tests/catalog/*.test.mjs | 34 | 34 | 0 | 0 |

Also: `node scripts/sync-mirror.mjs --check` prints `mirror ok`; the committed bundle equals the rebuilt one (tests rebuild it on import; `git status` stayed clean for `core/`).
Side effect: the catalog run rewrites the tracked `tests/plugin/evidence/dependency-resolution.json` (host_version, companions list). I restored it with `git checkout` so the tree is as found (F-4).
Env note: the queue held the first run ~100 s waiting for `memory pressure normal (now warn)`; the runs then went through in order. No stacked runs.

## Findings

| ID | Sev | Rule / case | What is wrong | Reproducer |
|---|---|---|---|---|
| F-1 | MEDIUM | G-7 spirit, PRD-3 D10 ("anything it cannot see fails toward WIDE"), T-A1-06 | The closure scan is regex-only (`closure.cjs:12-19`, `extractSpecifiers`). It sees `require('lit')`, `import`, `import()`, `jest.mock/requireActual('lit')`, `require(variable)` (counted dynamic, so WIDE) and `module.require('lit')`. It does NOT see: an aliased `require` (`const mod = require; mod('./v5')`, `eval('require')`), `require.call(null,'./v3')`, `createRequire(__filename)('./v6')`, `jest.requireActual(variable)` / `jest.mock(variable)` (DYNAMIC_RE only matches `require` and `import`). All of these end `unresolved 0`, class NARROW, closure = the spec alone. Async file reads (`fs.promises.readFile`, `readFile`, `createReadStream`) are not in the §4.6 WIDE list (`readFileSync\|readdirSync\|glob\|execSync\|...`), so a spec that reads a file that way is NARROW too. Result: edit the dependency, rerun, and the gate composes a PASS from the old row: `[COMPOSED push: 7/7 files PASS · 5 reused ...]` exit 0, for a test that fails when it runs. | Temp jest repo, real jest 29.7, `gate run --runner jest -- jest --ci --runInBand`. Specs: `const p='./v1'; expect(jest.requireActual(p)).toBe(1)`; `expect(require.call(null,'./v3')).toBe(1)`; `await require('fs').promises.readFile(__dirname+'/v4.js')`; `createRequire(__filename)('./v6')`; `const mod = require; mod('./v5')`; `eval('require')('./v4')`. Run once (all PASS), set the target to `module.exports = 2`, rerun: reused PASS, nothing fails. Control forms (`module.require('./v2')`, `readFileSync`, `execSync`, `require(variable)`) are caught. Fix: count any `\brequire\b` / `createRequire` / `import.meta` / `jest.(requireActual\|requireMock\|mock\|doMock)(non-literal)` that is not the literal call form as `dynamic` (WIDE); widen the WIDE regex to `readFile\b\|readdir\b\|createReadStream\|fs\.promises\|existsSync\|statSync`; add rows to T-A1-06. If §4.6 is meant to stay frozen, record the async-read gap as an owner-accepted limit instead. |
| F-2 | LOW | G-11, PRD-4 D20, builder-documented open issue (Q2.md) | A detached grandchild whose parent exits inside the first ~250 ms escapes the queue's tracking and survives: `gate queue -- node -e "spawn('sleep',['97531'],{detached:true,stdio:'ignore'}).unref()"` printed `cleaned: 0` and `sleep 97531` was still alive (I killed it). G-11 reads unconditional ("descendants by PID"). The builder disclosed it; real jest workers stay in the gate's group, and T-Q2-03 passes. Record it as an accepted reading of G-11, or add a one-line note in `gate-queue.mjs` and CONTRACT. | the command above |
| F-3 | LOW | CONTRACT §11 | The W2 amendments live only in builder reports, not in CONTRACT.md (`grep AM-V1\|KEEP_RUN_DIR docs/` finds nothing): AM-V1-a..g, A1 notes 1-6, Q2 notes 1-8, and the decide reading below. `DO_IT_GATE_DECIDE` (set unconditionally by `gate-run.mjs:360`) and `DO_IT_GATE_KEEP_RUN_DIR` are not named in A11. Fold them before release or the next reviewer has no law to read them against. | n/a |
| F-4 | LOW | hygiene | `tests/catalog` rewrites a tracked evidence file (`tests/plugin/evidence/dependency-resolution.json`) on every run, so a clean tree turns dirty after the suite. | `git status` after the catalog run |
| F-5 | LOW (reading) | G-2, T-V1-05 | A file whose tests are all `test.skip` / `test.todo` is `SKIPPED`, not a failure: `[COMPOSED push: 9/10 files PASS · 9 reused ... · 1 ran now · 1 skipped ...]`, exit 0. The line is honest (9/10, "1 skipped") and doc 03's example has the same shape, so this is the contract as written. It still means one self-skipped suite never blocks a gate. Crashed, empty (`describe` only), syntax-error and `throw` suites are all FAIL and are never reused (probed). Accept; owner may want a `gates.skipped_fail` option later. | probe: add `src/sk.spec.js` with `test.skip(...)`, run |
| F-6 | LOW | T-V1-18 | Run 3 of T-V1-18 builds its expected WIDE set from the same `decision.json` it is checking (`d3.files.filter(class==='WIDE')`), so a decide that over-classifies files WIDE would still pass. Pin the expected WIDE files (s08, s28 for jest-30). | `core/spine/test/g2/gate-real.test.mjs:176-181` |

## Governance probes (my own, temp copy, real jest 29.7 through the A1 adapter and the real `gate decide`)

| Rule | Experiment | Result |
|---|---|---|
| G-1 / G-2 no false PASS | add a `throw` at require time, an empty `describe`, `test.skip`, `test.todo`, a `setTimeout` that throws after the test, an unhandled `Promise.reject`, an open `setInterval`; run twice; also with `--forceExit` | crash and empty = FAIL, never reused on the rerun; the late throw and the unhandled rejection kill the worker, so those files read `no result` and the gate FAILs (fails closed, also under `--forceExit`); skip/todo = SKIPPED (see F-5) |
| G-7 CORE | edit `jest.config.js`, then `package.json`; edit a `setupFilesAfterEnv` file and a custom `testEnvironment` file named in the config | every key changed each time: 9 of 9 ran fresh (FRESH, 0 reused) |
| stale reuse, dep edit | edit `src/lib.js` required by `dep.spec.js` | only the dependent reran, and FAILed; restoring the file reused both rows (correct) |
| stale reuse, closure forms | 14 forms (see F-1) | 8 caught, 6 missed: **F-1** |
| resume after kill | SIGKILL the gate group while a stalled file runs; (a) plain rerun, (b) `--resume`, (c) `--resume` after editing a finished file, (d) `--resume` after a CORE edit, (e) `--resume` where a finished file FAILed in the killed run | (a) FRESH, 9 ran; (b)/(c) only unfinished and edited files ran, rest reused; (d) FRESH 9 ran; (e) the FAILed file reran and was not reused; the FAIL then PASS on one key shows `1 flaky-excluded` as G-3 requires |
| verdict honesty | dirty tree, partial skip, FAIL runs | dirty suffix ` · for WORKING TREE (dirty), not {sha}` present on every dirty run; `reused/ran now/skipped/flaky-excluded` counts match the rows; no bare OK token |
| G-11 | detached fast-exit grandchild | escapes (F-2) |
| compose independence | read `gateVerdictCompose` (`gate-verdict.mjs:322-336`) | a `reuse` decision is re-folded against the store and re-checked against the spine components at compose time, so a tampered `decision.json` or `run-list.json` cannot create a PASS |

## Readings judged

| Reading | Verdict | Reason |
|---|---|---|
| T-V1-18 run 3: NEVER + edited + every WIDE file | Accept | CONTRACT §2.2 puts the tree in every WIDE key, and any edit changes the tree, so WIDE files must rerun. Weak assertion, see F-6. |
| T-V1-10: 16-entry table | Accept | do-it 1.1 shipped `gate escalate`; the frozen plan predates it. Test asserts the 15 named entries and keeps escalate. |
| T-A1-08: s19 owed via the SUSPECT_KILLER solo pass | Accept | CONTRACT §4.5 sends a file killed twice on one key to the D14 solo pass; the real decide writes `decision: solo / suspect-killer` and T-V1-15 proves the solo pass runs it in isolation. The stand-in branch keeps the 12-file form. |
| A1: `--bail` not `--bail=1` | Accept | jest 29.7 ignores `--bail=1` (shows `bail: 0`); CONTRACT text should say `--bail` (fold, F-3). |
| A1: closure sidecar named `sha256(leg:file)` | Accept | A6 does not fix the name; a lookup by file needs a stable name. |
| A1: counts `skipped` = numPendingTests, `pending` = numTodoTests | Accept | matches CONTRACT §2.1 line 34 (pending = jest todo); the PRD D14 wording loses. |
| A1: manifest has no repo_root/resume; repo from `git rev-parse` | Accept | resume is spine business inside decide. |
| Q2 notes 1-8 (ps `stat=` column, label on `enqueued` line, `gateQueueRun` resolves the exit code, `gates.peak_mb` applied in admit, SIGHUP 129, lock-free release after cleanup, lint flags detached/shell) | Accept | each is conservative or format-only; the lint (note 8) is what the 3c90f87 fix satisfies. |
| V1: `DO_IT_GATE_DECIDE` as a JSON argv array | Accept | removes shell parsing; `gate run` sets it unconditionally (`gate-run.mjs:360`), so an inherited value cannot redirect decide for a spine-driven run. Needs an A11 line (F-3). |
| V1: rows mirrored to `{run dir}/rows.jsonl` | Accept | read only when the store is unreadable, holds only this run's own rows, never opens earlier runs (T-V2-03). |
| V1: `DO_IT_GATE_KEEP_RUN_DIR` | Accept | test-only; also disables the sweep. Add to A11 (F-3). |
| decide uses the adapter-reported runner argv | Accept | the runner line is a per-run fact; `gateKeyFor` takes it as an entry input. An adapter can only change its own key, and the spine still recomputes gate/core/installed/env/platform and checks them against `run_start`. `process.argv.slice(2)` carries no absolute binary path, so G-8 holds. |
| 3c90f87 `gateQueueShellArgv` | Accept | behaviour identical (`['/bin/sh','-c',cmd]`), moved into the one module the entry lint allows; T-Q2-11 passes. |

## Not reviewed in depth
S2 stages (W3), Linux paths in the queue (builder: untested), Python/vitest adapters (later wave).
