# Changelog

## 1.3.1 — 2026-12-29
doc-it is part of the family: installing do-it installs it, and `/do-it:doc` opens it.

- doc-it moves from optional to required (reverses the K2 ruling of 1.1.0 for doc-it only): it is in the plugin's `dependencies`, and `do-it doctor --install --host <host>` installs it with the rest. init-it and parallel-lifecycle stay optional.
- `/do-it:doc` hands off to `doc-it:doc-it`, like the stage entries. doc-it is not a lifecycle stage: no preset, persona or `it-result` stage changes.
- Pins doc-it 0.2.1, which hides its own `/doc-it:doc-it` entry from the slash menu while do-it is enabled. The other pins are unchanged.
- Installed is not configured: `check archive` and `check expiry` need `.doc-it/config.json` in the project. Until `doc-it init` runs there, conclude-it prints `[skip] doc-it check archive not run: ...`.
- Known limit on Codex and OpenCode: the skills installer copies only doc-it's `SKILL.md`, not its CLI. There, clone DevOtts/doc-it and point `DOC_IT_CLI` at its `scripts/doc-it.mjs`. On Claude Code the CLI comes with the plugin.

## 1.3.0 — 2026-12-23
Resumable test gates: a gate that was killed, or that failed, resumes instead of starting over. Built for jest, vitest and pytest.

- `do-it gate run --scope S --runner jest|vitest|pytest [--resume] [--clean] -- <command>` records each test file's result as it finishes and prints one verdict line that says how many files were reused, from which runs, and how many ran now. `gate results --why FILE` names what made a file run again.
- **What is reused:** on an unchanged tree, every file that passed. Files that failed, were skipped or are flaky run again. On one real vitest suite of 843 files, the second run reused 836 and ran 7 (131 s, then 5 s). On one real pytest suite of 958 files it reused 922 and ran 36 (294 s, then 70 s). For jest only one folder of 68 files was measured (64 reused, 93 s, then 51 s); a full jest suite was not.
- **What is not reused:** any other change reruns the whole leg: a commit, an uncommitted edit, a new file that is not git-ignored, a submodule checkout, a git-ignored `.env*` file. This release does not save time between commits. Rerunning only the tests an edit affects is deferred to 1.4: a narrower rule was built, and review showed it could reuse an outdated PASS in ordinary code.
- `gates.inert` (project settings, empty by default): globs of files that no test reads, for example `docs/**`. Editing them keeps the reuse. It is your assertion; a wrong glob can hide a failure until the nightly run.
- **What the gate cannot see:** git-ignored files not named `.env*`, `.env*` files inside a wholly ignored directory, files under `.do-it/` or `.worktrees/`, files outside the repository, environment variables not listed in `gates.reuse.env`, services and databases, and edits made while a run is in progress. The nightly clean run never reuses results and is the safety net, so declare `gates.nightly`.
- A git repository inside yours that is neither ignored nor a submodule is tracked by its commit and local edits. If it has no commit yet, or holds another repository, nothing is reused and the run warns `submodule-unknown`; add the folder to `.gitignore` to fix it.
- `do-it gate queue -- <command>` admits heavy gates on this machine by available memory, first come first served, and cleans up the process group it started. `gate queue --status` shows who is running and who waits. Known limit: it waits while macOS reports memory pressure "warn", which can also happen when only swap is full; `gate run` goes through the same queue.
- Stages: `gates.on_push`, `gates.on_train_complete` and `gates.nightly` declare the commands for `do-it gate push`, `gate train` and `gate nightly`. A stage with no command prints a visible skip line. `gate schedule --print` prints a nightly schedule and never installs it.
- `do-it gate train --check-tree SHA` tells a deploy whether that exact tree passed the train gate. The `gate-train` step of a run closes only through `gate train`.
- Companion pins are unchanged from 1.2.1.

## 1.2.1 — 2026-12-17
Pins conclude-it 2.4.1: `do-it migrate --ledger` now converts every index format found in real ledgers (repo-root-prefixed links, list-format indexes, mixed table + list) without broken links or duplicate entries, and `conclude-it ledger convert --repair` fixes an index written by 2.4.0.

