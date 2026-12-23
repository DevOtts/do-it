# CONTRACT: resumable-test-gates

**Version:** v2.3 · 2026-12-23 (v1.1 ratified 2026-11-06; later amendments in §11) · run `resumable-test-gates` (do-it run r-20261106-130657-7ff2) · final, ratified by Fernando Ott at G4 on 2026-11-06
Legend: G-n governance rule · T-<EID>-NN test case · Wn wave · Rn default · Dn ruling — see GLOSSARY.md

**Pinning:** grounded on DevOtts/do-it `origin/main` d38cedbee0e3e63e8c03b1e51f7ac2bbec4bfb71 (do-it 1.0.5). The pilot
consumer's shas are in `research/` (evidence only). Release: **do-it 1.2.0**, built on top of 1.1.0 (the peer plan
`docs/implementation/do-it-1.1/`, TRUST + harness-status-tracking); the build branches from `main` after 1.1.0 merges.

This is the law for every squad and for the build. Explanation lives in `docs/02` and `docs/03`. Rulings D1 to D5 and
defaults R1 to R24 are in `DECISIONS.md`. Cross-cutting findings fold back as dated amendments (v1.0 to v1.1).

## 1. Vocabulary

- **Gate results store** (the README's "ledger"; R1): the append-only per-repository file set under
  `{git-common-dir}/do-it/gate-results/`. Never called "ledger" in code, schema or CLI.
- **Row**: one JSON line of `results.jsonl`. **Fold**: the per-file state computed from rows (model M1).
- **Key**: `sha256` of the `rtg-key/1` manifest of one test file. **Component**: one manifest line group (gate, runner,
  core, installed, env, platform, class, tree, dep).
- **Scope** (R2): `edit` (D1 T0), `push` (T1), `train` (T2), `nightly` (T3). Inside do-it, T1/T2/T3 mean model tiers only.
- **Composed verdict**: a verdict where at least one file's PASS was reused from an earlier run. **Fresh verdict**: none
  reused. **Clean run**: a run that reads no rows (`--clean`, always for `nightly`).
- **NEVER set**: files matching `gates.reuse.always_run` or `gates.reuse.never_reuse`; always run fresh.
- **Queue**: the per-machine admission primitive `do-it gate queue`. **Holder**: an admitted gate. **Ticket**: a waiter.
- **Train**: the set of planned slices of one do-it run. **Train complete**: R12.

## 2. Schemas

**2.1 Row** `do-it-gate-result/1` (`core/schemas/gate-result.1.schema.json`, embedded by `build.mjs`). Fields:
`schema` (const), `type` (enum `start|finish|run_start|run_end|clean`), `run_id` (pattern `^g-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$`),
`at` (ISO UTC), `file` (repo-relative POSIX, absent on run rows), `leg` (string, default `unit`), `scope` (enum §4),
`key` (64 hex, finish/start), `components` (object: gate, runner, core, installed, env, platform, deps as 64 hex;
`class` enum `NARROW|WIDE`; `tree` 64 hex when WIDE), `result` (enum `PASS|FAIL|SKIPPED|DESELECTED`, finish only),
`retried` (bool), `counts` {passed, failed, skipped, pending} (pending = jest `todo` or pytest xfail) (integers), `exec_error` (bool), `duration_ms` (integer),
`failure_ref` (string or null, `failures/{sha256}.txt`), `clean` (bool), `tree_dirty` (bool), `tainted` and `reason`
and `verdict` (run_end only), `crc` (16 hex). `additionalProperties: false`. Serialized size ≤ 4096 bytes.
`crc` = first 16 hex of sha256 over the spine `canonicalJson` of the row without `crc`; the Python plugin reproduces it
with `json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)`.

**2.2 Key manifest** `rtg-key/1`: UTF-8, LF, tab-separated, header line `rtg-key/1` then lines sorted by UTF-8 byte
order: `gate`, `runner {name}@{version} {argv-sha}`, `core`, `installed`, `env {NAME} {hmac|-|*}` per declared name and
env file, `platform`, `class`, `tree` (WIDE only), `dep {path} {sha256|-}` per closure member. File hash = sha256 of raw
bytes; symlinks hashed through the target with the repo-relative realpath recorded; missing = `-`. HMAC key = 32 bytes in
`gate-results/.salt`, mode 0600. The `gate` component = sha256 of the adapter, fingerprint and store source files, never
a hand-bumped integer.

**2.3 CORE set**: runner config files; every module the config references (setupFiles, setupFilesAfterEnv, globalSetup,
globalTeardown, reporters, transformer, testEnvironment) with its closure; `tsconfig*.json`; every `conftest.py`;
`**/__mocks__/**`; vitest `forceRerunTriggers`; `gates.reuse.core` globs; the gate code. Any CORE change changes every key.

**2.4 Settings** `gates` block (in `settings.schema.json` and `SETTINGS_DEFAULTS`, every leaf null or empty):
`on_push`, `on_train_complete`, `nightly` (string or null); `peak_mb` (integer ≥ 1 or null); `reuse.core`,
`reuse.always_run`, `reuse.never_reuse`, `reuse.env`, `reuse.env_files` (arrays of strings); `queue.budget_pct`
(1–90, default 60), `queue.timeout_s` (≥ 1, default 14400), `queue.swap_used_max_mb` (integer or null). `queue.*` is read
from the global layer only.

**2.5 Queue files** under `{HOME}/.do-it/queue/`: `.lock/` (mkdir lock, `owner.json`), `seq` (monotonic counter),
`tickets/{seq}-{pid}.json` and `holders/{seq}-{pid}.json` with `{seq, pid, pid_start, pgid, cwd, repo, label, peak_mb,
enqueued_at, admitted_at}`. Liveness = `process.kill(pid, 0)` succeeds AND the process start time equals `pid_start`.

**2.6 Train verdict** `runs/{run_id}/gate-train.json`: `{tree_sha, branch, verdict_line, source_runs[], at}`; finish-line
row id `gate-train:{run_id}`.

## 3. Interface contract

| Command | Run-bound | Does | Exit |
|---|---|---|---|
| `do-it gate run --scope S --runner R [--resume] [--clean] [--leg L] [--json] -- argv` | no | select, skip reusable files, run, write rows, print one verdict line (§4.3) | 0 pass, 1 fail, 3 blocked |
| `do-it gate results [--why FILE] [--json]` | no | print folds; `--why` names the changed component | 0 |
| `do-it gate queue [--peak-mb N] [--label T] [--timeout-s N] -- command` | no | admit (R13), run the command in its own process group, clean up, release | command's exit, or 3 on WAIT_TIMEOUT |
| `do-it gate queue --status` | no | print holders and FIFO with reasons | 0 |
| `do-it gate train [--run ID]` | yes | R12 detection; run `gates.on_train_complete` under the queue in a scratch worktree at the target SHA; write §2.6 | 0, 1, 3 (TRAIN_INCOMPLETE) |
| `do-it gate nightly` | no | run `gates.nightly` under the queue (implies clean) | 0, 1, 3 |
| `do-it gate schedule --print` | no | print launchd plist and crontab text for `nightly`; never installs | 0 |

`--resume` and `--clean` are added to `BOOL_FLAGS` (`cli.mjs:29`). `--resume` with `--clean` is a usage error. Existing
`gate verify|conclude|advance|build|stop|route|ceiling` are unchanged. Adapter files: `core/gates/adapters/jest/`
(`reporter.cjs`, `filter.cjs`, `closure.cjs`), `core/gates/adapters/pytest/do_it_gate.py`,
`core/gates/adapters/vitest/reporter.mjs`. Adapters write rows only through the documented row format and read the
store only to decide skips; the spine computes core, installed, env and platform components and passes them to the
adapter in a manifest file named by `--manifest` (jest/vitest) or `--do-it-manifest` (pytest).

## 4. Enums and constants

- 4.1 Scopes: `edit, push, train, nightly`. Row types and results: §2.1.
- 4.2 Fold states: NEVER_RUN, RUNNING, PASS, FAIL, SKIPPED, FLAKY, KILLED, SUSPECT_KILLER, UNSTABLE_UNDER_REUSE,
  EXPIRED, CORRUPT.
- 4.3 Verdict tokens: `[COMPOSED {scope}: …]`, `[FRESH {scope}: …]`, `[FAIL {scope}: …]`, `[skip] {stage}: no gate
  declared`, `[WAIT-TIMEOUT] gate-queue: …`. Composed and fresh lines carry: files passed/total, reused count, number of
  source runs, oldest reused timestamp, ran-now count, skipped count, flaky-excluded count, `run=` id, and the dirty
  suffix ` · for WORKING TREE (dirty), not {sha}` when R11 applies. A bare `[OK]` is never printed by `gate run`.
- 4.4 Outcomes (`--json`): GATE_PASS_COMPOSED, GATE_PASS_FRESH, GATE_FAIL, GATE_SKIP_NO_GATE, GATE_WAIT_TIMEOUT,
  GATE_INTERRUPTED, TRAIN_INCOMPLETE.
- 4.5 Constants: reuse TTL 24 h or since the last clean run, whichever is shorter (R9); FLAKY clears after 2 consecutive
  passes (R18); UNSTABLE lasts 7 days (R18); SUSPECT_KILLER after 2 kills on one key; queue poll 2 s; swap-out window
  5 s; default budget 60% of RAM; default queue timeout 14400 s; row ≤ 4096 bytes.
- 4.6 WIDE patterns (Node): `readFileSync|readdirSync|glob|execSync|spawnSync|execFileSync|child_process|git `;
  (Python): `open(|subprocess|Path(|glob|os.listdir`.

## 5. Repo ownership and branch conventions

| Lane | Squad | Owns (only these paths) | Branch |
|---|---|---|---|
| store | SQ-A1 | `core/spine/src/gate-results.mjs`, `gate-fingerprint.mjs`, `core/schemas/gate-result.1.schema.json`, `core/spine/test/g1/**` | `epic/L1-store`, `epic/F1-fingerprint` |
| verdict | SQ-A2 | `core/spine/src/gate-run.mjs`, `gate-verdict.mjs`, `core/spine/src/cli.mjs` (gate subcommand table), `core/spine/test/g2/**` | `epic/V1-gate-run`, `epic/V2-clean-flaky` |
| adapters | SQ-B | `core/gates/adapters/**`, `core/gates/tests/**`, the mirror-manifest row for `core/gates` | `epic/A1-jest`, `epic/A2-pytest`, `epic/A3-vitest` |
| queue | SQ-C | `core/spine/src/gate-queue.mjs`, `gate-signals.mjs`, `core/spine/test/g3/**` | `epic/Q1-admission`, `epic/Q2-cleanup` |
| stages | SQ-D | `core/spine/src/settings.mjs`, `init.mjs`, `core/schemas/settings.schema.json`, `core/spine/src/gate-train.mjs`, `gate-schedule.mjs`, `core/pipelines/{feature,drain}.yaml` and their tests, `core/spine/test/g4/**`, do-it `docs/03-data-model-and-contract.md` | `epic/S1-settings`, `epic/S2-stages` |

`cli.mjs` is edited only in the verdict lane: V1 adds the subcommand table with all six entries dispatching to
`gateRunCmd`, `gateResultsCmd` (verdict lane), `gateQueueCmd` (queue lane), `gateTrainCmd`, `gateNightlyCmd`,
`gateScheduleCmd` (stages lane). After any `core/spine/src` change: `node core/spine/build.mjs` then
`node scripts/sync-mirror.mjs --write`. do-it work branches from `main` of DevOtts/do-it. Adoption by a consumer repo is
that repo's own program, built against the frozen 1.2.0 CONTRACT (R3).

## 6. Fallbacks (capability missing)

- No store, unreadable store, CRC failure, resolver crash, unresolved repo-local import, unknown component: the file
  runs (G-1).
- Adapter missing for the runner: `gate run` runs the runner unchanged, writes no rows and prints a `[FRESH …]` line
  with `reuse unavailable: no adapter`.
- Memory signals unreadable (unknown OS, sysctl error): budget-only admission with
  `[gate-queue] memory signals unavailable: budget-only admission`.
- vitest module-graph walk throws: that file is never reusable in this run.
- Python missing for the pytest plugin, or plugin import error: pytest runs unchanged; no rows.

## 7. Definition of shipped

An epic ships when 100% of its Test Contract passes with evidence, `gate-check handoff` and `adversary` are clean, the
bundle builds (`node core/spine/build.mjs`) and the mirror is in sync (`node scripts/sync-mirror.mjs --check` exit 0),
and no case tagged `[REAL]` passed on a mock. A `[REAL]` case whose target is unreachable is IMPLEMENTED-NOT-VERIFIED.

## 8. Core-logic models

Full tables in `docs/03` §6; frozen here.

**M1 result-row fold.**
NEVER_RUN --> RUNNING --> PASS
RUNNING --> FAIL ; RUNNING --> SKIPPED ; RUNNING --> FLAKY (retried pass) ; RUNNING --> KILLED (owner dead, no finish)
KILLED --> NEVER_RUN (resume) ; KILLED --> SUSPECT_KILLER (second kill on one key)
PASS --> NEVER_RUN (key changed) ; PASS --> EXPIRED (TTL) ; EXPIRED --> NEVER_RUN
PASS --> FLAKY (fail on same key) ; FAIL --> FLAKY (pass on same key) ; FAIL --> NEVER_RUN (fix changes key)
FLAKY --> PASS (two consecutive passes) ; PASS --> UNSTABLE_UNDER_REUSE (clean run disagrees) ; UNSTABLE_UNDER_REUSE --> PASS (7 days and two clean passes)
CORRUPT --> NEVER_RUN (row ignored)

**M2 gate run.**
QUEUED --> ADMITTED --> SELECTING --> RUNNING --> COMPOSING --> PASSED
COMPOSING --> FAILED ; SELECTING --> FAILED (fallback cannot start)
RUNNING --> INTERRUPTED (signal, kill, OOM, tool timeout) ; INTERRUPTED --> RESUMED (next resume) ; RESUMED --> RUNNING

**M3 queue ticket.**
WAITING --> ADMITTED --> RELEASED
WAITING --> WAIT_TIMEOUT (never started, exit 3, retryable) ; WAIT_TIMEOUT --> WAITING (caller retries)
WAITING --> REJECTED (peak above budget)
ADMITTED --> RECLAIMED (holder dead or start time differs) ; RECLAIMED --> RELEASED

**M4 train gate.**
TRAIN_OPEN --> TRAIN_INCOMPLETE ; TRAIN_INCOMPLETE --> TRAIN_OPEN (after merges)
TRAIN_OPEN --> TRAIN_GATING --> TRAIN_PASSED
TRAIN_OPEN --> TRAIN_SKIPPED (no gate declared)
TRAIN_GATING --> TRAIN_FAILED ; TRAIN_FAILED --> TRAIN_GATING (retry after fix, resume) ; TRAIN_FAILED --> ESCALATED (review cap reached)

**M5 store compaction.**
COMPACTING --> COMPACTED
COMPACTING --> COMPACTION_ABORTED (crash or lock lost) ; COMPACTION_ABORTED --> ROLLED_BACK (old file kept, temp removed) ; ROLLED_BACK --> COMPACTING (retry)

Required failure coverage: FAIL, FAILED, WAIT_TIMEOUT, REJECTED, TRAIN_FAILED, ESCALATED, COMPACTION_ABORTED and
ROLLED_BACK each asserted as an outcome, and the five cascade classes covered.

## 9. Governance rules

- G-1 Every error path fails toward running more: no row, corrupt row, resolver crash or unknown component means the file runs (test: T-L1-04).
- G-2 A finish row is PASS only under the PASS predicate (no exec error, zero failures, no failure message, at least one passed case) (test: T-A1-02).
- G-3 A FAIL on a key blocks reuse until two consecutive passes on that key; latest-wins is forbidden (test: T-V2-02).
- G-4 `gate run` never prints a bare `[OK]`; every verdict names reused and fresh counts, source runs and the oldest reused timestamp (test: T-V1-04).
- G-5 A clean run reads no rows, rewrites the folds and flags UNSTABLE_UNDER_REUSE on disagreement (test: T-V2-01).
- G-6 Env values never appear in rows, logs, verdicts or failure side files; only salted HMACs (test: T-F1-08).
- G-7 A CORE change changes every key (test: T-F1-03).
- G-8 Keys use repo-relative paths; identical bytes and installed state in two worktrees give identical keys (test: T-F1-05).
- G-9 A run on a dirty tree never writes a tree or commit stamp and says so in its verdict (test: T-V1-08).
- G-10 A gate never runs without admission; a wait past the timeout ends in WAIT_TIMEOUT with exit 3 (test: T-Q1-03).
- G-11 The queue ends its gate's process group and descendants by PID on pass, fail or signal, never by name pattern (test: T-Q2-01).
- G-12 A holder whose PID is dead or whose start time differs is reclaimed at the next admission check (test: T-Q1-04).
- G-13 A project with no `gates` block runs every stage with a visible `[skip]` and exit 0 (test: T-S1-01).
- G-14 Train completeness keys on merged ancestry or an owner `train-closed` answer, never on slice DONE (test: T-S2-02).
- G-15 Gate modules keep the spine zero-dependency: `node:` and relative imports, unique top-level names, bundle builds (test: T-L1-10).
- G-16 NEVER-set files run fresh in every gated run (test: T-F1-06).

## RUN-POLICY
| Role | Tier | Reason |
|---|---|---|
| planner | T1 | crown jewels: fingerprint and invalidation, composed-verdict honesty, queue admission |
| squads-drafting | T2 | spec'd PRD and epic drafting: adapters, stages |
| mechanical | T3 | lint, render and count passes |
| builder | T2 | implementation against the Test Contract; escalate to T1 on struggle |
| verifier | T2 | never the builder |
| conductor | T2 | thin dispatcher; never the top model |
Escalation: one tier up per slice, once, logged; L1, F1, V1, V2, Q1 and Q2 builders start at T1 (crown jewels). Tier changes only at a spawn or stage boundary.
Worktrees: reap-on-merge, a squad's worktree and branch are removed once its work is merged and captured on disk. Delivery: every worker writes results to disk and ends with a content-bearing final message; a worker that goes idle without files is re-dispatched (idle is not delivered). Heavy gates: never run a test suite or gate outside `do-it gate queue` once Q1 ships; before that, one heavy gate per machine.

## 11. Amendments folded from squads (v1.1)

Each amendment overrides the section it names; where §1–§9 and this section disagree, this section wins.

- **A1 selection protocol (§3; SQ-A2 AM-1, SQ-B AM-1, adjudicated).** The spine alone folds and decides reuse; adapters
  never read the store to decide skips. One runner invocation: (1) `gate run` writes the run directory
  `{os.tmpdir()}/do-it-gate-{run_id}/` with `manifest.json` (`rtg-manifest/1`, schema
  `core/schemas/gate-manifest.1.schema.json`, store lane); jest and vitest find it through the do-it-internal env var
  `DO_IT_GATE_MANIFEST` (jest rejects unknown argv), pytest through `--do-it-manifest`; (2) inside the runner's own
  selection hook (jest `--filter`, pytest `pytest_collection_modifyitems`, vitest `select.mjs` pre-run helper) the
  adapter computes the per-file `class` and `dep` lines and writes `keys.json`; (3) the adapter calls the internal
  subcommand `do-it gate decide --run-dir D` synchronously; it writes `run-list.json`; any decide error, timeout or
  missing file means the adapter runs every file (G-1); (4) the adapter runs only `run-list.json` files, writes rows and,
  at exit, `runner-report.json`; (5) the spine composes. The spine independently recomputes the gate, core, installed,
  env and platform components (and the tree for WIDE) before any reuse. For Python, `installed` and `platform` are
  computed by the spine by spawning the project's interpreter with `-I` (SQ-B AM-5 rejected).
- **A2 descriptors and mirror (§3, §5).** Each adapter ships `core/gates/adapters/{runner}/adapter.json` (adapters lane),
  read by `gate run`. The mirror row's source is `core/gates/adapters` (fixtures under `core/gates/tests` are not shipped).
- **A3 fold placement (§5).** `gateFold(rows, keyNow, now, opts)` lives in `gate-results.mjs` (store lane, L1) as a pure
  function over every M1 transition; `gate-verdict.mjs` (V1, V2) imports it. V1/V2 cases exercise it through `gate run`.
- **A4 rows (§2.1).** `run_start` carries `pid` and `pid_start`; at most one `start` and one `finish` per
  (file, leg, run), and the fold de-duplicates on (type, run_id, file, leg); an interrupted run is not tainted —
  `tainted:true` only for unhandled errors, force-exited workers or open-handle kills; rows of an interrupted run
  (`run_end` verdict GATE_INTERRUPTED, or no `run_end` and a dead owner) are reusable only under `--resume`, never from a
  run whose owner is alive; a `clean` row marks a completed clean run and its start is the TTL horizon.
- **A5 fold rules (§8 M1).** A clean PASS counts as one pass toward the two-consecutive rule (it does not jump FLAKY or
  FAIL straight to PASS); FLAKY is file-sticky for 7 days across a key change; a CORRUPT row voids every earlier PASS of
  the file it can be attributed to, or of every file when it cannot be attributed, and compaction keeps corrupt lines; the
  env token `*` (present but unhashable) makes the file not reusable.
- **A6 store layout (§2).** Adds compaction `base`/segment files, `closures/{sha256}.json` closure sidecars (for `--why`
  and vitest pre-run decisions), `components/` digests and `tmp/`; the blob memo is bypassed for assume-unchanged and
  skip-worktree files and disabled when `.gitattributes`, `core.autocrlf` or any `filter.*` config exists.
- **A7 CLI (§3; SQ-C A5, SQ-D A-2/A-4).** `cli.mjs` gains a `--` separator (everything after it is passed through
  verbatim) and `status` joins `BOOL_FLAGS`. The verdict-lane subcommand table has eight run-free or run-bound entries:
  `run`, `results`, `decide` (internal), `queue`, `push`, `train`, `nightly`, `schedule`. `do-it gate push` runs
  `gates.on_push` under the queue or prints `[skip] on_push: no gate declared` (stages lane). `do-it gate train
  --check-tree SHA` exits 0 only when the recorded TRAIN_PASSED tree equals SHA. Train outcomes add TRAIN_PASSED,
  TRAIN_FAILED, TRAIN_SKIPPED, TRAIN_BLOCKED, TRAIN_TREE_MISMATCH; queue outcomes add GATE_QUEUE_REJECTED (exit 1,
  `[REJECTED]` line) and QUEUE_SETTINGS_INVALID (exit 1); a command that cannot start exits 127 from `gate queue` only (see A14).
- **A8 queue (§2.5, §4.5; SQ-C A1–A4, A6, A7).** A gate with no declared peak is exclusive (reserves the whole budget,
  runs alone; this replaces heavy-gate's conductor HOLD file, which the queue does not honour — default R24). Swap-out
  "about zero" = at most 1 MB/s over the 5 s window; SIGTERM-to-SIGKILL grace 10 s; an unchanged status line is reprinted
  at most once a minute. Tickets add `reason` and `checked_at`; seq is zero-padded to 10 digits; damaged entries move to
  `corrupt/`. The queue sets the do-it-internal env var `DO_IT_GATE_HOLDER` on its child; `gate run` and a nested
  `gate queue` that see a live holder above them run as `admission: inherited`; otherwise `gate run` admits itself
  in-process through the queue lane's exports `gateQueueAdmit` and `gateQueueHeldBySelf`. The process start-time helper
  `gateProcStart(pid)` lives in `gate-signals.mjs` (queue lane) and the store lane imports it. Until S1 merges, Q1 reads
  `gates.queue` from the global settings file directly; S1 keeps that behaviour (stored defaults null; effective values
  60 and 14400 come from one helper).
- **A9 nightly is enforced clean (§3; SQ-D A-5, adjudicated).** `gate nightly` sets `DO_IT_GATE_SCOPE=nightly` on its
  child; a `gate run` that inherits it runs clean whatever its flags (G-5) and warns when the project command lacks
  `--clean`.
- **A10 (moved out, 2026-11-06, R3).** The consumer-adoption amendment moved with PRD-6 and its epics to the pilot
  consumer's own program; do-it names no consumer. The rules it set for hooks (fail closed when do-it is absent, re-enter
  under `do-it gate queue`, no new env var) are the consumer's to keep.
- **A11 do-it test switches (R19).** do-it-internal test-only env names: `DO_IT_GATE_SIGNALS`, `DO_IT_GATE_ADAPTERS`,
  `DO_IT_REAL_JEST`, `DO_IT_REAL_PYTHON`, `DO_IT_REAL_VITEST`, `DO_IT_GATE_KEEP_RUN_DIR` (keeps the run directory and
  turns off the run-dir sweep; T-V1-18's decide parity); a `[REAL]` case whose runner is absent reports
  IMPLEMENTED-NOT-VERIFIED. `DO_IT_GATE_DECIDE` is the do-it-internal decide channel (A18 AM-V1-c), not a switch:
  `gate run` sets it on every runner it starts, so an inherited value never redirects a spine-driven run; only the
  adapter harness sets it directly (to the stand-in, or through `A1_DECIDE_ENTRY` to the real `gate decide`).

- **A12 coordination with do-it 1.1 (conductor, 2026-11-06).** 1.1 edits `core/spine/src/stopgate.mjs`, `state.mjs`,
  `cli.mjs` and `finish-line.mjs` (finish-line rows gain `run_id`) and adds no settings key; `gates` is this package's.
  1.1 epic E1 also edits `core/schemas/settings.schema.json` and `core/spine/src/settings.mjs`: `state` keeps `backend` plus
  one options object keyed by the backend name, validated by the host, and the `engine` default leaves the core. This
  package adds only the root key `gates` (with `gates.queue.*`, global layer only) and nothing under `state`, so the two
  fit; S1 rebases those two files on 1.1 (checked 2026-11-06).
  The built bundle `core/spine/do-it.mjs` and its plugin mirror are never merged by hand: after every merge, rebuild with
  `node core/spine/build.mjs` and `node scripts/sync-mirror.mjs --write`, and commit the regenerated files. S2 uses 1.1's
  finish-line `run_id` when present instead of encoding the run in the row id. Readiness checkpoint `gates` and run-state
  `state.gates.build` (existing, `readiness.mjs:89,119,197`) are lifecycle gates, unrelated to the settings `gates` block.
- **A13 train outcomes (SQ-D).** `gate train --check-tree` refusals are TRAIN_NOT_PASSED (no TRAIN_PASSED record) and
  TRAIN_RECORD_MISMATCH (record tree differs from the deploying tree), both exit 3; with TRAIN_TREE_MISMATCH reserved for
  a scratch-worktree tree that does not equal the target SHA.

- **A15 host-agnostic core (owner ruling, do-it 1.1 DECISIONS R3, 2026-11-06).** do-it names no consumer project. PRD-6, its epics E1/E2,
  squad SQ-E, A10's content and governance rules 17 and 18 left this package for the pilot consumer's program. The gate mechanism stays
  generic: `gate run`, `gate queue`, the `gates` block, the T2 stage and the T3 nightly. Anything that must know a specific
  harness at runtime lives under `hosts/<name>/` (do-it 1.1 G-9). Rules 17 and 18 are retired, not renumbered (WAIVED: moved to the pilot program).

- **A14 runner start failure (conductor ruling, 2026-11-06).** §3 wins over A7 for `gate run`: when the runner cannot
  start, `gate run` exits 1 with GATE_FAIL and the verdict line names the reason, for example `runner did not start:
  exit 127`. Exit 127 stays the child's code, reported inside the verdict and never passed through by `gate run`.

- **A16 release 1.3.0 and the one-home layout (owner, 2026-12-17/18).** The one-home layout shipped first as do-it 1.2.0
  and 1.2.1, so this package releases as **do-it 1.3.0**; every "release 1.2.0" in this package reads 1.3.0. Paths were
  re-checked against the one-home CONTRACT (`docs/implementation/one-home/CONTRACT.md`): the gate results store stays in
  `{git-common-dir}/do-it/gate-results/` (inside git's own folder, outside the project home), run directories stay in
  `{os.tmpdir()}/do-it-gate-{run_id}/`, and the queue stays machine-wide in `{user home}/.do-it/queue/` (not a project
  home; `queue` is not a stage entry, so the resolver never treats it as one). Spine run files (`runs/{run_id}/…`,
  including `gate-train.json`) already resolve through the one-home home. Code and test cases are unchanged by this
  amendment. The build's own run state moves from `.taskstate/1.2/` to `.do-it/build/state/1.3/`; the package's nested
  `.plan-it/` stays in place (one-home R9).

- **A17 closure fail-closed and fs reads are WIDE (CP-02 F-1, conductor, 2026-12-18).** PRD-3 D10 ("anything it cannot
  see fails toward WIDE") is enforced on loading forms, not only on unresolved specifiers: the jest closure scan counts
  as unresolved (so WIDE) every `require` token that is not a direct call with a literal (aliases, brackets,
  `.call`/`.apply`, `?.()`, `require.main.require`), any `createRequire`, `eval(`, `Function(`, `_load(`, an import of
  `module`/`vm`/`worker_threads` (quotes or backticks), jest loaders reached by brackets or destructuring, and any non-literal argument to
  `require`, `import()` or a jest loader; `require.resolve('lit')` joins the closure. Exempt: the `require.main ===
  module` guard and a lint-rule name glued to a hyphen. §4.6 (Node) is extended with every sync and async fs read API
  and any import of the fs module (quotes or backticks), appended to the list:
  `` readFile|readdir|readlink|readSync|existsSync|statSync|accessSync|opendir|openSync|createReadStream|fs\.promises|fs\.open\b|['"`](?:node:)?fs(?:/promises)?['"`]|fs-extra|graceful-fs ``.
  The wide digest
  changes, so every memoised wide bit is recomputed once. Cases T-A1-06b and T-A1-18 [REAL]; T-V2-16's victim moves to
  a non-fs pollution channel (an fs-using victim is now WIDE and is no longer hidden by reuse). Comments are not
  stripped (a stripper fooled by `'//'` in a string fails open), so a word in a comment can only cost a WIDE class.
- **A18 W2 verdict-lane amendments (V1/V2 builders, accepted by CP-02).**
  - AM-V1-a: the verdict subcommand table has 16 entries; do-it 1.1's `gate escalate` stays (T-V1-10 asserts the 15 named).
  - AM-V1-b: manifest `runner` accepts a descriptor-registered runner (the test stub) validated under the first listed name.
  - AM-V1-c: adapters find decide through `DO_IT_GATE_DECIDE`, a JSON argv array, and append `--run-dir D`.
  - AM-V1-d: descriptor shape `{runner, version, files[], command[], inject[], solo[]}` with `{adapter}`/`{node}`
    placeholders; `command` first when the passthrough starts with an option, `inject` after the user argv, `solo` for D14.
  - AM-V1-e: adapters mirror every row to `{run dir}/rows.jsonl`; compose reads it only when the store is unreadable
    (T-V2-03) and it holds only this run's rows.
  - AM-V1-f: `DO_IT_GATE_KEEP_RUN_DIR` (A11).
  - AM-V1-g: a runner that cannot start in the adapter path reads `runner did not start: exit 127` (A14), not D8's wording.
  - V2 D16 reading: in clean mode the only store read before the verdict is this run's own rows (or the mirror); earlier
    rows are read after composing, for D17. F-V2-1: FLAKY carry applies before any row exists on the new key.
- **A19 jest adapter amendments (A1 builder, accepted by CP-02).**
  - note 1: jest 29.7 ignores `--bail=1`; the contract reads `--bail` (T-A1-11).
  - note 2: a non-watch bail exits without `wasInterrupted`; the reporter detects BAIL arithmetically.
  - note 3: the closure sidecar is `closures/{sha256(leg:file)}.json`, `rtg-closure/1` with PRD-1's fields plus `deps`.
  - note 4: counts `skipped` = numPendingTests, `pending` = numTodoTests (T-A1-02 wins over PRD D14's wording).
  - note 5: the manifest has no `repo_root`/`resume`; the adapter takes the repo from `git rev-parse --show-toplevel`.
  - note 6: `core/gates/adapters/jest/common.cjs` is a fourth shared adapter file, mirrored and hashed into `gate`.
- **A20 queue amendments (Q2 builder, accepted by CP-02).**
  - note 1: `ps` adds `stat=` so zombies count as dead (linux `-eo`).
  - note 2: `label=` is on the `enqueued` line; T-Q2-11 checks enqueued(label) + admitted + released.
  - note 3: T-Q2-12 counts lines starting `[gate-queue] holder `; a dead one reads `dead (reclaim pending): holder …`.
  - note 4: T-Q2-15 builds a one-file jest project in a temp dir against `DO_IT_REAL_JEST`.
  - note 5: `gateQueueRun` resolves to the exit code; `gates.peak_mb` is applied in admit when `peakMb` is null.
  - note 6: SIGHUP while running exits 129, outcome GATE_INTERRUPTED.
  - note 7: release stays the lock-free unlink, strictly after cleanup.
  - note 8: the entry-point lint flags `detached: true`, a shell with `-c` and `shell: true` outside `gate-queue.mjs`;
    `gateQueueShellArgv` is the one place a shell argv is built.
- **A21 W2 integration readings (conductor, accepted by CP-02).** Decide uses the adapter-reported runner argv
  (`keys.runner.argv`) for the runner line, falling back to the passthrough; gate, core, installed, env and platform stay
  spine-only and are checked against `run_start`. T-V1-18 run 3 = NEVER + edited + every WIDE file (the tree is in every
  WIDE key). T-A1-08's third run "still lists s19" = still owes it (s19 is SUSPECT_KILLER, run in the D14 solo pass).
- **A22 closure correctness and precision after integration (closure lane, 2026-12-18).**
  - A17-py (G-7): the pytest closure fails closed as A17 does. An AST scan, by reference and alias-aware (import
    aliases resolved to the canonical dotted name), classes a file WIDE on: `importlib` (except `importlib.metadata`),
    `import_module`/`__import__` under any alias or via `getattr`, `exec`/`eval`/`compile` (the builtins, not `re.compile`
    or `model.eval()`), `runpy`, `imp`, `pkgutil`, `zipimport`, `builtins`, `importlib.util`/`machinery`
    (`spec_from_file_location`, `module_from_spec`, `exec_module`, `SourceFileLoader`), `importlib.reload`, writes to
    `sys.modules` or `sys.path` (item store, `del`, mutators, an alias, an argument to `setitem`/`patch.dict`, the
    string `"sys.modules"`), and the file-read APIs below under any alias. A binding import of any of these counts too.
  - §4.6 Python list is now (byte-identical in the spine `GATE_FP_WIDE_PY` and the adapter `DEFAULT_WIDE_PY`; A29
    appends the file-backed stores):
    `` open\(|subprocess|Path\(|glob(?!al)|os\.listdir|scandir|os\.f?walk\b|read_text|read_bytes|iterdir|importlib\.resources|importlib_resources|pkgutil|shutil|\bread_(?:csv|json|parquet|excel|table|pickle|feather|hdf|fwf|xml|html|orc|sas|spss|stata|sql)\b|\b(?:np|numpy)\.(?:load|loadtxt|genfromtxt|fromfile|memmap)\b|\bjson\.load\b|\byaml\.(?:safe_|full_|unsafe_)?load(?:_all)?\b|\b(?:pickle|marshal|tomllib|toml)\.load\b|os\.path\.(?:exists|lexists|isfile|isdir|islink|getsize|getmtime)\b|\bos\.(?:stat|lstat|access)\b ``.
    Loading forms stay in the AST scan (as regex substrings they hit `re.compile(` and `cursor.execute(`).
  - §4.6 precision (Node and Python): `glob` becomes `glob(?!al)` and `git ` becomes `\bgit `. Only the false
    continuation is cut (`globals`, `global-require`, `globalThis`, `globalSetup`, the Python `global` statement,
    `digit `), and every real form still matches: `glob`, `globSync`, `fast-glob`, `globby`, `tinyglobby`,
    `import.meta.glob`, `rglob`, `iglob`. Every other token was listed in context (`git grep -ohE`) on the three pilots and stays a substring: the remaining
    substring hits are I/O-shaped (`_open(`, `get_or_open(`) or anchoring would drop a real form (`create_subprocess_exec`
    under `\bsubprocess`).
    The wide digest changes, so memoised wide bits are recomputed once.
  - vitest residual forms (A17 parity): `vi[…]`, `= vi` (destructured or aliased), `vi as`, `vi` passed as an argument
    (import/export name lists and `(vi) =>` parameters excluded), `_load(`, `-require(p)` (a call), and an import of
    `module`/`vm`/`worker_threads` are WIDE.
  - Dynamic-scan precision (jest and vitest): **withdrawn after CP-04** (coordinator ruling, 2026-12-18). The `require`
    + word prose exemption and the whole-`//`-line drop are reverted; A17's "comments are not stripped" holds again. The
    reason: a regex's idea of a line (`\n`) is not JavaScript's. LS (U+2028), PS (U+2029) and a lone CR end a line
    comment; LS is legal inside a string literal; JSX text and JSX attribute strings can begin a physical line with `//`
    and then close. CP-04 proved seven fail-opens through the drop (F1 to F7, a stale `COMPOSED … PASS` with exit 0),
    and any further exception would chase a tokenizer one edge case at a time. The hyphen-glued lint name and the
    `require.main` guard exemptions (A17) stay, in jest and vitest.
  - Cases:
    - T-A2-07b: 55 forms, each WIDE in test and in member position; the AST alone holds the 31 loading forms.
    - T-A2-07e: `pytest.importorskip` and `pytest_plugins` literals are closure edges (non-literals are WIDE).
    - T-A2-07c: 10 neighbours stay NARROW with their dependency.
    - T-A2-07d: pattern parity.
    - T-A2-13 [REAL] (red first): an aliased `import_module` dependency edited to fail reruns and FAILs.
    - T-A1-06c: precision rows, plus `require` used as a value stays WIDE. After CP-04 the prose and comment-line rows
      (p7, p8, p9) assert WIDE, and the vitest prose rows moved to the WIDE forms.
    - The vitest dynamic-wide rows.
    - T-A22-01/02: §4.6 token rows.
  - Measured read-only on the pilot jest leg: 1879 specs, jest's own resolver, nothing written. (Superseded by A29's
    measurement: the 1177 below depended on the withdrawn exemptions.)
    - WIDE 1673 (89.0%) → 1177 (62.6%); 0 specs went NARROW→WIDE.
    - By step: `glob`/`git ` alone 1673 → 1527 (124 specs were WIDE only through the `glob` substring, 9 only through
      `git `). At the final scan, the `glob` substring alone would hold 305 specs WIDE.
    - A word-bounded `\bglob\b` plus enumerated APIs gives the same 1177. The remaining 106 `glob` hits are the word
      itself, so the conservative `glob(?!al)` costs nothing here.
    - Residual: 842 specs are WIDE with no §4.6 hit. 815 of them get it only through a closure member, and the hub
      members hold real forms (a `vm` import in 545 closures, `require(path)[name]` in 534).
    - Without the remaining `import (`-in-prose form (JSDoc, strings) the floor is 1128 (60.0%). A block-comment or
      tokenizer pass would gain at most 49 specs and is not taken.
  - Measured read-only on the pilot pytest leg (963 test files): WIDE 957 → 957 (99.4%), 0 moved either way.
    Closures average 463 members and a hub module with a §4.6 or loading form is in nearly all of them: the reuse
    limit there is closure size, not classification.
  - Measured read-only on the pilot vitest leg, per file (its closure is the runtime module graph, not computable
    without running vite): files carrying a WIDE trigger 388 → 300 of 2276 (17.0% → 13.2%), test files 304 → 276 of
    843; 0 files newly triggered.

- **A23 train exit codes (coordinator ruling, 2026-12-18; supersedes A13's "exit 3").** `gate train --check-tree`
  ends TRAIN_NOT_PASSED and TRAIN_RECORD_MISMATCH with exit **1**, as the binding cases T-S2-11 and T-S2-12 (and PRD
  PD13) say. Exit 3 stays reserved for work that cannot proceed yet: TRAIN_INCOMPLETE, a queue WAIT-TIMEOUT, and a
  parked or blocked run (`next`). TRAIN_BLOCKED (lockfile differs) is exit 1. A caller such as a deploy step treats any
  non-zero `gate train --check-tree` exit as "do not ship"; nothing in core calls `--check-tree` on its own.
- **A24 train and nightly stages (S2 builder).**
  - Mismatch names (refines A13): TRAIN_RECORD_MISMATCH = `gate-train.json` disagrees with the finish-line row, or its
    verdict line is unrecognised; TRAIN_TREE_MISMATCH = the recorded tree differs from the asked tree or the branch tip.
    A13's scratch-worktree reading is unreachable (the worktree is created at the tip commit).
  - §2.6 `gate-train.json` is written for every outcome that ran or skipped the gate, TRAIN_FAILED and ESCALATED
    included (verdict line `[FAIL train: …]`), so `--check-tree` can answer TRAIN_NOT_PASSED from the record.
  - `--check-tree SHA` takes a tree or a commit sha (`SHA^{tree}`); success returns the recorded outcome
    (TRAIN_PASSED or TRAIN_SKIPPED) with `checked: true`.
  - Outcomes added to §4.4: GATE_SCHEDULE_PRINTED (exit 0); TRAIN_NO_BRANCH, TRAIN_NO_REPO, TRAIN_WORKTREE_FAILED,
    TRAIN_QUEUE_FAILED (exit 1). A signal during the train is GATE_INTERRUPTED, exit 128+n, no round counted, no row touched.
  - No new env var or queue stub (PD16): the WAIT-TIMEOUT cases use the real queue with the `DO_IT_GATE_SIGNALS`
    pressure fixture and `gates.queue.timeout_s: 1`.
  - TRAIN_BLOCKED (lockfile differs) is raised only when the checkout holds `node_modules` or `.venv`.
  - `gate-train` is a step of the `feature` and `drain` presets. With no gate declared it closes as TRAIN_SKIPPED (a
    visible skip, both rows DONE) in every repository shape: when the target branch cannot be resolved (no `main` and
    no `origin/HEAD`) the record takes the current branch and its HEAD tree, and outside a git repository the record
    has `branch` and `tree_sha` null. With no gate declared the merged-ancestry check (PD7) is not run either: nothing
    waits on it (PRD-5 G-13, "behaves exactly as today"); a declared gate keeps PD7 and the strict PD8 target.
    `--check-tree` (declared or not) defaults to the recorded branch when `--branch` is not given. The conductor closes
    the step only with `do-it gate train` (the do-it skill says so), never by recording the row VERIFIED.
- **A25 pytest adapter (A2 builder).**
  - Fixture states: t05 skipped, t08 xfail-only, t11 flaky and t12 deselected exist only under `FIXTURE_PLANTED=1`
    (default: 13 files PASS), which resolves T-A2-08's "13 PASS" against T-A2-03/04/05; `FIXTURE_SLOW_MS` lets T-A2-09
    kill between rows.
  - A DESELECTED file also gets a `start` row.
  - Descriptor `env` (extends A18 AM-V1-d): `{adapter}`/`{node}` substitute and a `*PATH` name is prepended to the
    inherited value. pytest's descriptor: `command [python3 -m pytest]`, `inject [-p do_it_gate]`, `solo [-n 0]` (needs
    pytest-xdist), `env {PYTHONPATH: {adapter}, PYTHONDONTWRITEBYTECODE: 1}`; the manifest arrives through
    `DO_IT_GATE_MANIFEST` or `--do-it-manifest`.
  - Exit 5: when its own selection empties a non-empty collection the plugin sets the session exit status to 0 and
    records `all_reused` (pytest has no `--passWithNoTests`).
  - No `__pycache__` in the adapter directory (the gate digest hashes the whole directory): `PYTHONDONTWRITEBYTECODE=1`.
  - Collect errors: a syntax-error file is a FAIL row keyed at the decision's `key_now` for its unknown entry; without
    xdist the session needs `--continue-on-collection-errors`.
  - Selection cost (release hardening): one `build_keys` call memoises each module's direct edges and each member's
    hash, so the walks of all test files share them; keys and closures are byte-identical with and without the memo
    (pilot leg, 963 files: 451 s → 13 s). The finish-time re-hash (KEY_DRIFT) never reads the memo.
- **A26 vitest adapter (A3 builder).**
  - Files: `reporter.mjs`, `select.mjs`, `closure.mjs`, `common.mjs`, all listed in `adapter.json` and hashed into `gate`.
  - D6 row key: when a closure changed shape with every shared member at its recorded bytes, the finish row is keyed
    over the closure the run saw and the sidecar is re-learned; a shared member whose bytes differ from the pre-run hash
    is KEY_DRIFT (no row). `select.mjs` re-hashes every recorded dependency before writing `keys.json`.
  - Pre-run helper protocol: `select.mjs --cwd D [--files-from F] -- <runner args>` prints repo-relative paths; empty
    output means every file is reused, a non-zero exit means run unfiltered.
  - An unavailable closure turns only a would-be PASS into SKIPPED with `exec_error`; FAIL and SKIPPED keep their result.
  - Fault seam `DO_IT_FAULT=graph_throw`, narrowed by `DO_IT_FAULT_FILE=<substring>`, lives in `closure.mjs`.
  - A start row is written only for a file whose closure is recorded (a known `keys.json` entry).
  - Fixture: `test/lazy.ts`, a `slow.setup.ts` that staggers file N by N × `FIXTURE_SLOW_MS`, planted modules under
    `FIXTURE_PLANTED=1`.
- **A27 `gate run` select wiring and T-Q1-10 (wiring fix, 2026-12-18).**
  - A descriptor with a `select` array (vitest only; jest and pytest unchanged) runs the helper after `run_start` and
    before the runner, with `--cwd D -- <runner args as given>`; its stdout lines are appended as file filters.
  - Select exits non-zero or cannot start: the runner starts unfiltered (fail toward running).
  - Select exits 0 with no output: no runner starts; `gate run` writes an honest `runner-report.json` (`all_reused`
    true, untainted, zero counts), so compose does not report a missing runner report. A signal during select is
    INTERRUPTED.
  - T-Q1-10 proves isolation by path and markers, not by diffing the shared real queue: the sandbox queue resolves under
    the sandbox HOME and the real queue is not under it, and no real-queue entry (name or first 64 KiB) carries the
    sandbox markers; a second case proves the check finds a planted marker.
- **A28 documented limits (1.3.0).**
  - vitest is verified live on the `node` environment only; a `jsdom` project resolves through the client module graph
    and is untested on a real runner.
  - A vitest suspect-killer (D14) solo pass runs the runner unfiltered with the solo flags (no select).
  - A vitest file with no sidecar, and the new members of a re-learned closure, are hashed at end of module: an edit
    during that file's own run is keyed at the new bytes (D25 class; the nightly clean run catches it).
  - A run started by do-it 1.2.1 on the `feature` or `drain` preset gains an OPEN `gate-train` row at its first 1.3.0
    `next`; it closes with `gate train` (a skip when no gate is declared). `gate conclude` before that `next` is unaffected.
  - No numeric bound on selection overhead exists in this package (PRD-2 lists the risk, not a budget).
  - A no-gate skip on a detached HEAD records a null branch, so `--check-tree` without `--branch` targets `main`.
  - A declared gate with no `origin/HEAD` and no `main` still needs `--branch` (PD8 default unchanged).
- **A29 CP-04 fail-closed triggers and the closure-scan bound (1.3.0).**
  - The A22 comment and prose exemptions are withdrawn (see A22). Every F1 to F7 form of the CP-04 review is a [REAL]
    regression through `gate run` (T-CP04-F1 to F7: jest, jest with ts-jest for `.tsx`, vitest).
  - New dynamic-scan triggers, jest (`dynamicLoads`) and vitest (`dynamicHit`), each making the file WIDE:
    - any `\u` escape (`\\u[0-9a-fA-F{]`) anywhere in the file: an identifier escape spells `require`, and a regex
      cannot tell it from a string escape (G1);
    - `arguments` as a word: the module wrapper passes `require` as argument 2, and destructuring reaches it too (G2);
    - a computed member of `module`, `require`, `vi`, `globalThis`, `global`, `process`, `window` or `self` (`[` or
      `?.[`), whatever the key (a literal key can be a hex escape), also through a TS cast (`(module as any)[`), `!`,
      parentheses or a block comment (G3);
    - `module`, `globalThis`, `global`, `window` or `self` aliased or destructured (`= module`, not `=== module`, so the
      `require.main === module` guard stays NARROW);
    - `module.constructor` and `mainModule`.
  - §4.6 Node list appends the process spawns that can read the tree without a `child_process` token in the closure (a
    wrapper package under `node_modules`, which the closure does not walk):
    `` |\bspawn\b|\bexecFile\b|(?<![.\w$])exec\s*\(|execa|tinyexec|nano-spawn|cross-spawn|shelljs|simple-git|isomorphic-git|nodegit|['"`]zx(?:/[\w-]+)?['"`] ``.
    A bare `exec(` is a trigger; `re.exec(` is not.
  - §4.6 Python list appends (spine and adapter byte-identical, T-A2-07d):
    `` |\b(?:sqlite3|zipfile|tarfile|configparser|shelve|dbm|h5py)\b|ConfigParser|dotenv|\bcsv\.(?:reader|DictReader)\b ``.
    The A17-py AST read prefixes (`_READ_PREFIXES`) add `sqlite3`, `zipfile`, `tarfile`, `configparser`, `dotenv`,
    `shelve`, `dbm`, `csv.reader`, `csv.DictReader`, `h5py` and `PIL.Image.open`, so an alias is caught without the
    regex (T-A2-07f). `pickle.load` and `tomllib.load` were already listed. `cursor.execute(` stays out.
  - The wide digest changes, so memoised wide bits are recomputed once.
  - Cases: T-CP04-G1 to G3 [REAL] (jest) and T-CP04-G4 [REAL] (pytest, a tracked sqlite fixture whose path is built,
    edited between runs); T-A1-06d, the vitest dynamic-wide rows, T-A2-07b/07f, T-A22-01/02 rows.
  - **Documented bound.** The closure scans are regex and AST-free on the JS side and enumerated on the Python side.
    They are best-effort against adversarial code. Known residuals: `process` destructured with a computed key, an
    alias of an alias, `Reflect`, a read API or spawn wrapper not in the lists, and a loader reached through a
    dependency under `node_modules` can still hide a load. Every listed form fails closed; an unlisted one can reuse a stale PASS until the nightly clean
    run (S2), which never reuses, catches it. Release notes must say "fails closed on the listed forms", not "fails
    closed".
  - **List update (A31, CP-04 round 2).** Closed and now listed: a function's `.constructor` called as `Function`, any
    `eval` word (indirect `(0, eval)` and aliased `const e = eval`), `getBuiltinModule`, `process.binding` /
    `_linkedBinding`, a computed or aliased `import.meta`; Python `globals()`/`locals()` indexed by a computed or dunder
    key, `vars(…)`, and `getattr`/`setattr`/`hasattr` on `sys`, `builtins`, `importlib`, `os`, `io`, `pathlib`,
    `subprocess` or `shutil` with a computed or loader name. The idiomatic classes of round 2 (reads in CORE modules,
    vitest snapshots, missing read APIs) are A31. Still open, within this bound: `process` destructured with a computed
    key, `Reflect.get`/`Reflect.apply` on a loader object, a loader reached through a dependency under `node_modules`, a
    read API or spawn wrapper not in the lists whose path names no tracked file or directory as a literal resolved
    against the module's directory or the repository root (A31's literal rule); for example
    `path.join(__dirname, '..', 'fixtures', n)` with `fixtures` beside the parent directory (`'..'` is skipped, and
    `fixtures` is not resolved against ancestors), and pytest snapshot or cassette plugins found by naming convention
    (syrupy `.ambr`, vcr cassettes) with no literal in the test.
  - Measured read-only on the pilot jest leg (1911 specs today, jest's own resolver, nothing written; the pilot's
    `git status` is unchanged): WIDE 1197 (62.6%, the A22 scanner) → 1549 (81.1%) with the exemptions withdrawn → 1575
    (82.4%) with the first dynamic-scan triggers → 1586 (83.0%) with the §4.6 spawn tokens → 1589 (83.2%) with the
    cast/alias forms of G3 (final). No spec moved WIDE→NARROW at any step; 0 are unknown.
  - Pilot vitest leg (per-file trigger count, as A22 measured it): files with any WIDE trigger 300 → 329 of 2276
    (13.2% → 14.5%); test files 276 → 285 of 843 (32.7% → 33.8%); none went the other way.

- **A30 CP-03 review fixes (1.3.0).**
  - F-1: T-V1-18 runs the gate under its own private `TMPDIR` (it sets `DO_IT_GATE_KEEP_RUN_DIR`), so a concurrent test's
    `gateRunSweep` cannot see and remove its kept run dir. The product sweep is unchanged (it correctly removes a dead owner's dir).
  - F-2: `gate train --check-tree` returns `TRAIN_RECORD_MISMATCH` (exit 1, reason names `gates.on_train_complete`) when the
    record is a skip while current settings declare the train gate. With nothing declared the skip stays `TRAIN_SKIPPED`, exit 0 (A24). Test T-S2-05f.

- **A31 CP-04 round 2 fixes: CORE closures, vitest snapshots, read APIs and the literal rule (1.3.0).**
  - **R2-A, CORE modules are scanned (§2.3 made literal).** `gateFpCore` takes the closure of every CORE module: the
    modules a runner config names (setupFiles, setupFilesAfterEnv, globalSetup, globalTeardown, testEnvironment,
    transformer, reporters, any literal that resolves to a repo file), every `conftest.py` (pytest legs) and every
    `__mocks__` module (node legs), following Node specifiers and, for Python, imports, `pytest_plugins` and
    `importorskip` literals (a port of the pytest adapter's resolver: a repo-local top-level name that resolves to no
    module is unresolved, so WIDE); every other `./` or `../` literal that resolves to a module (`jest.requireActual`,
    `vi.importActual`, `require.resolve`, a backtick require) is followed too, and `.mts`/`.cts` modules are scanned.
    Every module reached is a CORE member (its edit changes every key). `gates.reuse.core` members are hashed, not
    walked or scanned (an explicit opt-in may name data). A §4.6 hit, a
    loading form, or a literal naming a tracked directory, in the config file or in any CORE module, makes every file of
    the leg WIDE (`wideAll`): a setup read can change any test. The Node loading forms are the union of the jest and
    vitest scans plus the A29 list update; the Python ones port the adapter's rules without its AST: the loader words
    (`importlib` except `importlib.metadata`, `__import__`, bare `exec`/`eval`/`compile`, `runpy`, `imp`, `zipimport`,
    `builtins`, `sys.modules`/`sys.path`, `spec_from_file_location`, a namespace subscript, `vars(`, `getattr` on a
    loader object, `site.addsitedir`, `syspath_prepend`, a non-literal `pytest_plugins` or `importorskip`), the
    binding-import rule over the adapter's loader and read prefixes (`from sys import path`, `from io import open as o`),
    and an aliased import of a loader or reader module (`import sys as s`). T-A31-02b holds every WIDE row of the jest,
    vitest and pytest (T-A2-07b) form tables against these scans, row by row. Scans are
    scoped by runtime: a conftest.py is hashed into a node leg's CORE but never widens it. `gateFpCore` returns
    `wideBy` (member, reason) so the cause is nameable. The pytest adapter honours the manifest's `wide_all` when it
    classes files (parity with `gateKeyFor`, which already did). Comments are not stripped (A17): a word in a config or
    setup comment widens the leg.
  - **R2-B, vitest snapshots.** The vitest closure adds the module's `.snap` file (vitest's own
    `snapshot.resolvePath`, so a configured `resolveSnapshotPath` is honoured; the default `__snapshots__/<file>.snap`
    layout otherwise) when the test names a snapshot matcher or the file exists; a resolver that throws, with a matcher
    in the file, fails closed. A literal `toMatchFileSnapshot(path)` target, resolved against the test file's directory,
    is a member (missing files are keyed as missing); any other argument makes the file WIDE.
  - **R2-C, read APIs and the literal rule.** §4.6 Node list appends
    `` |node:sqlite|DatabaseSync|better-sqlite3|['"`]sqlite3?['"`]|\bdotenv\b|\.attach\s*\(|@actions/exec|child-process-promise ``.
    §4.6 Python list appends (spine and adapter byte-identical, T-A2-07d)
    `` |ElementTree|\bET\.(?:parse|iterparse)\b|\blxml\b|minidom|\bxml\.(?:sax|dom)\b|sqlalchemy|create_engine|duckdb|\b(?:torch|joblib)\.load\b|pkg_resources|doctest\.testfile|\btomli\b|(?:^|\n)[ \t]*(?:import|from)[ \t]+(?:git|sh|plumbum)\b|\bgit\.Repo\b|plumbum ``,
    and the AST read prefixes add the same modules. **The literal rule** (structural, so an unlisted read API is caught
    when its path is built from a tracked name): a string literal, resolved against the module's directory and then the
    repository root, that names a tracked file joins the closure (jest, vitest, spine CORE; pytest already had this
    edge), and one that names a tracked directory makes the file WIDE (jest, vitest, pytest; `wideAll` in CORE modules).
    "Tracked" is the manifest's hash table (tracked plus untracked files not ignored). Skipped: specifiers already
    followed as imports, pure dot paths (`.`, `..`), absolute paths, strings with a pattern, colon, whitespace or
    backslash, strings over 300 characters, and anything resolving outside the repository. One rule in four places,
    parity-tested (T-A31-06). Runner config files are not judged by the literal rule (they name directories for
    structure: roots, aliases, includes), only by §4.6 and the loading forms.
  - **Test fixture.** The pytest fixture puts `src/` on the import path with pytest.ini `pythonpath` instead of a
    conftest `sys.path.insert` (which now widens the leg).
  - **Cases.** [REAL], each red on 94f6d9b (run 2 `COMPOSED … PASS`, exit 0) and green after: T-CP04R2-A1 (pytest,
    conftest fixture `open()`s a data file), A2 (jest, setupFiles `readFileSync`), A3 (vitest, setupFiles
    `readFileSync`), A4 (pytest, a helper imported only by conftest.py, no read API), B1 (vitest `.snap` edited), B2
    (vitest literal `toMatchFileSnapshot` target edited), C2 (vitest `node:sqlite` on a built path), C3 (jest dotenv
    `config({ path })` on a built path), C5 (pytest `ElementTree.parse` on a built path, and `io.FileIO` on a path built
    from a tracked directory name: the literal rule alone). The leg-wide cases assert a no-edit run between composes with
    every file reused. Units: T-A31-01 (token rows), T-A31-02 (the CORE Node scan is a superset of the jest and vitest
    scans on their form tables and on every tracked module of this repository), T-A31-03 (Python CORE scan and import
    extraction), T-A31-04 (`wideAll` and membership in gateFpCore), T-A31-05 (`wideAll` reaches the key), T-A31-06
    (literal-rule parity).
  - **Measured read-only on the three pilots** (each pilot's `git status` unchanged before and after; jest through its
    own resolver with the haste cache redirected to a scratch directory; pytest with `-B`). Per-file WIDE share with
    `wideAll` masked, then the leg with it applied:
    - jest leg, 1911 specs: 1589 (83.2%, 94f6d9b) → 1595 (83.5%) with the A29 list update → 1657 (86.7%) with the R2-C
      tokens (`dotenv` names 172 files, most in prose) → 1753 (91.7%) with the literal rule (the most frequent names:
      `src`, `test`, `scripts`, `docs`). With `wideAll`: **1911/1911 (100%)**. Triggers: the jest config file itself,
      in code: `setupFiles: ["dotenv/config"]` (a real read of `.env` at every test start; that `.env` is git-ignored
      there, so no key can see its edits either way), plus `git ` and the word `require` in its comments; and a module a
      reporter's comment names as a literal path (`dotenv` in a comment).
    - vitest leg, per-file trigger count (A22's method; its closure is the runtime graph): files 329 → 335 → 335 → 374
      of 2276 (14.5% → 16.4%), test files 285 → 286 → 286 → 290 of 843 (33.8% → 34.4%). With `wideAll`: **100%**.
      Triggers: the vitest config file itself (`git ` in a comment), and app modules that are CORE because the config's
      comments name them as literal paths, carrying loading forms and directory literals.
    - pytest leg, 963 test files: 957 (99.4%) at every step; with `wideAll`: **963/963 (100%)**. Triggers: the root
      tests `conftest.py` (`Path(`, `read_text`, a `fixtures` literal), and two more conftest.py files (`dotenv`;
      `dbm`, `open(`). The CORE closure of the conftest files reaches 519 modules.
    - No file moved WIDE→NARROW at any step; 0 unknown.
  - **Cost, plainly.** Under A31 every leg of all three pilots is 100% WIDE: a PASS is reused only while the tree is
    unchanged, so `gate run` saves work only on a re-run of the same tree (resume after a kill, a second scope, the
    train). On the jest pilot the config's own `dotenv/config` setup file is a real read, so the leg stays 100% even
    with comments out. On the vitest pilot the cause is words in comments: `git ` in the config, and app modules that
    are CORE only because a config comment names them in backticks. Narrowing that (a tokenizer, or keeping comments of
    config files out) is a precision change for the lead to rule on; A17 and A29 rule against stripping comments, so
    A31 does not.

- **A32 Precision rule for CORE reads (owner ruling 2026-12-18; 1.3.0).** Narrows A31 R2-A/R2-C. Where this text and A31
  differ, this text holds; everything else in A31 stands.
  - **(1) Runner config files are judged on code, not prose** (jest, vitest and vite configs, `pytest.ini`,
    `pyproject.toml`, `setup.cfg`, `tox.ini`). Comments name no CORE member and never widen. A JS lexer blanks them (LF,
    CR, LS and PS end `//`); toml `#` comments outside strings and full-line ini/cfg `#`/`;` comments are blanked. An
    unsure scan (a `/` read as division followed by a quote or comment on its line, an unterminated token, a backslash
    outside a string) and a JSX/TSX config keep the raw text and A31's rule. In code: a literal naming a tracked file is
    a member; any `dotenv` reference makes the tracked `.env*` files at the repository root, in the config's directory
    and in its ancestors members; a dynamic load, a read whose path does not resolve, a reader import used another way,
    a `dotenv` or `dotenv-*` import used another way (also in runtime modules; `dotenv-expand` excepted), a `dotenv` path that does not resolve, or a spawn widens. The bare words `git ` and `dotenv` are not triggers in
    config code.
  - **(2) Runtime CORE modules** (setup files, globalSetup, testEnvironment, transformers, `__mocks__`, `conftest.py` and
    their closures): a read whose path resolves statically to a tracked file or directory makes that file, or every
    tracked file under the directory, a member and is taken out of the A31 scans. Recognised forms: a quoted literal
    (against the repository root, where the gate runs the runner), `__dirname`, `path.join`/`path.resolve` with `path`
    bound to node's module, `new URL('lit', import.meta.url)`, `Path(__file__)` with `.parent`, `.parents[N]`,
    `.joinpath` and `/ 'lit'`, `os.path.join`/`dirname`/`abspath`. `dotenv` with no path or a static tracked one makes the
    `.env*` files members, prose included. sqlite/dbm on a static tracked file is a member; on a temporary, in-memory or
    **static path outside the hash table** (ignored or missing) it is no dependency, since no key can see such a file.
    Anything else, including a path held in a variable or constant and read later, still widens (fail closed). Comments
    in runtime modules still count (A17).
  - **Cases.** [REAL] through `gate run`: T-A32-Ra (jest, `setupFiles: ["dotenv/config"]`: an unrelated edit keeps the
    spec reused, the edited `.env` reruns it and FAILs), Rb (pytest, conftest reads
    `Path(__file__).parent / "data" / "seed.json"`: same pair), Rc (jest, a config comment saying `git push` and naming a
    module widens nothing), Rd (jest, an unresolvable setup read still widens). Units: T-A32-01 to 05.
  - **Measured read-only on the three pilots** (each `git status` unchanged; `wideAll` applied; same method as A31):
    - jest leg: `wideAll` false (was true). WIDE **1753/1911 (91.7%)**, all from the per-file scans.
    - vitest leg (per-file trigger count): `wideAll` false (was true). test files with a trigger in their own text **290/843 (34.4%)**, all files
      374/2276 (16.4%). This is a floor: the share over each test's import closure needs vitest's module graph and was
      not measured.
    - pytest leg: `wideAll` stays true, so **100%** (per-file share 957/960 by the adapter's own closure). 113 triggers
      in 80 files (the leg has 520 CORE members), plus 19 unresolved imports. Real unresolvable reads and loads
      exist, for example a manifest entry read by a built path, `Path(file_path)` and `import_module(module)`. The 19
      unresolved imports are installed or standard-library modules shadowed by a same-named local directory or file
      (`mcp.*`, `logging.config`), which alone would keep the leg WIDE. Others are over-strict
      matches: a method or attribute named `open` or `dbm`, words in comments and docstrings (A17), directory literals.

- **A33 Unclaimed-files digest (owner ruling 2026-12-22; 1.3.0). Superseded by A34 on what a key covers:** the claim
  set below is gone, and one whole-tree digest is on every key. The residual CORE edges, `gates.inert`, the own-state
  exclusion and the cases stay; the post-run re-key is removed. The text is kept as the record of what was built.
  Closes by structure the class every round-3 finding
  shared (CP-04 r3: R3-A to R3-E): a test read a file that was in no key. Three rounds enumerated read APIs; A33 stops
  enumerating. Where this text and A17/A22/A29/A31/A32 differ on what a NARROW key covers, this text holds.
  - **The invariant.** Per leg, CLAIMED = every CORE member (§2.3, A31, A32) + every test file of the leg + every member
    of every NARROW file. UNCLAIMED = every path of the run's hash table (the tree digest's universe: tracked files and
    untracked files that are not ignored, same normalisation) that is not claimed, is not a symlink to a claimed path,
    does not match `gates.inert`, and has no `.do-it/` or `.worktrees/` directory segment (do-it's own state and
    worktrees; see the bound below). `digest(UNCLAIMED paths + hashes)` is on every NARROW key as the dep line
    `dep @unclaimed/ {digest}` (`@unclaimed/` ends with `/`, so no file path collides). WIDE keys are unchanged (they
    carry the tree digest). So:
    - editing a claimed member reruns only the files whose closure holds it (and every WIDE file, as before);
    - editing any unclaimed file (an env file, a database, a plugin module, a base config, a README) reruns every file of
      the leg;
    - an unchanged tree reuses everything.
  - **Where it is computed.** CLAIMED needs every file's closure, which exists only in `keys.json`, after `core` is
    recorded in `run_start`. So the digest is not literally part of the CORE component (that would trip the run-start
    `spine-drift` check). `gate decide` makes one claim pass over the leg (`gateFpUnclaimed`, the same classing code as
    `gateKeyFor`) and puts the digest on every NARROW key. It reuses the run's hash table: no second read of the tree.
    `decision.json` carries `unclaimed` (and `unclaimed_stats`); the jest, vitest and pytest adapters add the same line
    to their own NARROW keys, so the KEY_MISMATCH checks hold. `spine.json` carries `core_members`, `links` and `inert`.
    The digest is part of the `deps` component, so `gate results --why` says `invalidated: deps` for an unclaimed edit.
  - **Cannot be turned off by accident.** There is no switch. A NARROW key built without a digest (a caller that skipped
    the claim pass, a decision without one) carries the tree digest in its place: reuse is lost, never safety. An old
    `spine.json` without `core_members` claims less (more unclaimed). A claim set computed over a subset of the leg
    (a path filter, the vitest `edit` selection) gives a different digest from the full leg's, so reuse across the two
    selections is lost, not wrongly granted.
  - **`gates.inert`** (list of globs, default `[]`, §2.4): matching paths are left out of UNCLAIMED. **Declaring a file
    inert asserts that no test reads it; a wrong declaration is the owner's fail-open.** It is honoured from the
    workspace settings file and a run flag only (a global value is ignored with a warning, so it cannot narrow every
    repository at once), every `gate run` names the declared patterns in its warnings, and a pattern that does not parse
    or that matches every path (`*`, `**`, `**/*`) is ignored with a printed line. Matching follows the NEVER set (a
    pattern without `/` matches the basename).
  - **A32's own fail-opens (R3-A, R3-B) are closed by A33**, not by more rules: the static sqlite/dbm "outside the hash
    table" exemption and the `dotenv/config` preload rule stay, because the files they missed (dbm's suffixed files, an
    ATTACHed database, a `DOTENV_CONFIG_PATH` file) are unclaimed, so their edits rerun the leg.
  - **Residual edges added (cheap, CORE):** pytest `-p NAME` in `addopts` (ini, cfg, toml string or list),
    `PYTEST_ADDOPTS` and the runner argv is resolved as an import and walked as CORE (`-p no:…` and names that resolve to
    no repo module are skipped; R3-C). A `<rootDir>/…` literal in a walked node module (a spread or re-exported base
    config) is resolved against the repository root and walked as CORE (R3-E3). A JSON jest config (`jest.config.json`,
    package.json `jest`) naming dotenv applies A32's `.env*` rule (R3-E1). With dotenv loaded, a tracked
    `DOTENV_CONFIG_PATH` file is a member (R3-B), and a vitest leg claims the root `.env*` files (vite's envDir; R3-D,
    R3-E2). No read-API token was added.
  - **Own-state exclusion (v2.1, A29 list update).** do-it writes under `.do-it/` between runs (run state, hook
    counters), so those paths are left out of UNCLAIMED at any depth, tracked or not; `.worktrees/` likewise. **A test
    that reads a file under `.do-it/` or `.worktrees/` that no closure names is not covered**: its edit keeps NARROW
    rows reusable until the nightly clean run. A claimed file there (a static import) still moves its claimants' keys.
    WIDE keys are not changed by this: they carry the tree digest, which still includes un-ignored `.do-it/` files, so
    on a project that does not ignore that directory a do-it write reruns every WIDE file.
  - **Re-keying a runner that learns closures while it runs (vitest).** Before a first run no closure exists, so decide
    claims only test files and CORE, and the rows written would never match the next run (T-A3-02, 06 and 07 failed).
    The reporter writes the closures it saw to `claims.json`; after the runner exits, `gate run` appends a copy of each
    NARROW finish row under the digest of that claim set, over the start-of-run hashes (`gateVerdictRekey`). A copy is
    written only when the learned entry plus decide's digest reproduces the row's own key, so only the `@unclaimed/`
    line and the `deps` component change. No copy after a solo rerun. The fold and compaction de-duplicate finish rows
    on (type, run_id, file, leg, **key**). A killed run is never re-keyed: `--resume` reruns its finished files once.
  - **Cost bounds.** A filtered run and a full run have different claim sets, so neither reuses the other's NARROW rows
    (each reuses its own). A file claimed by one test only, whose closure record is lost or corrupt, becomes unclaimed
    and reruns the leg. Untracked, not ignored files are in the universe: a host that writes its own state under an
    un-ignored directory of the project other than `.do-it/` moves the digest each time it writes.
  - **Decide cost.** Each table dep is now looked up once per run. Before, two realpath calls per (file, dep) pair gave,
    on the pilot jest leg (one sample each, loaded machine, measured in a harness and not through `gate decide`), 103 s
    for the claim pass and 128 s for key composition, against the adapters' 120 s decide timeout. After: 1.7 s and 19 s.
  - **Cases.** [REAL] through `gate run`; the nine repro cases are red on 8453a25 ("a stale PASS was reused"), each with a
    no-edit run that reuses everything: T-A33-X1 (pytest, dbm.dumb fixture opened by its suffix-less name), X2 (pytest,
    sqlite `ATTACH` in SQL text), X3 (jest, `DOTENV_CONFIG_PATH`), R3C (pytest `-p plug_r3`), R3D (vitest `loadEnv`), E1
    (`jest.config.json` dotenv), R3E2 (vitest `import.meta.env`), E3a/E3b (jest base config spread / re-exported with
    `<rootDir>/` setup). X1 and X2 rest on the digest; the other seven also hold on their residual edges. Precision:
    T-A33-a/b/d (jest, pytest), T-A33-c (jest, `gates.inert`), T-A33-e (jest, own state), T-A33-V1 (vitest first-run reuse),
    T-A33-V2 (vitest literal member class). Units T-A33-01 to 11 and 13 (T-A33-12 only checks the solo guard in the source text).
  - **Earlier cases.** CP-04 G4's reuse check did not discriminate (its database was unclaimed: 0 reused); v2.1 gives it a claimer spec and asserts a non-zero reuse. The 24 earlier [REAL] fail-open and precision cases pass, and pass again with the claim digest
    pinned to a constant, so each still rests on its own fix. Where a control failed because the hidden file was
    unclaimed, a claimer spec now names it (CP-04 F1 to F7, G1 to G3; r2 B1, B2, C2, C3, C5; T-A1-18). Cases without a
    reuse control (r2 A1 to A4 among them) can now pass through the digest alone. T-A32-Rb and Rc make their "unrelated"
    edit to a claimed member, and T-A32-Rd2 is the A32 half of Rd (red on A31).
  - **Measured read-only on the three pilots (v2.1, after the own-state exclusion).** Closures built once at HEAD. For each
    of 3 recent commits, the changed paths are given new hashes and every key is recomposed; a CORE hit reruns the leg.
    A key-level replay, not a gate run of each commit. "Without A33" pins the unclaimed digest to a constant. "Inert
    set" = `gates.inert` of `**/*.md`, `docs/**`, `.github/**`, `**/*.txt`, `LICENSE*`.

    | leg | WIDE + NARROW = files | UNCLAIMED / hashed | rerun, 3 commits | with the inert set | without A33 |
    |---|---|---|---|---|---|
    | jest | 1753 + 158 = 1911 | 2160/4353 | 1911, 1911, 1911 | 1911, 1911, 1911 | 1754, 1753, 1753 |
    | pytest | 960 + 0 = 960 | 911/2389 | 960, 960, 960 | 960, 960, 960 | 960, 960, 960 |
    | vitest (static import walk) | 591 + 240 = 831 | 1252/2433 | 831, 831, 831 | 831, 831, 831 | 595, 595, 591 |

    **Cost, plainly.** The exclusion changes none of these nine results: a commit's diff holds no do-it state. The inert
    set changes none either: it takes 57 to 76 paths per pilot out of the universe, but every one of the eight commits
    that changed an unclaimed path changed source code, test data or an asset. (The ninth hit CORE.) Without A33 the
    same edits would have reused about 8% of the jest leg, 29% of the vitest leg and none of the pytest leg; the rest is
    WIDE. An unchanged tree reuses every passed file: two real `gate run`s in a scratch clone of each pilot (vitest full
    leg 836 reused, 7 ran; pytest full leg 922 reused, 36 ran; jest one source directory 64 reused, 4 ran), where the
    files that ran the second time were the failed and the skipped ones.
  - **The reporter classes every member on the wide hits (v2.1, a defect from A31).** The vitest closure did not check a
    member added by the literal or snapshot rule against `wide_hits`, so the reporter said NARROW where decide said WIDE:
    KEY_MISMATCH, no row, and a second run on an unchanged tree FAILed with "no result" (9 files on the pilot vitest
    leg). Case T-A33-V2.

- **A34 Safe resume: one whole-tree digest on every key (owner ruling 2026-12-22; 1.3.0).** Supersedes A33's claim set.
  Where this text and A33 (or A17/A22/A29/A31/A32 on what a key covers) differ, this text holds.
  CP-04 round 4 (B1) found an ordinary stale PASS under A33: test A reads a config file through an installed library
  that reads by convention, test B imports the same file, so B "claims" it, the file leaves the unclaimed digest, and
  editing it reruns only B. B1a (a `package.json` `main` switch) and B1b (a stale vitest closure sidecar claiming a file
  no test imports any more) are the same class. Measured on 9 recent commits of the three pilots, reuse between two
  commits was zero anyway (A33 v2.1 replay), so 1.3.0 ships "safe resume" and per-test narrowing is deferred to 1.4.
  - **The rule.** One digest, the tree digest, over the universe: every tracked file plus every untracked file that is
    not ignored, minus do-it's own state (any path with a `.do-it/` or `.worktrees/` directory segment) and minus the
    `gates.inert` matches. It is on every key: WIDE keys carry it as the `tree` line, NARROW keys as the dep line
    `@unclaimed/ {digest}` (the same value; the line keeps its name so the adapters' key composition is unchanged).
    Nothing is claimed, so no closure, learned or not, can take a file out of it.
  - **Each path's line (CP-04 r5, v2.3)** holds the path, its content hash and its facts read from disk: type, exec
    bits, and a symlink's own text. So retargeting a symlink (to a directory, or dangling) and a `chmod` rerun the leg,
    tracked or not. A file with no hash (over 256 MB, unreadable) carries size and mtime. An untracked repository
    inside the repo is keyed like a submodule checkout. An inert glob that matches every file with an extension
    (`*.*`) is refused, like `**`.
  - **What is reused.** A file whose last result on the same key is PASS. In practice: on an unchanged tree every
    passed file is reused, NARROW and WIDE, by every runner, a first vitest run included (its rows are reused by the
    second run with no post-run step). A write under `.do-it/` or `.worktrees/` and an edit to a `gates.inert` path
    keep that reuse, for WIDE files too. A filtered run and a full run carry the same digest, so they share rows.
  - **What is not reused.** A FAILed, skipped or flaky file always reruns. Any other change reruns every file of the
    leg: a commit, an uncommitted edit, a new untracked file that is not ignored, a delete, a submodule checkout or
    dirty state, and any change to a git-ignored `.env*` file (below). The keys' other components (runner and argv,
    CORE, installed packages, declared env, platform) still move the keys as before.
  - **Ignored `.env*` files (I1).** Every git-ignored file whose name starts with `.env` (for example `.env.local`,
    `.env.test.local`) is keyed by default, without `gates.reuse.env_files`, through the same salted HMAC env lines as a
    declared env file: digests only, never values and never a plain SHA-256 (G-6). Its creation, edit and deletion each
    move every key. They are added to the manifest's `env_files`, so the adapters redact their values from failure
    text. Wholly ignored directories (`node_modules/`, `dist/`) are listed as one entry by
    `git ls-files -o -i --directory` and are not walked.
  - **Submodules (I2).** A gitlink (mode 160000) is keyed by the index gitlink, the checked-out HEAD, a digest of
    `git diff HEAD --binary` inside it and the content hash of each untracked, not ignored file inside it. An absent
    directory and an empty (not initialised) one are states of their own. When the state cannot be determined (files
    but no repository, a broken `.git`, a nested submodule) the spine sets `reason: submodule-unknown`: no key, every
    file runs.
  - **Closures, CORE and the class stay** where reports and code use them (`--why`, the row's `components.class`, the
    KEY_MISMATCH checks, CORE invalidation). Correctness no longer depends on them: every key holds the tree digest.
  - **Removed.** The vitest post-run re-key (`gateVerdictRekey`, the reporter's `claims.json`): the digest does not
    depend on learned closures, so decide's digest is already the next run's. The fold keeps `key` in its de-dup tuple
    (two rows of one run on different keys are different facts). A33's "remaining bound" and its claim-set cost bounds
    no longer apply.
  - **Bounds, plainly.** The gate sees only the universe and the key components. A test that reads something outside
    them can reuse a stale PASS until the nightly clean run (S2), which never reuses:
    - a git-ignored file whose name does not start with `.env` (an ignored fixture, cache or build output), and an
      `.env*` file inside a wholly ignored directory;
    - a file under `.do-it/` or `.worktrees/`, or a path declared in `gates.inert` (the owner's assertion that no test
      reads it; it stays opt-in, project settings or run flag only, no default list);
    - an empty directory, git metadata a test reads (tags, HEAD), and what lies behind a symlink that points outside
      the repository or into an ignored directory (the link's own text is keyed);
    - inside an untracked repository: an ignored `.env*` file and an edit to a skip-worktree file; a file over 256 MB
      edited at the same size with its mtime restored;
    - files outside the repository, environment variables not declared in `gates.reuse.env`, services, databases and
      the network;
    - an edit made while a run is in progress (rows are keyed at start-of-run hashes).
  - **Cases.** [REAL] through `gate run`, red at b3bc07b and green after: T-A34-B1 (jest and vitest), T-A34-B1c (jest, the
    real `cosmiconfig`), T-A34-B1a and T-A34-B1b (vitest), T-A34-I1 (vitest, `.env.test.local` edited, deleted, created;
    no value under the store), T-A34-I2 (jest, a checkout and two dirty edits inside a submodule), T-A34-C (jest,
    vitest, pytest: a NARROW, a WIDE and an always-failing file with `.do-it/` not ignored; same tree, a `.do-it/`
    write and an inert edit reuse every passed file; a normal edit reruns all; the FAILed file reruns every time).
    Units T-A34-01 to 03. Updated to this contract: T-A33-01, 02 and 04 and the earlier [REAL] cases listed in the
    build report that asserted partial reuse after an edit; every assertion that a stale PASS reruns is kept. Where an
    earlier case needed a reused file next to an edited one (T-V2-01, T-V2-16, T-V1-12 d), the edited file is declared
    inert. The CP-04 F and G cases and their claimer specs now pass through the digest alone: they no longer show that
    each evasive form is caught by its own fix.
  - **Measured.** Two `gate run`s on an unchanged tree in a scratch clone of the pilot vitest leg (843 files): run 2
    reused 836 and ran 7, the 3 failed and 4 skipped files of run 1. Listing the ignored files for I1 took about 80 ms
    on each pilot.

## 12. Changelog
- v2.3 2026-12-23 (CP-04 round 5): A34 keys each path's type, exec bits and symlink text, and an untracked repository
  inside the repo by its HEAD and dirty state; `*.*` is refused as an inert glob. Cases T-A34-04, T-A34-05, T-A34-L.
- v2.2 2026-12-22 (owner ruling): A34 safe resume: one whole-tree digest (own state and `gates.inert` left out) on every NARROW and WIDE key, superseding A33's claim set and its remaining bound; git-ignored `.env*` files keyed by HMAC by default (I1); submodules keyed by HEAD and dirty state, unknown state allows no reuse (I2); vitest post-run re-key removed.
- v2.1 2026-12-22 (A33 addendum): `.do-it/` and `.worktrees/` paths left out of the unclaimed universe (A29 bound added); T-CP04-G4 reuse check made to discriminate; vitest literal-member class fix (T-A33-V2); replay re-measured.
- v2.0 2026-12-22 (owner ruling): A33 unclaimed-files digest on every NARROW key, `gates.inert`, residual CORE edges (R3-C, R3-E), post-run re-key for vitest (changes the fold's de-duplication), one dep lookup per run; measured on the three pilots.
- v1.9 2026-12-22 (owner ruling): A32 precision rule for CORE reads: runner configs judged on code not comments, static reads and `dotenv` make members instead of `wideAll`; jest and vitest pilot legs no longer `wideAll` (jest 91.7% WIDE; vitest at least 34.4%, closure share not measured), pytest stays 100%.
- v1.8 2026-12-18 (CP-04 round 2 fix): A31 CORE modules' closures scanned and `wideAll` on a CORE read or load (R2-A), vitest `.snap` and `toMatchFileSnapshot` members (R2-B), missing read APIs and spawn wrappers listed and the tracked-name literal rule (R2-C), pytest adapter honours `wide_all`; A29 list update; pilot WIDE share re-measured (every pilot leg 100% WIDE through `wideAll`; the jest config's own `dotenv/config` setup is a real read).
- v1.7 2026-12-18 (CP-03 fix): A30 T-V1-18 private TMPDIR (F-1) and `--check-tree` rejects a skip record when the train gate is declared (F-2).
- v1.6 2026-12-18 (CP-04 fix): A22's dynamic-scan comment-line drop and prose exemption withdrawn (a regex line is not a JS line); A29 fail-closed triggers (`\u` escapes, `arguments`, computed loader members, spawn wrappers, Python file-backed stores), the documented closure-scan bound, and the pilot jest WIDE share re-measured.
- v1.5 2026-12-18 (release hardening): A23 train `--check-tree` refusals exit 1 (supersedes A13's exit 3); A24 to A27 fold the S2 (all seven), A2, A3 and wiring amendments; the no-gate train skip holds off `main`, outside git and with unmerged slices; A28 documented limits.
- v1.4 2026-12-18 (closure lane): A22 A17-py fail-closed pytest closure and §4.6 Python list extended; §4.6 `glob`/`git ` precision; vitest residual forms; dynamic-scan prose and comment-line exemptions, with the pilot WIDE share measured.
- v1.3 2026-12-18 (CP-02 fix): A17 closure fail-closed and fs reads WIDE (§4.6 extended); A18 to A21 fold the W2 builder amendments and readings; A11 names `DO_IT_GATE_KEEP_RUN_DIR` and `DO_IT_GATE_DECIDE`.
- v1.2 2026-12-18 (owner: one-home ships first): A16 release 1.3.0 and one-home paths; no case or interface change.
- v1.1 2026-11-06 (owner G4): plan approved in full with A15; OQ-1 to OQ-4 take their recommendations; A14 kept; contract final.
- v1.1-draft 2026-11-06 (owner ruling, do-it 1.1 R3): A15 host-agnostic core; PRD-6, E1/E2, SQ-E, A10 content, rules 17 and 18 moved to the pilot consumer's program.
- v1.1-draft 2026-11-06 (final draft): A14 runner start failure (conductor ruling).
- v1.1-draft 2026-11-06 (later): A12 coordination with do-it 1.1, A13 train outcomes; pinned to origin/main d38cedb; release 1.2.0.
- v1.1-draft 2026-11-06: squad amendments A1 to A11 folded; default R24 added (Fernando Ott ratifies at G4).
- v1.0-draft 2026-11-06: frozen from docs/01 to docs/06 for squads; rulings D1 to D5 applied; defaults R1 to R23 recorded for G4 (Fernando Ott ratifies).
