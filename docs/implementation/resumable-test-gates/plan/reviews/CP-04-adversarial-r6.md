# CP-04 round 6 adversarial review: the r5 fix commit (do-it 1.3.0, RTG)

Tree: detached snapshot at 0f4f29b, read-only, nothing committed. Scope: that one commit. Date 2026-12-23.

Method: [REAL] = `do-it gate run` with the installed runner in a scratch repo. [UNIT] = `gateFpHashTable` and
`gateFpTreeDigest` called directly. "Parent" = an export of 2a333a7. No suite was run.

Disclosure: the harness sets `DO_IT_GATE_SIGNALS` to a healthy-signals fixture, so queue admission was not really tested.

## Verdict: RELEASE

All four r5 findings are fixed. No new way to reuse a stale PASS was found. The new findings all lose reuse, never safety,
and all need a not-ignored git repository inside the repo. None of the three pilots, nor the do-it repo, has one.

## 1. r5 repros

| case | r5 | now (run 3, after the change) |
|---|---|---|
| directory symlink, jest WIDE [REAL] | stale PASS | FAIL, 0 reused, 2 ran |
| directory symlink, vitest NARROW [REAL] | stale PASS | FAIL, 0 reused, 2 ran |
| exec bit, jest WIDE [REAL] | stale PASS | FAIL, 0 reused, 2 ran |
| commit in an untracked clone, jest WIDE [REAL] | stale PASS | FAIL, 0 reused, 2 ran |
| directory symlink and exec bit, pytest [REAL, new] | reasoned only | FAIL each, 0 reused, 3 ran |
| `*.*` and `**/*.*` as inert [UNIT] | accepted | refused |

In every case run 2, with no edit, reused every file, and the runner called directly on the final tree also failed.

## 2. Do the facts reach every place?

Yes.
- By reading: one function makes the digest, with two callers (spine build, decide). Dump and load both carry `facts`. The
  adapters compute no digest: they take decide's value, or `manifest.tree`.
- [REAL] kept run directory, jest: `spine.json`, `manifest.json`, `decision.json` and the stored WIDE row hold the same
  digest, and `facts` has the same paths as `hashes`.
- A table without facts gives `?` tokens under a new `rtg-tree/2` header, so it matches no key made with facts.
- The two bundles (`core/spine/do-it.mjs`, `plugins/do-it/scripts/do-it.mjs`) are byte-identical; there is no third copy.

## 3. False invalidation

Unchanged trees: two separate processes gave the same digest on each pilot (4353, 2389 and 2433 paths; read-only). No
pilot path uses the size-and-mtime token. Every [UNIT] state below was also stable when read twice.

### M1 (MEDIUM): one untracked repository in an unknown state turns off all reuse, and `gates.inert` cannot undo it
Triggers: `git init` with no commit yet, or an untracked clone or linked worktree that contains another repository.
`gateFpSubmoduleState` returns null, so the spine sets `submodule-unknown` and no file gets a key.

[REAL, jest] (`r6nc.mjs`), a not-ignored `scratch/` with `git init` and no commit, same tree twice:
```
0f4f29b run2-noedit [FRESH push: 1/1 files PASS · 0 reused from 0 runs (oldest none) · 1 ran now ...]
        warnings ["reuse unavailable: submodule-unknown"]
parent  run2-noedit [COMPOSED push: 1/1 files PASS · 1 reused from 1 run ...]
```
- [UNIT] With `gates.inert: ["c/**"]` the state is still unknown: the path is recorded (gate-fingerprint.mjs:387) and read
  (:2035) without asking the inert list. For a clone in a known state, `c/**` and `c/` work.
- The warning says "submodule" and does not name the path, so the owner cannot tell what to fix.
- Workaround, checked [UNIT]: list the directory in `.git/info/exclude` (or `.gitignore`).
- Not a blocker: it fails toward rerun, it prints a warning, and A34 states "cannot be determined: no key" for submodules
  and keys an untracked repository like one.

### L1 (LOW): do-it's own state inside an untracked clone or linked worktree moves the outer digest [UNIT]
Writing `c/.do-it/x` moves it. A34 says any path with a `.do-it/` segment is left out, but the filter is not applied inside
the clone. It matters only where that `.do-it/` is not ignored. A `.worktrees/` worktree inside it gives M1's unknown state.

### L2 (LOW): linked worktrees outside `.worktrees/` now count [UNIT]
An edit or a commit in a not-ignored linked worktree kept elsewhere moves the main tree's digest; at the parent it did not. This is
A34's v2.3 rule, not a defect, but parallel sessions there will cost the main tree its reuse. `.worktrees/` is unaffected.

### L3 (LOW): a tracked submodule holding an untracked repository is now unknown [UNIT]
At the parent it had a key. Same effect and same reason as M1.

### Facts read after the hashes
By reading: a change between the two reads is an edit during the run, a declared bound. A bare `touch` on a normal file, or
on a tracked file in a clone, does not move the digest.

## 4. New stale reuse, or an ordinary action still missed

None found. By reading, every new branch either adds to the digest or removes the key.

Bounds, contrived or rare. The first three are not in A34's list; suggest adding them:
- a file over 256 MB: a same-size edit with the mtime restored is missed; a bare `touch` reruns the leg;
- inside an untracked clone: an ignored `.env*` file (A34 keys those only in the outer repo);
- inside an untracked clone: an edit to a skip-worktree file (assume-unchanged should behave the same; not run);
- already declared: a file the clone ignores, a new empty directory.

## Not covered
- The blob memo race from r5 (reasoned there, predates A34) is unchanged and was not run.
- Cost of keying a large untracked clone or worktree was not measured.
- Non-UTF-8 names and link texts were not tested.

## Files
`/private/tmp/claude-501/s/180769505003/scratchpad/a33rev/`: `r6u.mjs`, `r6v.mjs`, `r6p.mjs`, `r6py.mjs`, `r6nc.mjs`,
`r6nc5.mjs` (parent run), `r6par.mjs`, `r6-*.log`; `parent/` is the export of 2a333a7.
