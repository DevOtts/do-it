# CP-04 round 3 adversarial review: the A32 precision rule (do-it 1.3.0, RTG)

Reviewer: cp04r3 adversarial (built none of this). Tree `.worktrees/rtg-cp04r3` @ 8453a25 (detached), read-only.
Date 2026-12-22. Every `gate run` and test run went through `gate queue --label cp04r3`. The real runners are the
jest/vitest/pytest pilot binaries from `real-env.sh`, and the pilots were not touched. Each attack repo was a temp
directory, deleted afterwards.

Two kinds of evidence, labelled on every item:
- **REAL**: through `gate run` with the real runner. Run 1 PASS; edit + commit; run 2 `COMPOSED … PASS`, exit 0; the
  runner run directly on the same tree FAILs.
- **probe**: `gateFpCore` called directly on a temp git repo, showing the expected member missing and `wideAll` false.
  A probe-only OPEN is not a fail-open by the lead's definition. It shows where to look.

**Ablation** means the same input run on a copy of 8453a25 whose spine source and bundle are reverted to `9f74fe1^`
(A31 without A32). Every change between the two is A32.

## Verdict: FAIL

- A32 does what it says on its own cases, and the earlier rounds still hold:
  - The 4 A32 [REAL] cases pass, and so do the 9 CP04R2 cases and the 11 CP-04 cases: `# tests 24 # pass 24 # fail 0`.
  - Ablation shows Ra, Rb and Rc depend on A32 code. Rd does not discriminate (it passes either way).
- A32 opens one REAL fail-open class of its own and widens a second:
  - **R3-A (MEDIUM, plausible normal code; caused by A32).** A static sqlite/dbm/shelve path outside the hash table is
    treated as "no dependency". That is wrong in two ways:
    - dbm and shelve backends add suffixes, so the tracked fixture files are in the hash table under other names;
    - sqlite `ATTACH` reads a tracked database named only inside SQL text.
  - **R3-B (MEDIUM, documented dotenv feature; caused by A32).** `dotenv/config` honours `DOTENV_CONFIG_PATH`, so the
    file it reads need not be a `.env*` file at the root, the config's directory or their ancestors.
- Two idiomatic fail-opens predate A32 and are newly found (REAL):
  - **R3-C (HIGH, idiomatic).** pytest `addopts = -p <local plugin>`: the plugin module is never CORE.
  - **R3-D (HIGH, idiomatic).** vitest config `test.env: loadEnv(...)` reads `.env*` files, and they are never members.
  - **R3-E (HIGH, idiomatic).** Three cases:
    - `jest.config.json` (or package.json `jest`) with `setupFiles: ["dotenv/config"]`: the tracked `.env` is not a
      member;
    - vitest `import.meta.env` read from a tracked `.env.test`;
    - a config that spreads or re-exports a base whose `setupFiles` are `<rootDir>/…`: the setup module is not CORE.

The rule is "PASS only if no idiomatic fail-open". R3-C, R3-D and R3-E are idiomatic, and A31 and A32 both miss them. R3-A and
R3-B were caused by A32. So the verdict is FAIL. If the lead scopes this round to A32 alone, R3-A and R3-B still need a
fix or an explicit bound in A29.

## 1. Re-runs and ablation

| set | result on 8453a25 | on the ablated copy |
|---|---|---|
| T-A32-Ra (jest `.env`) | PASS | FAIL: "the env spec is reused after an unrelated edit" (`FRESH … 0 reused … 2 ran now`) |
| T-A32-Rb (pytest seed.json) | PASS | FAIL: the unrelated edit reran 14/14 |
| T-A32-Rc (jest config comment) | PASS | FAIL: `FRESH … 0 reused … 2 ran now` |
| T-A32-Rd (jest unresolvable read) | PASS | PASS: it was already WIDE under A31, so it does not discriminate under ablation |
| T-CP04R2-A1..A4, B1, B2, C2, C3, C5 | 9/9 PASS | not re-run |
| T-CP04-F1..F7, G1..G4 | 11/11 PASS | not re-run |
| R3-A X1 (dbm suffix), X2 (ATTACH), R3-B X3 (DOTENV_CONFIG_PATH) | run 2 reuses the stale PASS (fail-open) | run 2 reruns the spec and FAILs, e.g. `[FAIL push: 1 of 14 files FAIL (tests/test_dbm.py) · 0 reused … · 14 ran now]`: **REAL ablation, so caused by A32** |

