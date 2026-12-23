# CP-04 round 4 adversarial review: A33 unclaimed digest, vitest re-key, decide memo (do-it 1.3.0, RTG)

Reviewer: a33rev (built none of this). Tree: detached snapshot at ae17729, read-only, nothing committed. Scope:
39d3e5d..ae17729 (A33 digest 39d3e5d, re-key 8de2b59, memo 66db4ac). Date 2026-12-22.

Method. Every [REAL] item went through `do-it gate run` with the real decide and the real jest, vitest or pytest
binaries from the build's real-env file, in scratch git repos under
`/private/tmp/claude-501/s/180769505003/scratchpad/a33rev/repos/`. Each one:
1. run 1 (PASS);
2. a no-edit run (everything reused);
3. the edit, committed;
4. run 3;
5. the runner run directly on the same tree.

Where it matters there is also a control: the same repo without the "claimer" test. The driver scripts are
`/private/tmp/claude-501/s/180769505003/scratchpad/a33rev/*.mjs` (`lib.mjs` is the harness). Runs were serial.
`gate queue` was not used.

## Verdict: BLOCK

The A33 "remaining bound" (CONTRACT §11 A33: a file claimed by one test and read by another through a path no scan
sees) is reached by ordinary code, with no adversarial forms:
- a test whose code reads a config file through an installed convention-reading library (real `cosmiconfig`; the
  node-config pattern too);
- plus one plain test elsewhere that imports the same file.

The consequence: **adding an ordinary test to the leg takes protection away from another test**. The digest covered
the file until something claimed it.

No new fail-open was found in the re-key (8de2b59) or the memo (66db4ac).

**RELEASE needs a ruling on each of these** (all REAL stale PASSes from ordinary edits):

| item | finding | covered by the declared A33 bound? |
|---|---|---|
| B1 | a convention read + a claiming import (jest, vitest) | yes, as worded. It is idiomatic, so the bound's premise does not hold |
| B1a | vitest: the resolution metadata (`package.json` `main`) is claimed by a test that imports it | arguably (a read no scan sees) |
| B1b | vitest: a stale sidecar claims a file no test imports any more at that commit | **no**: it breaks the invariant as worded |
| I1 | a git-ignored `.env.test.local` (vite) edit | no. Ignored files are outside the universe; `reuse.env_files` fixes it |
| I2 | an uncommitted submodule checkout (WIDE too) | no. Predates the scope |

## Blockers

### B1 (HIGH, idiomatic): a file read by a library by convention, claimed by another test's import [REAL, jest and vitest]

The fixture, the same shape on both runners:
- `src/greet.js` calls `require('config-lite').get('greeting')`. `config-lite` is a stand-in package in
  `node_modules`; it reads `config/default.json` and `config/<NODE_ENV>.json` from the cwd, as the `config` package
  does. A check confirmed that `require('config')` does not match the WIDE pattern either.
- `greet.spec.js` checks that the greeting is `hello`.
- `config.spec.js` does `require('../config/default.json')` and checks the key names (the claimer).
- `other.spec.js` is a control.
- The edit changes `greeting` in `config/default.json` to `hi`, and is committed.

**jest with the installed `cosmiconfig`** (`j5.mjs`):
- `src/greet.js` calls `cosmiconfigSync('greeter').search()` and reads `.greeterrc.json`.
- `src/rc.spec.js` does `require('../.greeterrc.json')` and checks the key names (the claimer).
```
run3-after-rc-edit exit=0 [COMPOSED push: 3/3 files PASS · 2 reused from 1 run (oldest 2026-12-23T01:13Z) · 1 ran now · 0 skipped · 0 flaky-excluded]   ran: ["src/rc.spec.js=PASS/NARROW"]
direct jest        exit 1: PASS src/rc.spec.js | FAIL src/greet.spec.js | PASS src/other.spec.js
```
The control without `rc.spec.js` holds:
`[FAIL push: 1 of 2 files FAIL (src/greet.spec.js) · 0 reused from 0 runs (oldest none) · 2 ran now …]`.