## 1.2.0 — 2026-12-17
One home: every stage of the family keeps its files under one `.do-it/` folder (one-home CONTRACT v1.0).

- `core/paths/do-it-paths.mjs`: the canonical path resolver (`doItHome`, `stageDir`, `legacyDirs`, `stageDirActive`, `heldLock`, `ledgerDir`, `ensureDir`), zero dependencies. `core/paths/do_it_paths.py` is the Python port. Both pass the golden vectors in `core/paths/vectors.json` (20 fixture cases, Python checked on 3.9 and 3.15), run by `core/paths/test/vectors-runner.mjs`. Module version 1.3.0: plan's new folder counts as in use only when it holds plan-it's own files, so the spine's `READINESS.json` and friends never pull a project off `.plan-it/`; a sub-project `.plan-it/` nearest to the working folder wins for plan (`nested: true`, amendment A4); `stageNotice()` gives the one-line notice. Companions vendor the module byte-identical; the plugin carries it at `plugins/do-it/lib/do-it-paths.mjs`.
- Legacy folders keep working: a project that has only `.plan-it/`, `.taskstate/`, `.build-it-reports/`, `.review-it/`, `.deploy-it/` or `.conclude-it/` reads and writes there, one whole folder at a time, never split. `.fable-it-reports/` is read only. A lock is held when it exists in either location.
- The spine computes its home through the resolver (same result as before). `DO_IT_PROJECT_DIR` anchors the home to the project folder, but never across repositories: from inside another repo (nested or sibling) that repo's own home wins (amendment A5). The Claude Code SessionStart hook exports it, only when the host's project folder is a git checkout, for the Bash tool, and the Stop and PreToolUse hooks hand it to the spine, so both resolve the same home. `init` writes its `.gitignore` lines next to that home.
- `do-it migrate [--dry-run|--apply] [--root DIR] [--no-links] [--ledger]`: moves the legacy folders under `.do-it/` (`git mv` for tracked files, rename for the rest), merges into an existing target only when the bytes match, moves `.fable-it-reports/` into `build/reports/fable-it/` (A1), lists sub-project `.plan-it/` folders and leaves them in place (A4), refuses on a conflict, a held lock or a building run, leaves links at the old names, rewrites `.gitignore` idempotently and records `.do-it/migrate.json`. The dry run is the default and writes nothing; `--list-blockers` shows each held lock and building run with its age. `--ledger` runs `conclude-it ledger convert --root R` (never during a dry run): `DO_IT_CONCLUDE_CLI` names conclude-it's `bin/conclude-it.mjs` (the Claude Code SessionStart hook exports the newest installed one), else `conclude-it` on PATH. The older copy-only `doctor --migrate` is retired: it copies nothing, prints a pointer to `do-it migrate` and exits 2.
- `scripts/okf-lint.mjs` (also in the plugin): checks generated Markdown against the family's OKF v0.3 profile (frontmatter at line 1 that parses, a non-empty `type`, reserved `index.md`/`log.md`, log dates newest first). A file passed by name must be a concept; in a walked folder a file without `type` only warns. A grep gate (T-OH-G01) keeps old folder names out of do-it's own code.
- `do-it start` writes a draft OKF Session Card to `.agents/history/<alias>/` (`DO_IT_ALIAS`, else `do-it`) with `x-do-it-run`; conclude-it closes it. Secret values are redacted from the card and its file name. `DO_IT_LEDGER_CARD=0` turns it off. `start` reports `DO_IT_RUN_ID` and appends `export DO_IT_RUN_ID=<id>` to the file named by `DO_IT_ENV_FILE` (the Claude Code SessionStart hook names its env file), which is how conclude-it finds the stub to close.
- Pins (all at their one-home releases): prompt-it 1.2.0, plan-it 5.5.0, build-it 4.4.0, review-it 2.4.0, deploy-it 1.3.0, conclude-it 2.4.0, reconcile-it 1.1.1, parallel-lifecycle 1.0.1, init-it 0.2.0, doc-it 0.2.0.

## 1.1.4 — 2026-12-17
A safety fix for reconcile, and the deploy-it setup interview.