Command: `gate queue --label cp04r3 -- node --test --test-concurrency=1 core/gates/tests/{jest,pytest}/a32-precision.test.mjs core/gates/tests/{jest,vitest,pytest}/cp04{,r2}-fail-open.test.mjs`
with the real decide. Output: `# tests 24 # pass 24 # fail 0 # skipped 0`.

## 2. Fail-opens

### R3-A: the sqlite/dbm "ignored or missing" exemption (A32 (2), caused by A32) — REAL

1. **dbm suffix (X1, REAL; shelve too, probe).**
   - `tests/conftest.py`:
     ```python
     with dbm.open('tests/data/cache', 'r') as db:
         return db[b'k']
     ```
     The fixture is `dbm.dumb`, so the tracked files are `tests/data/cache.dat` and `tests/data/cache.dir`.
   - Run 1 PASS. The fixture is regenerated with a new value and committed.
   - Run 2: `[COMPOSED push: 14/14 files PASS · 12 reused … · 2 ran now]`, exit 0, spec reused. pytest run directly:
     exit 1.
   - Cause: `gateFpPyReads` step 3 resolves `tests/data/cache`, which is not in the hash table, so it masks the call as
     "no dependency". ndbm adds `.db`, dumb adds `.dat`/`.dir`/`.bak`, and `shelve.open` behaves the same way (probe P1).
   - So A32's premise ("no key can see such a file") is false here: the suffixed files are tracked.
   - Ablation: under A31 the conftest's `dbm` token widened the leg (probe P11/P1 `wideAll=true`).
2. **sqlite ATTACH (X2, REAL; Node better-sqlite3 analog, probe P12).**
   - The fixture does:
     ```python
     sqlite3.connect(':memory:')
     conn.execute("ATTACH DATABASE 'tests/data/ref.db' AS ref")
     ```
   - `ref.db` is tracked and is edited between the runs.
   - Run 2: `COMPOSED push: 14/14 files PASS … 12 reused`, exit 0, spec reused. Run directly: exit 1.
   - Cause: `:memory:` is masked, so `import sqlite3` is masked as fully recognised and no token is left. The path sits
     inside SQL text that has whitespace, so the literal rule skips it.
   - Ablation: `wideAll=true` under A31 (`sqlite3` token).

**Fix suggestion:**
- dbm/shelve: make every tracked file whose path starts with the opened path plus `.` a member. If none exists and the
  path is not provably temporary or memory, widen.
- sqlite: keep the `sqlite3` / `better-sqlite3` / `node:sqlite` token live whenever SQL text in the module contains
  `ATTACH` or `load_extension`. Alternatively, mask only a connect whose path is tracked, tmp or memory and whose
  connection object is never handed SQL from outside a literal.

### R3-B: `dotenv/config` with `DOTENV_CONFIG_PATH` (A32 (1), caused by A32) — REAL (X3)

- jest config: `setupFiles: ['dotenv/config']`. The gate and jest run with `DOTENV_CONFIG_PATH=config/test.env`, and
  `config/test.env` is tracked and edited.
- Run 2: `[COMPOSED push: 1/1 files PASS · 1 reused … · 0 ran now]`, exit 0. jest run directly: FAIL.
- Cause: the side-effect form makes only the `.env*` files of the root, the config's directory and their ancestors
  members. `dotenv/config` also takes its path from `DOTENV_CONFIG_PATH` (and from `dotenv_config_path=` argv), as the
  dotenv README documents.