**jest** (`j1.mjs claimer`):
```
run2-noedit            [COMPOSED push: 3/3 files PASS · 3 reused from 1 run (oldest 2026-12-23T01:02Z) · 0 ran now · 0 skipped · 0 flaky-excluded]
run3-after-config-edit exit=0 [COMPOSED push: 3/3 files PASS · 2 reused from 1 run (oldest 2026-12-23T01:02Z) · 1 ran now · 0 skipped · 0 flaky-excluded]   ran: ["src/config.spec.js=PASS/NARROW"]
direct jest            exit 1: FAIL src/greet.spec.js | PASS src/config.spec.js | PASS src/other.spec.js
```
The control (`j1.mjs control`, the same repo without `config.spec.js`) holds:
`[FAIL push: 1 of 2 files FAIL (src/greet.spec.js) · 0 reused from 0 runs (oldest none) · 2 ran now …]`.

**vitest** (`v1.mjs claimer`). The reuse in run 2 comes from the 8de2b59 re-key copies, because run 1 was the first run:
```
run3-after-config-edit exit=0 [COMPOSED edit: 3/3 files PASS · 2 reused from 1 run (oldest 2026-12-23T01:02Z) · 1 ran now · 0 skipped · 0 flaky-excluded]   ran: ["test/config.test.ts=PASS/NARROW"]
direct vitest          exit 1: FAIL test/greet.test.ts > greets
```

Why it is idiomatic:
- Libraries that read files by convention are common: node-config, cosmiconfig, rc, and i18next's fs backend with a
  `{{lng}}` template. A33 was introduced precisely so that no more read APIs need to be listed.
- A test that imports the same JSON to check its shape is ordinary.
- Neither side uses a dynamic token, an alias, or anything adversarial. The repo code has no read call at all.

Same family, vitest only, because the vitest decide claims from the last run's closure sidecars:
- **B1a (MEDIUM, idiomatic-ish) [REAL] (`v4.mjs`).** Resolution metadata is not in a learned closure.
  - `app/answer.test.ts` imports `../lib`, which resolves through `lib/package.json` `main: ./v1.js`.
  - `lib/meta.test.ts` imports `./package.json` (a package-metadata test).
  - The edit sets `main` to `./v2.js`.
  - The sidecar of `answer.test.ts` is `["app/answer.test.ts","lib/v1.js"]`, so its key does not move:
    ```
    run3-after-main-edit exit=0 [COMPOSED edit: 3/3 files PASS · 2 reused from 1 run (oldest 2026-12-23T01:04Z) · 1 ran now · 0 skipped · 0 flaky-excluded]
    direct vitest exit 1: FAIL app/answer.test.ts > answer
    ```
  - The control without `meta.test.ts` reruns and FAILs. `gate results --why`: `invalidated: deps`, which is the
    `@unclaimed/` line.
  - jest holds on the same shape (`j3.mjs`), because its closure is recomputed at decide.
- **B1b (MEDIUM) [REAL] (`v8.mjs`).** A stale sidecar claims a file that no test imports any more.
  - This is B1 on vitest, with one difference: in the same commit, `config.test.ts` stops importing
    `config/default.json`, and the JSON is edited.
  - At that commit no test claims the file. Decide still claims it from the claimer's old sidecar, so the greet test is
    reused:
    ```
    run3 exit=0 [COMPOSED edit: 3/3 files PASS · 2 reused from 1 run (oldest 2026-12-23T01:07Z) · 1 ran now …]
    run4 (no edit) exit=1 [FAIL edit: 1 of 3 files FAIL (test/greet.test.ts) · 1 reused from 1 run …]
    ```
  - It heals on the next run, but the gate reported PASS at a commit that fails. This breaks the A33 invariant as
    worded ("editing any unclaimed file reruns every file of the leg").

Fix options, for the lead:
- (a) Rule the bound accepted, and name this idiomatic case in A29/A33 with its cost.
- (b) Key each NARROW file over everything outside its own closure and CORE (a per-file "not mine" digest). This is
  whole-tree keying under another name: reuse then survives only on unchanged trees.
- (c) For vitest, compute the claim set from current closures where they can be recomputed, and record resolution
  inputs (the `package.json` of every directory a resolved specifier passed through) as members.

## Checked and held (no fail-open)