- Reconcile workspace boundary: `scripts/reconcile.mjs` (the `reconcile` preset) treats `--root` as the boundary. A root that is `/`, the home directory or an ancestor of it, or a non-repo folder holding several workspaces is refused (exit 2, `ROOT_TOO_WIDE`) unless `--allow-wide`. `scan` records `workspace_root` and returns the repo list; worktrees and rows outside the root are foreign (planned as review, skipped at apply as `SKIPPED_OUTSIDE_WORKSPACE`); plan and apply refuse a state without `workspace_root`. The reconciler persona shows the root and repo list before plan. Tests RB-01..07.
- reconcile-it 1.1.1 brings the same boundary to `/do-it:reconcile`.
- deploy-it 1.2.0: first-run setup (discover, one batched interview, `.do-it/deploy/adapter.json` + OKF `profile.md`, verify-only dry run; nothing deploys during setup).
- Pins: deploy-it 1.2.0, reconcile-it 1.1.1 (marketplace refs `v1.2.0`, `v1.1.1`).

## 1.1.3 — 2026-12-17
deploy-it and reconcile-it join the family as full dependencies.

- deploy-it 1.1.0 and reconcile-it 1.1.0 are now public and listed in the devotts marketplace (git-subdir sources, refs `v1.1.0`). They are `required` in `companions.json` and in the plugin's `dependencies`, so installing `do-it@devotts` brings all seven stages (T-R2-04, T-R2-11).
- `/do-it:deploy` and `/do-it:reconcile` fall back to `/plugin install <name>@devotts`, like the other stages; the private-repo instructions from 1.1.2 are gone (T-SE-03).
- Both companions ship the same SessionStart menu hook as the others, so while do-it is enabled their own commands hide and each stage shows once as `/do-it:<stage>`.
- README: the family table links both repositories; the install note lists seven dependencies.

## 1.1.2 — 2026-12-17
Short stage commands, an unambiguous hand-off, and F1.

- Short names: the stage entries are now `/do-it:prompt`, `/do-it:plan`, `/do-it:build`, `/do-it:review`, `/do-it:deploy`, `/do-it:conclude` and `/do-it:reconcile` (folders `plugins/do-it/skills/<short>/`). The 1.1.1 names (`/do-it:plan-it` and the rest) are gone, with no aliases. T-SE-01 maps each short name to its it-result stage.
- Qualified hand-off: each entry invokes only the fully qualified companion skill `<stage>:<stage>` (for example `plan-it:plan-it`) and never the bare name. In a real run `/do-it:prompt-it` also tried bare `prompt-it`, which matched user and claude.ai skills of the same name and was refused as ambiguous. T-SE-02 asserts the qualified form.
- Install fallback: when the companion is missing, the entry names a command that installs the qualified skill: `/plugin install <name>@devotts` for the required companions; for deploy-it and reconcile-it, which are optional and not in the devotts marketplace, their own marketplace (`/plugin marketplace add DevOtts/deploy-it`, `/plugin install deploy-it@devotts-deploy-it`; `DevOtts/reconcile-it`, `reconcile-it@reconcile-it`; both repositories are private). The old text offered `do-it doctor --install`, which without `--host` installs only the `do-it` command (T-SE-03).
- F1 (known since 1.1.0): the plugin now ships `companions.json` (mirror pair from `core/companions.json`). The spine looks for it next to its own folder, so `doctor --install --host <host>` failed with `INSTALL_NO_COMPANIONS` from every installed copy. T-F1-01..03 run it from a plugin-only copy with a scratch HOME and cwd, and go red without the file. `SKILL.md` now says `doctor --install` needs `--host` to install companions.
- Quieter menu: build-it 4.3.1, review-it 2.3.1 and conclude-it 2.3.1 extend their SessionStart hook to the helper skills (build-it: iterate, launch, full-qa, chrome-cdp-control; review-it: pr-review, side-effects, deploy-verify; conclude-it: session-debrief), hidden while do-it is enabled.
- Sibling pins: build-it 4.3.1, review-it 2.3.1, conclude-it 2.3.1 (marketplace refs `v4.3.1`, `v2.3.1`, `v2.3.1`); prompt-it 1.1.1, plan-it 5.4.0 and the others unchanged.

