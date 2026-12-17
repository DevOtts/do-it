# One home — CONTRACT v1.0 (do-it 1.2.0 wave)

Status: FROZEN for wave 3. Owner-approved proposal (2026-12-17). Every companion implements
exactly this; changes go through the coordinator as an amendment at the bottom.

## 1. Goal

Every per-project folder the *-it family writes moves under one `.do-it/`, one sub-folder per
stage. The session-history ledger stays at `.agents/history/` and becomes a first-class,
resolver-known location. Every Markdown file the family generates for people or agents is an
OKF v0.3 concept (Open Knowledge Format, https://okf.md, SPEC v0.3).

## 2. Home resolution

The anchor is the **project directory**, never the shell's current directory after a `cd`:
`project = DO_IT_PROJECT_DIR || <caller-provided cwd> || process.cwd()`. Host adapters and hooks pass
the session's project dir (Claude Code: hook input `cwd` / `CLAUDE_PROJECT_DIR`, set by the host
adapter, never named in core). A model that `cd`s into a nested service repo still resolves the
session's workspace home.

```
home = realpath($DO_IT_HOME)                                if DO_IT_HOME is set (home itself)
     = <main checkout of the git repo containing project>/.do-it   if project is in a git repo
     = <project>/.do-it                                     otherwise
```
The main checkout is `dirname(git-common-dir)` when it ends in `.git`, else `--show-toplevel`
(identical to `core/spine/src/ctx.mjs` `gitInfo`; worktrees share one home).

**Exception — build state is checkout-local.** `stageDir('build', {kind:'state'})` resolves to
`<checkout toplevel of project>/.do-it/build/state` (equal to the home path in the main
checkout). Reason: build-it's run files are flat (`evidence.md`, `progress-*.md`, `RUNLOCK`), and
parallel runs in separate worktrees each own one today; sharing one directory would merge their
evidence and make the RUNLOCKs collide. Everything else (plan, reports, review, deploy, conclude,
reconcile, spine runs) is shared through the main checkout home.

## 3. Layout (prefix mapping — internal structure of each old folder is preserved)