| probe | result |
|---|---|
| pytest X2 (sqlite ATTACH in conftest) + a claimer test that opens `tests/data/ref.db` (`p1.mjs`) | **not reached**, rather than held. The claimer went WIDE (pytest test-file reads widen), so it claims nothing and the B1 form was never built for pytest: `[FAIL push: 1 of 3 files FAIL (tests/test_attach.py) · 0 reused …]`. A pytest B1 would need an imported module as the claimed file. |
| vitest `vi.mock('../src/api')` with `src/__mocks__/api.ts` importing `fixtures/user.json`, plus a test importing the fixture (`v3.mjs`) | `--why`: `invalidated: core (c fixtures/user.json changed)`. The mock's imports are CORE: `[FAIL edit: 1 of 3 files FAIL (test/profile.test.ts) · 0 reused …]` |
| root `package.json` `imports` (`#greeting`) remap + a test importing `package.json` (`j2.mjs`) | CORE: `[FAIL push: 1 of 3 files FAIL (src/greet.spec.js) · 0 reused …]` |
| jest nested `lib/package.json` `main` switch + a claimer (`j3.mjs`) | the closure is recomputed: `[FAIL push: 1 of 2 files FAIL (app/answer.spec.js) …]` |
| tracked symlink `src/rate-current.js -> rate-v1.js` retargeted to `rate-v2.js`, both targets claimed (`v5.mjs`, jest and vitest) | both rerun and FAIL. The `links[p] && claimed.has(links[p])` exemption did not open here. |
| SIGINT of a vitest `gate run` after 2 of 3 files, with the run directory kept (`v7b.mjs`) | the run directory holds `decision.json, keys.json, manifest.json, rows.jsonl, run-list.json, selected.json, spine.json`, with no `claims.json` and no `runner-report.json`. No copies were appended (`run_end GATE_INTERRUPTED`). `--resume` then reran all 3, as the contract says (`[FRESH edit: 3/3 files PASS · 0 reused …]`), and the next run reused all 3. |
| the claimer's closure sidecar truncated before the edit (`v9.mjs`) | fails closed: the file becomes unclaimed. `[FAIL edit: 1 of 3 files FAIL (test/greet.test.ts) · 0 reused …]` |

## Review of 8de2b59 (re-key, fold and compaction de-dup)

No fail-open found.
- **The copy proof is sound.** A copy is written only if the learned entry plus decide's digest reproduces
  `row.key`. The copy's key is then the same dep lines with `U_final ⊆ U_decided`, over the same start-of-run hashes.
  Reuse of a copy needs the next run's claim set to give the same unclaimed set and content. So a copy adds staleness
  only for files moved from unclaimed to claimed by learned closures, which is exactly B1's class.
- A tampered or corrupt `claims.json` only costs reuse. The next decide claims from the sidecars, not from
  `claims.json`, so the digests do not match.
- **The de-dup** adds `key` to the de-dup tuple, so it drops strictly fewer rows than before. It cannot newly drop a
  FAIL. Within one key the first row still wins, as before, and the reporter's `_written` set gives one finish per file
  per run. Compaction uses the same tuple, so `fold(compact)` still equals `fold`.
- **Doc/code mismatch (LOW).**
  - The CONTRACT says "A killed run is never re-keyed".
  - `gateRunAdmitted` guards only against solo runs and solo kills, not `interrupted` or `v.tainted`.
  - In practice no copies appeared on SIGINT. The kept run directory had no `claims.json` (`v7b.mjs`).
  - Copies keep the run's `run_id`, so they inherit tainted and interrupted ineligibility.
  - Suggest adding `!interrupted && !v.tainted` to the guard, so the code says what the text says.
- **Ordering.** Copies are appended after all of the run's rows. The key-scoped machine turns FAIL→PASS into FLAKY,
  so a late copy cannot turn a FAIL on the same key into PASS.

## Review of 66db4ac (memo)

No fail-open found.
- The memo is a WeakMap keyed on the `spine.table` object, and decide builds one table per process.
- The `gate run` re-key loads a new table from the spine dump. No caller reuses a table across a tree change.
- `gateFpRealRel` resolves against the repo root only, so a `rel` resolves the same for every file that names it.
- Only lookups in the table are memoised. Off-table deps still hash from disk with the stat cache.
- The memoised object is used read-only.

