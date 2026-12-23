# CP-04 round 5 adversarial review: A34 safe resume (do-it 1.3.0, RTG)

Tree: detached snapshot at 2a333a7, read-only, nothing committed. Scope: ae17729..2a333a7. Date 2026-12-23.

Method: [REAL] items ran through `do-it gate run` with the installed jest or vitest, in new scratch repos: run 1, a no-edit
run, the change, run 3, then the runner directly on the same tree. [UNIT] items call `gateFpHashTable` and
`gateFpTreeDigest` from the snapshot. The r4 repros were not repeated.

Disclosure: the harness sets `DO_IT_GATE_SIGNALS` to a healthy-signals fixture, so queue admission was not really tested.

## Verdict: BLOCK

To lift it: put path type, exec bit and symlink text in the digest, or rule B1 and B2 into A34's bounds list.

The tree digest hashes file bytes only. Two committed changes that git itself records leave it unmoved, and the gate
then prints a stale PASS with 0 files run:

| item | change | result |
|---|---|---|
| B1 | a tracked symlink to a directory points somewhere else | stale PASS, jest WIDE and vitest NARROW |
| B2 | a tracked script loses its exec bit | stale PASS, jest WIDE |

Neither is in A34's bounds list, and A34 says "Any other change reruns every file of the leg: a commit, ...".
Both also happen at ae17729 on jest, so A34 did not introduce them; A34's rule is what they now contradict.

## Blockers

### B1: a tracked directory symlink is retargeted [REAL, jest and vitest]
Cause: for mode 120000 the table stores the hash of the target's content (`gateFpHashTable`,
core/spine/src/gate-fingerprint.mjs:321-327). A directory is not a file, so the value is `-` for every target. The target
is kept in `links`, which the digest does not read.

jest (`r5a.mjs dirlink`): `fixtures/current -> v1` becomes `-> v2`, committed. Both directories already existed. The spec
lists `fixtures/current` and checks each JSON file.
```
git status: "" | last commit: switch fixtures to v2 ;  fixtures/current | 2 +-
run3-edited exit=0 [COMPOSED push: 2/2 files PASS · 2 reused from 1 run (oldest 2026-12-23T03:03Z) · 0 ran now · 0 skipped · 0 flaky-excluded]
direct jest exit 1 FAIL src/cases.spec.js | PASS src/plain.spec.js
```
vitest (`r5b.mjs`): `src/api -> api-v1` becomes `-> api-v2`; the test imports `../src/api/rate`. The class is NARROW.
```
run3-edited exit=0 [COMPOSED edit: 2/2 files PASS · 2 reused from 1 run (oldest 2026-12-23T03:04Z) · 0 ran now · 0 skipped · 0 flaky-excluded]
direct vitest exit 1 ... FAIL  test/rate.test.ts > rate
```
Control (`r5a-ctl.mjs dirlink`): same jest fixture, but `fixtures/v1/a.json` is edited instead. It holds:
`[FAIL push: 1 of 2 files FAIL (src/cases.spec.js) · 0 reused from 0 runs (oldest none) · 2 ran now ...]`.

### B2: a tracked script loses its exec bit [REAL, jest]
Cause: the mode from `git ls-files -s` is parsed but never put in the digest.

`r5a.mjs mode`: a spec runs `scripts/hello.sh`; the commit changes it from 100755 to 100644.
```
mode change 100755 => 100644 scripts/hello.sh
run3-edited exit=0 [COMPOSED push: 2/2 files PASS · 2 reused from 1 run (oldest 2026-12-23T03:03Z) · 0 ran now · 0 skipped · 0 flaky-excluded]
direct jest exit 1 FAIL src/cli.spec.js | PASS src/plain.spec.js
```
The reverse direction (commit the script without the bit, see red, `chmod +x`) reruns the failed file anyway.

Fix for both, within the current design: add each path's type, exec bit and, for a symlink, its link text to its digest
line. Do it from disk for untracked paths too (see the unit table).

### Exposure on the three pilots
Counted from `git ls-files -s`: 0 tracked symlinks in each; 14, 25 and 7 files with mode 100755. So B1 cannot occur there
today; B2 can only where a test runs one of those files, which was not checked.

## Finding below blocker

### M1 (MEDIUM): an untracked, not ignored git clone inside the repo [REAL, jest]
`git ls-files -o` lists the clone as one entry, `shared-cases/`, which hashes to `-`. A new commit inside it moves nothing:
```
git status: "?? shared-cases/\n"
run3-edited exit=0 [COMPOSED push: 2/2 files PASS · 2 reused from 1 run (oldest 2026-12-23T03:03Z) · 0 ran now · 0 skipped · 0 flaky-excluded]
direct jest exit 1 FAIL src/cases.spec.js | PASS src/plain.spec.js
```
A34 says every untracked file that is not ignored is covered; this one is not. I rate it below blocker because the clone
stays in `git status` until someone ignores it (then it is a declared bound) or adds it (then it is a gitlink). None of the
pilots has one. Either key it with the submodule function or declare the bound. "Unknown, so no reuse" would also switch
reuse off for a repo that keeps not-ignored linked worktrees outside `.worktrees/`.

## Answers to the five questions