## 1.1.1 — 2026-12-17
Stage entries and a quieter slash menu. Patch number because 1.2.0 is reserved for resumable test gates (RTG).

- `/do-it:<stage>` entry skills: `prompt-it`, `plan-it`, `build-it`, `review-it`, `deploy-it`, `conclude-it` and `reconcile-it` each get a thin skill in `plugins/do-it/skills/<stage>/` that hands off to the companion skill, so a single stage can be called from the do-it namespace. It does not start a full run; it offers `/do-it:do-it` for the stages after it. T-SE-01/02 (`tests/plugin/stage-entries.test.mjs`) keep the set equal to the it-result stage enum.
- Companion menus: prompt-it 1.1.1, plan-it 5.4.0, build-it 4.3.0, review-it 2.3.0 and conclude-it 2.3.0 ship a SessionStart hook that hides their lifecycle skill from the slash menu while do-it is installed and enabled (the `/do-it:<stage>` entry replaces it) and restores it when do-it is absent or disabled. Standalone installs keep their command. `IT_COMPANION_MENU=show|hide` overrides.
- Marketplace: every sibling entry now uses a `git-subdir` source (`url`, `path: plugins/<name>`, `ref: v<version>`). The previous whole-repo `github` source made the host load only each sibling's root `SKILL.md`: plan-it's guard hook and the extra skills of build-it (iterate, launch, full-qa, chrome-cdp-control), review-it (pr-review, side-effects, deploy-verify) and conclude-it (session-debrief) were never loaded. T-R2-03 asserts the new shape.
- Sibling pins: prompt-it 1.1.1, plan-it 5.4.0, build-it 4.3.0, review-it 2.3.0, conclude-it 2.3.0; the others are unchanged.
- Also on main since 1.1.0 and included here: the resumable test gates plan package (PR #15) and its first delivered slices, W1 and S1 (PRs #27, #28; CP-01 PASS). RTG is not complete; it ships as 1.2.0.

## 1.1.0 — 2026-11-09
Trust and fixes release (D7; resumable test gates ship separately as 1.2.0). Summary by epic first, then the detail.

Summary
- S1 stop-gate ownership: the stop gate gates only the session that owns a run. D9 keeps the cwd fallback only for runs that also have no session id. D10 adds `do-it pack withdraw --by stop-gate` (marks unanswered stop-gate questions `withdrawn`, kept, never deleted; answered ones untouched). The session id comes from the host (`DO_IT_SESSION_ENV`), not from a hand-exported variable. `resume --run <id> --take-over` is required to re-bind a run owned by another non-null session (X25, owner-approved X27). A per-session registry at `~/.do-it/sessions` lets the hook find a session's runs. CP-03 hardening rounds R4 to R10 (details below).
- E1 host isolation: R3, D2. Integration code lives under `hosts/<name>/`, core names no host (G-12). Engine is labelled "Experimental: server side declined (PR #727, 2026-10-29)" in the README, hero alt text, `SKILL.md` and `hosts/engine/README.md`; G-9 keeps the table honest.
- H1 `check-pins --tags`: G-3, D3 (prompt-it v1.0.0 tag), D4 (marketplace entries pin each sibling with `ref: "v<version>"`). `check-pins --marketplace` also compares the version labels with `companions.json`.
- B1 board truth: `status-write view --json` reports `stale`, and the fixture test `tests/status/b1-stale.test.mjs` proves a board that no longer matches its plan is shown as stale (X16).
- K2 optional companions: init-it (D1, public, 0.1.0) and doc-it (D11, public, 0.1.0) are listed in `companions.json` and the marketplace as `required: false`. D14: when doc-it is missing, consumers print `[skip] doc-it not installed: <check>`, never report that check as PASS and never fail (X10 says how doc-it is found).
- Pre-tag hardening: N1 dormant host settings (the 1.0.5 shape, `state.backend` local plus a dormant `state.<host>` block, stays valid in repo and installed layouts); drift guards for the bundle, the mirror and the version files.
- Sibling pins: prompt-it 1.0.0, plan-it 5.3.0, build-it 4.2.0, review-it 2.2.0, conclude-it 2.2.0, parallel-lifecycle 1.0.0, deploy-it 1.0.0, reconcile-it 1.0.1, init-it 0.1.0, doc-it 0.1.0. Marketplace refs `v<version>` for every sibling it lists (X4, D4, H1-04).
- Proposed CONTRACT amendments A3 to A16 (proposed, owner-approved A9 to A12, X27): T-S1-05b legacy-only, the spine parks and the hook does not, `gate escalate --reason`, the per-session registry. A3 to A5 cover `resume --take-over`. The rest are proposals awaiting the owner.

Detail: host integrations stay isolated under `hosts/` (epic E1, ruling R3, decision D2).
- The Engine state store moved out of core: `core/state-stores/engine.mjs`, `engine-drivers/*` and their tests now live in `hosts/engine/state-store/`, with their CLI commands (`driver`, `config`) and the conformance target. `core/state-stores/index.mjs` keeps `local-fs` and `git-branch` and loads any other backend from the `state_store` entry of `hosts/<name>/adapter.manifest.json`; a backend whose host folder is missing fails with `DRIVER_UNKNOWN` naming the host.
- Settings: `state.backend` stays; `state.<backend>` is one object keyed by the backend name, validated by the host's own schema (`hosts/engine/state-store/settings.schema.json`). The `engine` default is gone from core; existing `state.engine.blobs` files stay valid. No new top-level settings key (G-8). `--set state.<backend>.<key>=value` reaches the host schema.
- The G-12 scan gains the word `engine` and covers `core/` and `scripts/` (T-E1-01); deleting `hosts/engine/` leaves every core suite green (tests/hosts/isolation.test.mjs).
- The host tables in the README and the generated `SKILL.md` are built from `hosts/*/adapter.manifest.json` (`level`, `server_side`, `status_label`) by `scripts/hosts-table.mjs`; `check-readme.mjs --hosts` fails when a host folder has no row or a host whose server side is declined is listed as Supported (G-4).
- D2: Engine shows as "Experimental: server side declined (PR #727, 2026-10-29)" in the README table, the hero alt text, `SKILL.md` and `hosts/engine/README.md`. The adapter is kept; no redesign.
- The Engine live case T-R4-05 moved from `tests/e2e/r4.test.mjs` to `hosts/engine/tests/`.
- Stop gate (CP-03 R8-S1-M15): the gate fails open only when a run's `state.json` cannot be read. When the state was read and the run has open rows, a refusal whose own bookkeeping cannot be written (`STATE_TOO_LARGE`, a read-only run folder, any write error) is still `STOP_REFUSED` (hook exit 2). The answer lists the error in `unwritable` and carries `refusal_uncounted: true` and `uncounted_runs`. Patience cannot advance without a write, so such a run is refused on every stop and never parked by the gate until the write error is fixed or its rows close.
- Stop gate (CP-03 R9-S1-M16): at patience the gate test-serialises the parked state (schema, cap) before it adds the park question, so a park that fails that check adds nothing to the owner pack. The owner pack dedupes on the stored (redacted) text, and the gate never adds a second park question while the run still has an open one it wrote.
- Stop gate (CP-03 R10-S1-M17): the park question is deduped only against open questions (not withdrawn, not answered). A park after the owner answered the last park question asks again, even with the same open rows, and its `stop_parked` event names the new question.
- Stop gate (CP-03 R10 L-d): a park that reuses the gate's still-open question rewrites its text to the current open rows.
- Stop gate (CP-03 R10 L-g): an `answers.json` that cannot be read no longer makes every park fail. For the park it counts as no answers (so an answered park question still counts as open and is reused), and the `stop_parked` event carries `answers_error`.
- Known limit (CP-03 R9 L-a): an uncounted refusal never parks. An unattended session is refused on every stop until the write fault (ENOSPC, EACCES, `STATE_TOO_LARGE`) is fixed; each refusal prints the cause.
- Stop gate (CP-03 R9 L-b): when `.do-it/runs` exists but cannot be listed, the hook gates the runs the session registry names there (looked up by path) and reports `runs_unlistable` on stderr. A run the registry does not name is not seen.
- Known limit (CP-03 R10 L-e): the gate trusts its own `stop_parked` events. A hand-written event that names a stage question makes the gate treat that question as its park question: a park then adds no question of its own, and `pack withdraw --by stop-gate` withdraws it. The stage question's text is never rewritten.
- Known limit (CP-03 R10 L-f): a state write that fails on I/O (a read-only `state.json`, a disk filling between two writes) after the park question was added leaves one open park question on a run that is not parked. It is never more than one, and the next stop that can write parks the run and reuses it.
- Known limit (CP-03 R4-S1-M7, R9 L-c): when the session registry cannot be written at `start`, the run gates only from its own cwd.
- `doctor --install --dry-run` without `--host` reports the plan (`INSTALL_PLANNED`) and writes nothing (CP-04 part A, D1).
- Headroom: `gate build` accepts a plan only when the state and the finish line it seeds are at most the state cap less 1 MiB (`STATE_ACCEPT_CAP`), measured as written (after redaction). `record` accepts a result file up to the same limit (CP-03 R8-S1-M15).

## 1.0.5
Four frictions from the BCL r11 run (backlog note do-it-plugin-friction-from-bcl-r11).
- Stop gate run scope: `start` records the owning session and cwd on the run; the Stop hook passes its session and cwd to `gate stop`, which gates only the run they own (and parks only that run). Runs written before this have no owner and stay gated for everyone.
- Multi-round checkpoint files: the last re-review/round section decides, or an explicit `Final verdict:` line. A flat file with both PASS and FAIL is still contradictory.
- `it-result` status aliases `done`, `pass`, `success` are recorded as `ok`. Any other word is still `RESULT_INVALID`.
- A package row closes by itself when every `T-<slice>-<n>` case row is terminal: DONE if all DONE, else BLOCKED naming the rest.

## 1.0.4
- Merge model (H-22). A program whose slices merge to main one by one could never merge, because the adversarial and pre-merge reviews cover every wave and can only run after the last. Policy section 3b and decision D20: plan-it 5.2.0 takes `merge_model: incremental`, writes no `pre-merge`, and the closing reviews gate `release`. The spine already read gates from each checkpoint, so a block without `pre-merge` is accepted as is.
- `due --at merge` and `due --at release` list every checkpoint that gates that action (build-it 4.1.3, H-27).
- Companion pins: plan-it 5.2.0, build-it 4.1.3. review-it 2.1.1, conclude-it 2.1.1, prompt-it 1.0.0, parallel-lifecycle 1.0.0, deploy-it unchanged.

## 1.0.3
- Checkpoints, second fix from the first real run. A checkpoint no longer holds the start of the work it covers (H-21): with W0 covered, a W0 slice that needs another W0 slice waited on a review that only runs after W0 ends, so the wave could never finish. It holds the slices outside the covered work that depend on it, and the promotion of that work. `due --at merge` and `due --at release` returned the wrong checkpoint or none (H-22); they are now aliases of the `pre-merge` and `pre-release` kinds. Both fixes are in build-it 4.1.2; the policy states the rule, with decision D19.
- plan-it 5.1.2 (H-23): the glossary check no longer reads a `STATUS.md` generated from `status.json` as prose (47 false unknown ids on the real package).
- Companion pins: plan-it 5.1.2, build-it 4.1.2. review-it 2.1.1, conclude-it 2.1.1, prompt-it 1.0.0, parallel-lifecycle 1.0.0, deploy-it 1.0.0 and reconcile-it 1.0.0 are unchanged.
- Known limits: `gate` needs each slice to carry its `wave` to resolve a wave checkpoint, and exits 1 saying so when it does not. A `verified` status row is still a claim, not proof.

## 1.0.2
- Checkpoints no longer serialize the waves. A wave checkpoint holds only the slices that depend on the reviewed work and the promotion of that work, never independent slices (checkpoint items gain `gates` and `covers`, slices gain `wave`; build-it 4.1.1 adds `checkpoints.mjs gate`, plan-it 5.1.1 emits the fields). Older READINESS files are read with the corrected meaning. Policy rewritten, with decisions D13 to D18, in `docs/implementation/do-it-next/CHECKPOINT-POLICY.md`; tests T-CP-05 to T-CP-10.
- Fix to 1.0.1: the `checkpoint:CP-NN` finish-line row closed for any existing evidence file, without reading the verdict, so a checkpoint could count as satisfied with no PASS. It now closes only when the evidence is that checkpoint's verdict file and the file passes the same rule build-it reads (one overall verdict, code blocks and comments ignored, PASS with FAIL is not a pass); otherwise the row stays OPEN and `record` answers `CHECKPOINT_NOT_PASS`.
- `gate build` rejects a `depends_on` cycle (READINESS_INVALID with the cycle printed) instead of leaving the slices unrunnable with no explanation.
- Marketplace: the version labels of the siblings equal the pins in `companions.json` (they showed old versions on a real install), and `check-pins --marketplace` fails on that drift.
- Companion pins: plan-it 5.1.1, build-it 4.1.1, review-it 2.1.1, conclude-it 2.1.1. prompt-it, parallel-lifecycle, deploy-it and reconcile-it are unchanged. plan-it, review-it and conclude-it now name their marketplace after themselves, so `devotts` is only this hub.
- README: the version badge the header check requires once a release exists.
- Known limits: `gate` needs each slice to carry its `wave` to resolve a wave checkpoint, and exits 1 saying so when it does not. A `verified` status row is still a claim, not proof.

## 1.0.1
- Review checkpoints: plan-it decides the number and position of review-it checkpoints from size, complexity and importance and records it in `READINESS.json`; the spine reads it and a run does not close without each checkpoint's PASS verdict, as a `checkpoint:CP-NN` finish-line row. Policy in `docs/implementation/do-it-next/CHECKPOINT-POLICY.md`; tests T-CP-01 to T-CP-04.
- Status tracking: the harness-status-tracking board and the program board (`docs/implementation/do-it-next/status.json`, migrated from `delivery/STATUS.md` and marked approximate) are written through build-it's status writer. 41 of the 42 binding status cases are verified against real artifacts; the stale half of T-B-20 is parked until a commit lands more than 24 hours after the board.
- Companion pins: plan-it 5.1.0, build-it 4.1.0, review-it 2.1.0, conclude-it 2.1.0. prompt-it 1.0.0, parallel-lifecycle 1.0.0, deploy-it 1.0.0 and reconcile-it 1.0.0 are unchanged. Those four siblings had been moved to 5.0.0, 4.0.0, 2.0.0 and 2.0.0 on main without a tag or GitHub Release; they are now published.
- README: animated header and outro in the her0 style, each with a `prefers-reduced-motion` poster, and `assets/marketing/` with the animations, their layers and the Remotion source. `scripts/check-readme.mjs` now accepts `<picture>` and `<source>`.
- Known limits: a `verified` status row is a claim, not proof. The README animations use third-party meme clips of a real person whose rights are not cleared. The repo stays private.

## 1.0.0
- do-it v1 built against CONTRACT v1.1: 20 epics (S1-S5, P1-P4, H0-H3, N1-N3, R1-R4), 352 test cases. 347 VERIFIED, 5 IMPLEMENTED-NOT-VERIFIED (live aws/op access; Engine W3 pipeline and drain not installed), 0 BLOCKED.
- Spine: single-file Node spine (`core/spine/do-it.mjs`) with init, start, next, record, gate, answer, handoff, resume, park, status, meter, doctor. `it-result/1` written atomically at every stage.
- Hosts: claude-code, codex, opencode, engine adapters on one interface. Engine adapter wired to the Engine hooks (ask cards, x_do_it step metadata, card inject and state, run rows) via PR #727.
- Companion pins: prompt-it 1.0.0, plan-it 5.0.0, build-it 4.0.0, review-it 2.0.0, conclude-it 2.0.0, parallel-lifecycle 1.0.0, deploy-it 1.0.0, reconcile-it 1.0.0.
- README: animated hero, pipeline and four use-case visuals; figures come from measured fixtures only.
- Repo is private; public visibility is a separate, later decision.

## 0.1.0 (unreleased)
- Plugin shell, `devotts` marketplace entry, pinned companion ledger, generated root `SKILL.md`, mirror parity check (epic R2).