| Old prefix | New prefix | Owner | Git |
|---|---|---|---|
| `.plan-it/` | `.do-it/plan/` | plan-it | `*.state.json`, `state.json` ignored; packages as today |
| `.taskstate/` | `.do-it/build/state/` | build-it (+ any overnight run) | ignored |
| `.build-it-reports/` | `.do-it/build/reports/` | build-it | ignored (as today) |
| `.fable-it-reports/` | `.do-it/build/reports/` | legacy build-it | ignored (as today) |
| `.review-it/` | `.do-it/review/state/` | review-it | ignored |
| `.do-it/review/` | unchanged | review-it in do-it | ignored |
| `.deploy-it/` | `.do-it/deploy/` | deploy-it (1.2.0 already writes here) | adapter.json + profile.md tracked; locks, last-run ignored |
| `.conclude-it/` | `.do-it/conclude/` | conclude-it | tracked |
| `.do-it/reconcile/` | unchanged | reconcile-it | ignored |
| `.do-it/plan/READINESS.json` etc. (spine) | unchanged — coexists with plan-it files (no name collisions: plan-it writes `state.json`, `*.state.json`, `done/`, `steps/`, `brand.json`, `SHARED-CONTEXT.md`) | do-it spine | as today |
| `.agents/history/` | unchanged (ledger, outside `.do-it` on purpose) | conclude-it writes, others read | tracked |
| `.doc-it/`, `.claude/`, `.opencode/`, `.secrets/` | unchanged, out of scope | — | — |
| `.locks/` | unchanged this wave (written by the user's deploy-router skill, not a family plugin; moves when that skill adopts the resolver) | — | — |

Prefix mapping means `.taskstate/evidence.md` → `.do-it/build/state/evidence.md`,
`.plan-it/<slug>.state.json` → `.do-it/plan/<slug>.state.json`. No renames inside.

## 4. Resolver module `do-it-paths` (vendored, byte-identical in every repo)

Canonical source: `do-it/core/paths/do-it-paths.mjs` (zero dependencies, Node ≥ 18), mirrored
byte-identical into each companion at `plugins/<name>/lib/do-it-paths.mjs` (or the repo's
existing lib/scripts folder; record the path in the repo's CHANGELOG). A Python port
`do_it_paths.py` exists only where Python hooks need it (build-it). Both ports MUST pass the
shared golden vectors `core/paths/vectors.json` (copied byte-identical next to each port's test).

API (JS; Python mirrors names in snake_case):
- `doItHome({cwd, env}) -> string` — §2.
- `stageDir(stage, {cwd, env, kind}) -> string` — stage ∈ {prompt, plan, build, review, deploy,
  conclude, reconcile}; kind ∈ {undefined, 'state', 'reports'}. Returns the §3 path
  (`build`+`state` → `<home>/build/state`, `build`+`reports` → `<home>/build/reports`,
  `review`+`state` → `<home>/review/state`, `plan` → `<home>/plan`, `deploy` → `<home>/deploy`, …).
- `legacyDirs(stage, {cwd, env, kind}) -> string[]` — old locations for READ fallback, in
  priority order, under the main checkout (e.g. build reports → [`.build-it-reports`, `.fable-it-reports`]).
- `stageDirActive(stage, opts) -> {dir, legacy: boolean}` — §5; what readers and writers use.
- `ledgerDir({cwd, env}) -> string` — `<main checkout or cwd>/.agents/history` (ignores DO_IT_HOME).

Rules: core names no host (R3). No writes in the module except `ensureDir` helpers on new paths.

## 5. Legacy compatibility — decided per stage directory, never per file

Per-file fallback would split appended files (`evidence.md`, `hooks.log`) and globs
(`*.state.json`, `features-*.json`) across two folders, so the decision is per directory:

- `stageDirActive(stage, opts)` returns the **legacy directory** when the new stage directory does
  not exist AND a legacy one does; otherwise the new directory. Readers AND writers both use it,
  so an un-migrated project keeps working entirely in its old folder (with one notice per run:
  `legacy folder <x> in use — run do-it migrate`), and a migrated or new project works entirely in
  the new one. Nothing is ever split.
- Build reports: `.build-it-reports` wins over `.fable-it-reports` as the legacy directory; the
  latter is read-only legacy (never written).
- Locks (RUNLOCK, router.lock): held if present in EITHER location.
- A later release (not this wave) removes legacy support.

## 6. Migration command (do-it core)

`do-it migrate [--dry-run | --apply] [--root DIR]` (`node <plugin>/scripts/do-it.mjs migrate`):
- Plans every §3 move under the main checkout; prints `old -> new (tracked|ignored, N files, size)`.
- Refuses (exit 2) while any RUNLOCK / router.lock is held or a do-it run is BUILDING.
- Tracked files: `git mv`. Ignored/untracked: `fs.rename` (same filesystem, instant); if the
  target exists, merge file-by-file and refuse on a content conflict (report it, move nothing).
- After a move, leaves a symlink at the old name → new path (one release), unless `--no-links`.
- Before moving, reports anything unexpected inside a legacy folder (e.g. a nested `.do-it/`
  inside `.taskstate/`, tracked files where the table says ignored) and lists it in the dry run;
  nested `.do-it/` directories are moved as ordinary content, never merged into the home.
- Updates `.gitignore`: keeps the old names ignored WITHOUT a trailing slash (`.taskstate`,
  `.plan-it/*.state.json`, `.review-it`, `.build-it-reports`, `.fable-it-reports`) so the symlinks
  left behind stay ignored, and adds one block (`.do-it/runs/`,
  `.do-it/*/state/`, `.do-it/plan/*.state.json`, `.do-it/plan/state.json`,
  `.do-it/build/reports/`, `.do-it/deploy/router.lock`, `.do-it/deploy/last-run.json`) marked
  `# do-it one-home (migrate)`. Idempotent.
- Writes `.do-it/migrate.json` (what moved, when, by which version). `--dry-run` writes nothing.
- Never touches `.agents/`, `.doc-it/`, `.secrets/`, `.claude/`, `.locks/`.

## 7. OKF profile (every generated Markdown file meant to be read later)

Applies to: ledger cards, `index.md`/`log.md` of the ledger, build reports, review reports,
plan-it documents it generates (PRDs, epics, CONTRACT, KICKOFF, SHARED-CONTEXT), deploy
`profile.md`, conclude reports (`.md`). Not to: JSON state, SKILL.md/README/CHANGELOG (not
concepts — OKF skips files without `type`), user-authored docs.

Frontmatter (starts at line 1, YAML 1.2 mapping, quoted ISO strings):
```yaml
---
type: <Session Card | Build Report | Review Report | PRD | Epic | Contract | Kickoff | Shared Context | Deploy Profile | Conclude Report | ...>   # REQUIRED
title: <display name>
description: <one sentence>
tags: [<tag>, ...]
generated: { by: "<plugin>/<version>", at: "<ISO-8601>" }
sources:            # optional; { id, resource } entries; resource = URL or bundle path
  - { id: <key>, resource: <path-or-url> }
status: draft | stable | deprecated     # OKF lifecycle ONLY; default stable
superseded_by: <path>                   # only with deprecated
x-<plugin>-<name>: ...                  # every family-specific key
---
```
- OKF `status` is lifecycle only. Family outcome values (e.g. the ledger's `shipped-closed`) move
  to `x-conclude-it-outcome` (writers) — readers accept the old `status` text for existing cards.
- `verified` only with a real check: `{ by: "process:<name>" | "human:<id>", at: ... }`.
- `x-do-it-run: <run_id>` on anything produced inside a do-it run.
- Producers that edit an existing file keep unknown keys and do not re-serialize unchanged values.
- A conformance checker `okf-lint` (zero-dep, in do-it `scripts/okf-lint.mjs`, mirrored to
  doc-it as `doc-it check okf`) verifies: frontmatter at line 1, parses, non-empty `type`,
  reserved names not used as concepts, `index.md`/`log.md` have no frontmatter (except bundle-root
  index), log date headings `## YYYY-MM-DD` newest first.

## 8. Ledger (`.agents/history/`) — an OKF bundle rooted at `.agents/history`

- Cards keep their path `.agents/history/<alias>/<YYYY-MM-DD>--<name>.md` (no week folders).
- New cards: OKF profile with `type: Session Card`, plus existing keys kept (`session`, `alias`,
  `session_id`, `project`, `cwd`, `date`, `tags`) and `x-conclude-it-outcome`.
- `index.md` (bundle root, frontmatter `okf_version: "0.3"`, title, description): one section per
  month `# YYYY-MM`, newest first, one bullet per card `* [<title>](<alias>/<file>.md) - <description>`.
- `log.md`: `## YYYY-MM-DD` headings newest first, `* **Session**: [<title>](...) — <alias> · <outcome>`.
- One-time conversion `conclude-it ledger convert [--dry-run]` (run by migrate, idempotent):
  1. Backfills every existing card: adds `type: Session Card` and `title` (from the first `# `
     heading), moves a non-OKF `status` value to `x-conclude-it-outcome` and sets nothing else
     (absent `status` = stable). Keeps every other key and the body byte-identical.
  2. Rewrites the `INDEX.md` table as an OKF `index.md` (month sections, one bullet per row,
     no row dropped); the dated rows also go to `log.md`. On case-insensitive filesystems the
     rename goes through a temp name in the same commit.
  3. Applies the same to the vault mirror tier when configured.
- Readers (prompt-it, plan-it, session-init, read-chat, global CLAUDE.md, vault CLAUDE.md) read
  `index.md`, falling back to `INDEX.md`. The user-level files outside the repos are updated by
  the coordinator in wave 4.
- do-it: at run start writes a stub card (`status: draft`, `x-conclude-it-outcome: open`,
  `x-do-it-run`), conclude-it closes it (status stable + outcome). Path via `ledgerDir()`.

## 9. Per-repo scope (wave 3)

| Repo | Version | Must do |
|---|---|---|
| do-it | 1.2.0 | `core/paths` (module, Python port, vectors, tests); mirror to plugin; `migrate`; `okf-lint`; spine uses `doItHome` (no behaviour change); stub ledger card at run start; pins; README/CHANGELOG |
| plan-it | 5.5.0 | `.plan-it/` → `stageDir('plan')`; gate-check/statechart/tests; OKF frontmatter on generated docs; reads ledger via resolver |
| build-it | 4.4.0 | `.taskstate/` → `build/state`, reports → `build/reports` (JS + Python hooks via `do_it_paths.py`); RUNLOCK either-location rule; OKF on reports |
| review-it | 2.4.0 | `.review-it/` → `review/state`; reads build state/reports via resolver; OKF on reports |
| conclude-it | 2.4.0 | `.conclude-it/` → `conclude/`; ledger OKF cards, `index.md`/`log.md`, INDEX conversion, closes do-it stub cards; sweep paths |
| prompt-it | 1.2.0 | reads every stage via `stageDirActive`; ledger `index.md` fallback `INDEX.md` |
| deploy-it | 1.2.x | adopt the vendored module (1.2.0 has its own resolver; replace in 1.2.1 if needed) |
| reconcile-it | 1.1.x | adopt module for its state path (behaviour unchanged) |
| doc-it | 0.2.0 | `doc-it check okf` (same rules as okf-lint) |
| parallel-lifecycle | patch | update its 3 references |

## 10. Definition of done (per repo)

1. No writer references an old prefix (grep gate in tests: old prefixes allowed only in the
   resolver's legacy table, migration code, CHANGELOG and tests of the fallback).
2. Vendored module byte-identical to canonical; vectors pass.
3. Legacy test: a fixture with only old folders reads AND writes the old folder (nothing split); a fixture with the new folder uses only the new; a lock in either location blocks.
4. OKF: every generated `.md` fixture passes okf-lint.
5. Repo test suite green; `claude plugin validate` green; version + CHANGELOG.
6. No personal info (public repos).

## Amendments

### A1 — fable-it reports keep a sub-folder (accepted 2026-12-17)
`do-it migrate` moves `.fable-it-reports/` to `.do-it/build/reports/fable-it/`, not into `build/reports/` itself
(their `lessons.md`/`report.md` collide with build-it's, as found on a real project), and leaves the link
`.fable-it-reports -> .do-it/build/reports/fable-it`. Resolver unchanged: readers still get `.fable-it-reports` in
`stageDirActive(...).readOnly`, and it resolves through the link.

### A2 — readings of §2–§5 implemented by the resolver (accepted 2026-12-17)
- R1 Anchor: explicit `project` option, else `DO_IT_PROJECT_DIR`, else the caller's `cwd`, else `process.cwd()` (narrowed by A5).
- R2 A relative `DO_IT_HOME` resolves against the project folder.
- R3 Build state follows the current checkout when it is a worktree of the project's repository, else the project's
  checkout. With `DO_IT_HOME` set, build state is `<DO_IT_HOME>/build/state`.
- R4 Legacy `.taskstate` is looked up in that same checkout; every other legacy folder under the main checkout (or
  the project when not in git).
- R5 "The new folder exists" means "in use": it holds at least one entry of the stage owner. For `plan`, only
  plan-it's entries count (`*.state.json`, `state.json`, `SHARED-CONTEXT.md`, `SQUAD-BRIEF.md`, `brand.json`,
  `archive/`, `done/`, `steps/`), because the spine also writes there. An empty new folder never switches a project.
- R6 A legacy name that is a link to the new folder counts as the new folder.
- R7 `.fable-it-reports` is never returned as `dir`; it is listed in a `readOnly` field of `stageDirActive`.
- R8 An unknown stage or unsupported kind throws. Added helpers: `heldLock(stage, file, opts)` (lock in new or legacy
  location), `stageNotice(active)` (the one-line notice), `resolveProject(opts)`.

### A3 — migrate and `.agents/` (accepted 2026-12-17)
`do-it migrate` touches `.agents/` only through the explicit `--ledger` step, which runs conclude-it's converter
(`<conclude-it plugin>/bin/conclude-it.mjs ledger convert --root R`), and never during `--dry-run`. The CLI is
`DO_IT_CONCLUDE_CLI` (a host adapter may export it; the Claude Code adapter picks the newest installed conclude-it
that ships `bin/conclude-it.mjs`), else `conclude-it` on PATH. A `DO_IT_CONCLUDE_CLI` naming a missing file is
reported, never replaced by another copy.

### A4 — sub-project plan folders (accepted 2026-12-17; resolver 1.2.0)
For stage `plan` only, the nearest `.plan-it/` walking up from cwd wins: the walk covers the folders strictly below
the project's main checkout (or project) when cwd is inside it, else strictly below cwd's own checkout toplevel; the
root `.plan-it/` stays the ordinary legacy folder. A nested folder returns `{ dir, legacy: true, nested: true }` with
the notice `sub-project plan folder <dir> in use (do-it migrate leaves nested plan folders in place)`. `do-it migrate`
never moves nested `.plan-it/` folders; it lists them as `nested — left in place` (not a blocker). Folders whose names
start with `.` (legacy archives) and `node_modules` are not searched.

### A5 — the project anchor never captures another repository (accepted 2026-12-17; resolver 1.3.0)
Replaces the §2 example "a model that `cd`s into a nested service repo still resolves the session's workspace home".
1. The host adapter exports `DO_IT_PROJECT_DIR` only when its project folder is inside a git checkout (a session
   opened at a plain workspace parent exports nothing).
2. `DO_IT_PROJECT_DIR` anchors only when cwd is outside git, or inside the same repository (same main checkout) as
   the project. When cwd is inside a different repository (nested or sibling), cwd's repository wins, so D7 holds
   for every repo. An explicit `project` option passed by a caller (e.g. `migrate --root`) still wins; callers pass it only for a
   repository the user named, never to forward the host's project folder. Without `--root`, `migrate` resolves its base
   the same way, so a migrate started in another repository never moves the session project's folders.