1. **Can a change leave the digest unmoved?** Yes: B1, B2, M1 and the unit rows below.

   | [UNIT] change | digest |
   |---|---|
   | assume-unchanged edit; skip-worktree edit (also with a store and a warm blob memo, `r5e.mjs`) | moved |
   | path with a space, a quote and a non-ASCII letter: edit, delete | moved |
   | same-size edit with mtime restored (also with a warm blob memo) | moved |
   | rename; new untracked directory with a file | moved |
   | untracked file's exec bit | UNMOVED |
   | untracked symlink to a directory retargeted | UNMOVED |
   | dangling symlink retargeted | UNMOVED |
   | new empty directory | UNMOVED |
   | one byte in a 257 MB file (over the 256 MB read cap, hash `-`) | UNMOVED |

2. **Same digest in every key?** Yes by reading: `spine.tree` and decide's `unclaimed` come from the same function over the
   same table and inert list, and the three adapters take decide's value, or `manifest.tree` if decide gave none.
   - No decision.json: the adapter's own key has no digest line, so it matches no later key.
   - decision.json without the digest: `manifest.tree` stands in, which is the same value.
   - No valid digest at all: a NARROW key is null (`unclaimed-unknown`). A WIDE key has no such check, but the spine always
     sets `tree` or fails as a whole (`fingerprint-error`, no key).
   - [REAL] store written by ae17729, then 2a333a7 on the same tree: `0 reused from 0 runs (oldest none) · 2 ran now`. The
     gate-code digest in the key would be enough for this, so it says nothing about the tree digest by itself.
   - [REAL] `--resume` after a committed edit: `[FAIL push: 1 of 2 files FAIL (src/a.spec.js) · 0 reused ... · 2 ran now ...]`.
     The store held no interrupted run, so the `--resume` eligibility path itself was not exercised.
   - Filtered runs: read only. The entries are not an input to the digest.

3. **Exclusions.**
   - Own state matches only a whole `.do-it/` or `.worktrees/` directory segment, at any depth. T-A33-13 covers look-alikes.
   - The global layer cannot set inert. [REAL]: `gates.inert ignored: set it in the project settings, not the global layer`,
     and the matching edit reran the leg (`0 reused ... 1 ran now`).
   - [UNIT] `**` and `**/*` are refused, but `*.*` and `**/*.*` are accepted and match `src/a.js` and `package.json`. The
     "matches every path" probe includes a name without a dot. The patterns are printed on every run. LOW.
   - [UNIT] A pattern without `/` matches the basename at any depth: `*.md` matches `docs/x/README.md`.

4. **`.env*` and submodules.**
   - Probe with /usr/bin/git: an ignored `.env*` in a tracked directory, and in an untracked directory that holds nothing
     else, are both listed. An unreadable or non-regular one gives `env-unhashable`, so no reuse (read only).
   - [REAL] A failing jest test that prints an ignored `.env.local`: `store files holding the value: none | holding its
     plain sha256: none`. A second run (`r5e.mjs`) with the run directory kept: the value is not in the gate's `--json`
     object, its stderr or any run-directory file. Raw stdout outside that object was not checked. Values under 4 characters are not redacted, as before.
   - A `.env*` that is untracked and not ignored gets a plain SHA-256 in the run directory's spine.json. By reading only;
     it is an ordinary table entry.
   - Submodule errors return null, so no key (read only). An ignored `.env*` inside a submodule is not discovered.
   - Cost was not measured. Per run it adds one ignored-file listing, plus five git calls for each checked-out submodule.

5. **Loosened stale-PASS assertions?** None found in the diffs I read.
   - T-V2-01, T-V2-16, T-V1-12(d): only the setup changed. The inert file keeps the victim's key still, which is what these
     cases need: the first two test the nightly clean run, the third a concurrent FAIL at compose.
   - T-A3-07, corrupt t4 sidecar: 7 listed became 2. No source file changed, t4 is still unknown and reruns. Correct.
   - T-V2-13 now gets its second red from an always-run file, not an edit. The red is still asserted.
   - Weaker discrimination in the CP-04 F and G cases is real, and A34-fix.md already discloses it.
   - Every other changed expectation (a32, a33, cp04, cp04r2, wiring, select, filter, shape) went from "the control is
     reused" to "the control reruns, 0 reused". The FAIL assertions on the edited dependency stay.
   - I read the diffs of all changed existing test files, not the bodies of the three new a34 test files or a33-fold-dedup.
   - No suite was run in this review.

## Bounds (contrived or rare, suggest declaring)
- A new or removed empty directory; a file over 256 MB; a dangling symlink's target text.
- Tests that read git metadata (`git describe`, `git ls-files`, HEAD): a tag, an empty commit or `git add` keeps the digest.
- Already declared by A34, still worth remembering: rebuilding an ignored `dist/` alone does not move the digest.

## Reasoned only, not run
- **Blob memo race (predates A34).** A file saved between `git diff-files` and the read of its bytes stores the new bytes'
  hash under the old blob id. If the file later returns to the old blob, its clean state hashes as the edited one. Only
  the 1% memo sample would catch it. It needs a save inside that window.
- Non-UTF-8 file names (Linux) decode to a wrong path and hash as `-`.
- B1 and B2 on pytest: same hash table, so the same result is expected.

## Files
Scripts and logs: `/private/tmp/claude-501/s/180769505003/scratchpad/a33rev/`: `r5a.mjs`, `r5a-ctl.mjs`, `r5a-old.mjs`,
`r5b.mjs`, `r5c.mjs`, `r5c-one.mjs`, `r5d.mjs`, `r5e.mjs`, `lib5.mjs`, `r5*.log`; `old/` is an export of ae17729.
The first `r5c.mjs` attempt failed because that export was incomplete; the lines above are from the rerun.