- Ablation: A31 widened on the `dotenv` word (probe P3 `wideAll=true`).

**Fix suggestion:** when the preload form is used and `DOTENV_CONFIG_PATH` is set in the gate's env, resolve it and make
the file a member, or widen. A `dotenv_config_path=` argument in the runner argv should widen.

### R3-C: pytest `-p <local plugin>` is never CORE (predates A32) — REAL (X4)

- `pytest.ini`: `addopts = -m "not integration" -p plug_r3`. The root module `plug_r3.py` defines the fixture
  `answer`. The test uses the fixture and imports nothing.
- Edit the plugin to return 43.
- Run 2: `COMPOSED push: 14/14 files PASS … 12 reused`, exit 0. Run directly: exit 1.
- Cause: only `conftest.py`, `pytest_plugins` and `importorskip` join the Python CORE walk. A `-p` value in `addopts`
  (ini or pyproject) is never resolved.
- The same class covers a `pytest11` entry point of the repo's own package installed in editable mode (probe P10).
- Ablation: open on A31 too (probe).

**Fix:** parse `-p NAME` out of `addopts` (ini/cfg/toml) and the passthrough argv. Resolve NAME like an import and queue
it. A `-p` that cannot be resolved, or a `pytest11` entry point in the repo's own pyproject, should widen.

### R3-D: vitest `loadEnv` in the config (predates A32) — REAL (X6)

- vitest config `test: { env: loadEnv('test', process.cwd(), '') }`, with `.env.test` tracked and edited.
- Run 2: `[COMPOSED edit: 9/9 files PASS · 8 reused … · 1 ran now]`, exit 0, spec reused. vitest run directly: FAIL.
- Cause: `loadEnv` is in no list, and `.env*` become members only on a `dotenv` reference.
- Ablation: open on A31 too (probe P8).

**Fix:** treat `loadEnv` (from `vite`) in a config, and vite's own env loading (`envDir`), as a dotenv reference: make
the `.env*` files of `envDir` (default root) members.

### R3-E: env files and setup modules outside JS config code (predates A32) — REAL

Each case below: run 2 `COMPOSED … PASS`, exit 0, spec reused; the runner run directly FAILs. Each is open on the
ablated copy too (probes V1–V4, P9).

- **R3-E1 (HIGH, idiomatic): `jest.config.json` with `setupFiles: ["dotenv/config"]` (Y1).**
  - A tracked `.env` is edited. Result: `COMPOSED push: 1/1 files PASS · 1 reused · 0 ran now`.
  - JSON configs never reach `gateFpJsReads` (`nodeLike` excludes `.json`), so the `.env*` rule that T-A32-Ra proves for
    a JS config does not apply.
  - The `jest` key in package.json is the same (probe V2).
- **R3-E2 (HIGH, idiomatic): vitest `import.meta.env.VITE_*` from a tracked `.env.test`, with no config code (Y3).**
  - Result: `COMPOSED edit: 9/9 files PASS · 8 reused · 1 ran now`.
  - vite loads `envDir` `.env*` files for every test run.
- **R3-E3 (HIGH, idiomatic): a config that spreads or re-exports a base whose `setupFiles` use `<rootDir>/…`.**
  - Covers Y4 (root `jest.base.js` spread) and X5 (`config/jest.base.js` re-exported).
  - The setup module is edited. Result: `COMPOSED push: 1/1 files PASS · 1 reused · 0 ran now`.
  - `<rootDir>` is rewritten only for the root config files. The base is walked as a runtime module, and the literal
    rule skips strings containing `<`. The jest adapter's per-file closure does not add setup files either.

**Fix:** judge JSON and package.json configs with the same `dotenv` rule. Treat vite env loading as a dotenv reference
for vitest legs. In every module reached from a config, resolve `<rootDir>/…` literals against the config's directory
(or its `rootDir` when that is static), and widen when that is not possible.