## Idiomatic, outside the A33 scope (lead to rule)

- **I1. Git-ignored env files [REAL, pre-existing, remedy exists] (`v6.mjs`).**
  - A gitignored `.env.test.local` (vite's documented local-override file; `*.local` is ignored by vite's templates)
    is edited.
  - `[COMPOSED edit: 1/1 files PASS · 1 reused …]`. vitest run directly: FAIL.
  - Ignored files are outside the universe by design (CONTRACT A31 text on the ignored `.env`).
  - Declaring it in `gates.reuse.env_files` closes it (`v6d.mjs`):
    `[FAIL edit: 1 of 1 files FAIL (test/api.test.ts) …]`.
  - Suggest that vitest legs default-declare `.env.local` and `.env.[mode].local`, or name them in the docs.
- **I2. Uncommitted submodule checkout [REAL, pre-existing, also hits WIDE] (`j4.mjs`).**
  - A WIDE spec reads cases from `vendor/cases` (a submodule). A newer commit is checked out inside the submodule,
    without bumping the gitlink: `git status` shows ` M vendor/cases`.
  - `[COMPOSED push: 1/1 files PASS · 1 reused …]`. jest run directly: FAIL.
  - The table hashes the index gitlink (`'gitlink ' + blob`), not the submodule worktree, and the verdict line does not
    flag the tree as dirty. A committed bump changes the hash and reruns.
  - Suggest hashing the submodule's checked-out HEAD, or `git diff-files` dirty state, for mode 160000.

## Bounds (contrived)

- **A symlink retargeted to another claimed file, read through an unseen path.** The `links` exemption drops the link
  from UNCLAIMED, and no claimed file changes, so nobody reruns. This is the B1 class with a symlink in front. It needs
  a symlink plus an unseen read; the import form held (above).
- **A mid-run edit of an unclaimed file that is later reverted.** The rows and copies are keyed at start-of-run
  hashes. This predates A33; vitest's KEY_DRIFT covers members only.
- **vitest `isolate: false` order dependence.** Module state is shared across files in a worker, so A may depend on
  modules only B's closure claims. That is a test-order bug, not a gate-specific one.
- **An ignored compiled output that shadows a source on resolution** (for example `foo.js` emitted next to `foo.ts`,
  with `*.js` ignored). It changes vitest's resolution without any member changing. Reasoned only.

## Reasoned only, not run

- **Races between runs.** Copies carry their own `run_id`. Two runs on one store each fold their own copies. A copy
  appended after another run's FAIL on the same key yields FLAKY (rerun), not PASS. No interleaving was found that
  makes a copy reusable where its original was not.
- **Deletions.** An unclaimed deleted path leaves the table, so the digest moves. A deleted member hashes as `-`, so
  the key moves.
- **Renames.** A rename is a delete plus an add: the new path is unclaimed until a closure names it. A claimed member's
  rename forces its importer to change too.
- **Case-only renames.** On a case-insensitive FS an import with the old case still resolves. The old-case dep path
  falls off the table and is hashed from disk (same bytes). The new-case table path becomes unclaimed, so the digest
  moves (cost only). The direct runner behaves the same on this FS.
- **Untracked, not ignored, files.** They are in the universe, so adding or editing one moves the digest, unless a
  closure claims it.

## Notes

- **Admission.** `gate run` admits itself through the queue, which blocks under memory pressure "warn". My spawned runs
  set `DO_IT_GATE_SIGNALS` to a healthy fixture
  (`/private/tmp/claude-501/s/180769505003/scratchpad/a33rev/signals.json`). The fixtures were 1 to 3 small specs,
  `--runInBand`, serial. No other process was touched.
- **Dirty marker.** Every vitest run 1 printed `for WORKING TREE (dirty)` on freshly committed repos; jest runs did
  not. Cause not investigated. It affects only the verdict suffix: reuse worked.
- **No synthetic de-dup unit probe was run.** The de-dup conclusion comes from reading the code.
- **Hygiene.** The scratch repos are left in the scratchpad. The only file written outside the scratchpad is this one.