## 3. LOW (adversarial; for the A29 bounds list)

Each needs a decoy or a contrived line. A mis-resolved static read only fails open when a tracked file also sits at the
wrong path. Otherwise `gateFpReadFiles` returns null, nothing is masked, and the leg widens. All are probe-level, and
each is `wideAll=true` on the ablated copy, so all are caused by A32.

- **cwd change before a relative static read:**
  - Python: `os.chdir(os.path.dirname(__file__))` then `open('seed.json')` (P4).
  - Node: `process.chdir(__dirname)` then `readFileSync('seed.json')` (P4b).
  - Each needs both `seed.json` and `tests/seed.json` tracked. A relative literal is resolved against the repo root.
- **`__dirname` shadowed in an ESM setup file:** `const __dirname = path.resolve()` (cwd), with both
  `fixtures/seed.json` and `test/fixtures/seed.json` tracked (V5).
- **A symlinked `conftest.py` with `Path(__file__).resolve()` or `os.path.realpath`:** `resolve`/`realpath` are taken as
  identity (Q18).
- **Config lexer misreads a division as a regex.** This happens after a postfix `++`/`--` (Q10), a property named like a
  keyword (`o.in / 2`, Q9), or a trailing-dot number (`1./2`, Q8). A later `///` or `"x/y" … "http://"` on the same line
  then starts a fake `//` comment, and the rest of the line, read calls included, is blanked.
  - Fix: set `prev='w'` after `++`/`--`, after a word preceded by `.`, and after a number. Or return null (unsure)
    whenever a regex-read `/` and a `//` share a line.
- **Gate run from a subdirectory (not tested).** The repo is the git toplevel, but the runner runs in `ctx.cwd`, and
  configs are taken only at the root. A32's "relative literal = repo root" assumption inherits this. Name it in the bound
  or refuse a non-root cwd.

## 4. Forms tried that held

### Config lexer (all widened)

- a template literal containing `//`;
- a regex `/[//]/`;
- `"/* */"` and `"*/"` in strings;
- a regex after `)` containing a quote (unsure → raw);
- a TS generic `<T,>()` followed by a `//` comment;
- `defineConfig(async () => …await readFile(env))`;
- `module.exports = require('./jest.base')` with a read in the base (the base is walked as a runtime module).

### Static resolution (all widened, or the member was correct)

- `new URL(var, …)`;
- a `Path` constant read later;
- `Path.cwd()`;
- `process.cwd()`;
- `path.join(__dirname, '..', CONST)`;
- `fs.readdirSync(static)` then a computed `require`/`readFileSync`;
- `pytest_plugins` built from `os.listdir` (A31 dynamic);
- `pytest_plugins` built from `(Path(__file__).parent / 'plugins').iterdir()` (`read_text`/§4.6 left);
- a local `def Path` shadowing pathlib;
- `open` rebound to `io.open` (member correct).

### dotenv

These widen:
- an aliased `load_dotenv as ld`;
- `import dotenv as de`;
- `dotenv.main.load_dotenv`;
- `find_dotenv('.env.test')` as an argument;
- `config({ path: [...] })`;
- `processEnv:`.

Also checked:
- `find_dotenv()` walking up is covered: the ancestors of the module's directory are members, and under xdist
  `_is_interactive` falls back to cwd, which is the root.
- `dotenv-flow` widens (16517d9).

### sqlite on an ignored path

A DB built from tracked seed SQL read statically holds: the seed is a member. A persisted ignored DB is equally stale
when the runner is run directly, so it is not a gate-specific fail-open.

## 5. Hygiene

- The only file written in the tree is this one. Temp repos, the ablated copy and the probe scripts lived in the
  session scratchpad and were deleted.
- The pilots were read-only and not modified.
- No pilot repo names and no home paths appear in this file.
