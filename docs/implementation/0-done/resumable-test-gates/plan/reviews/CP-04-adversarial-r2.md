# CP-04 round 2 adversarial review: closure scanners after the CP-04 fix (do-it 1.3.0, RTG)

Reviewer: cp04r2 adversarial (built none of this). Tree `.worktrees/rtg-cp04r2` @ ca23be1 (detached), read-only.
Date 2026-12-18. Every `gate run` and test run went through `gate queue --label cp04r2`. Real runners: jest 29.7.0,
vitest 4.1.9, pytest 7.4.4 + xdist (pilot `.venv`), Node 22.23.2. Each attack repo lives in a temp copy, deleted afterwards.

## Verdict: FAIL

The CP-04 fix holds. All 11 regression cases are real end-to-end proofs, and the comment and prose exemptions are gone.
Three idiomatic fail-open classes remain. Each was proven with the real runner through `gate run`: run 1 is a FRESH PASS,
a tracked file the spec depends on is edited and committed, run 2 reuses the old PASS, and the runner run directly on the
same tree reports the failure.

- **R2-A (HIGH, idiomatic; not in A29).** A CORE file's own dependencies are never seen. Examples: a file read by a
  `conftest.py` fixture or by jest/vitest `setupFiles`, and, with no read API at all, a Python module imported only by
  `conftest.py`.
- **R2-B (HIGH, idiomatic; not in A29).** vitest snapshot files are not closure members. jest adds the `.snap`; vitest
  does not.
- **R2-C (HIGH, idiomatic; covered only by A29's catch-all wording).** A read API missing from the lists, on a path built
  with `path.join` / `os.path.join`. Examples: `node:sqlite` (Node's twin of G4), `dotenv.config({path})`, supertest
  `.attach()`, `xml.etree.ElementTree.parse`, SQLAlchemy.

The lead's rule is "PASS only if no idiomatic fail-open remains", so the verdict is FAIL. R2-C is named in A29's bound
("a read API … not in the lists"), so the lead has to rule whether that wording is enough for idiomatic stdlib and
built-in forms. R2-A and R2-B are not covered by any A29 wording.

## 1. The 11 regression cases are real proofs

- **On ca23be1:** `node --test core/gates/tests/{jest,vitest,pytest}/cp04-fail-open.test.mjs` gives
  `# tests 11 # pass 11 # fail 0`.
  - jest run 2: `[FAIL push: 7 of 8 files FAIL (…) · 1 reused … · 7 ran now …]`
  - tsx: `[FAIL push: 2 of 3 files FAIL …]`
  - pytest G4: `[FAIL push: 1 of 14 files FAIL (tests/test_g4.py) · 11 reused …]`
  - vitest F7: `[FAIL edit: 1 of 9 files FAIL (test/hidden.test.ts) · 7 reused …]`
- **Not a tautology.** Each case asserts on the gate's own outputs, never on what the classifier returned:
  - the spec's `finish` row in `results.jsonl` exists and says `FAIL`;
  - the gate exit is non-zero;
  - the outcome is not `GATE_PASS_COMPOSED`;
  - a static control spec is reused (`reused > 0`), so a FRESH-everything run cannot pass the case.
- **Ablation 1 (the exemption alone).** On a copy of ca23be1 I put back only the fd9a281 `//`-line drop: `dropLineComments`
  in jest and the `LINE_COMMENT_RE` pre-pass in vitest. Every A29 trigger stayed in place. Result:
  - F1–F7 turn red: `[COMPOSED push: 8/8 files PASS · 8 reused …]`, `3/3`, and vitest `9/9 … 1 ran now`;
  - G1–G3 stay green.
  - So the F cases discriminate exactly the exemption.
- **Ablation 2 (the whole fix).** I ran the ca23be1 test files against fd9a281's adapters and spine bundle. All 11 are red
  (`# pass 0 # fail 11`), each with a `COMPOSED … PASS` in run 2, G4 included
  (`[COMPOSED push: 14/14 files PASS · 12 reused …]`).

## 2. The comment exemptions are gone (ablation on the shipped scanners)

- **Code.** `core/gates/adapters/jest/closure.cjs` has no `LINE_COMMENT_RE`, `dropLineComments` or `REQUIRE_PROSE_RE`, and
  its exports no longer list `dropLineComments`. `core/gates/adapters/vitest/closure.mjs` has no pre-pass:
  `dynamicHit` tests the raw text.
- **Behaviour.** `dynamicLoads` / `dynamicHit` count every one of these as dynamic:
  - `// const m = require(name);`
  - `/* require(name) */`
  - `// we require the module here`
  - `const s = 'we require a name'`
  - `// import(name)`
  - the F1–F7 bytes.
- **What stays exempt.** The kept exemptions only: a hyphen-glued lint name (`global-require`, `no-require-imports`), and
  the `require.main === module` guard.

## 3. Fail-opens found (all through `gate run`, real runner)

| # | Form (minimal repro) | Runner | Run 2 | Direct run on the same tree | Class |
|---|---|---|---|---|---|
| R2-A1 | `tests/conftest.py` fixture: `open(os.path.join(HERE, "data", "seed.json"))`; test: `def test_seed(seed): assert seed["v"] == 1`; edit `seed.json` | pytest | `[COMPOSED push: 17/17 files PASS · 15 reused … · 2 ran now]`, exit 0 | `FAILED tests/test_p1.py::test_seed - assert 2 == 1` | idiomatic |
| R2-A2 | jest `setupFiles: ['<rootDir>/test/seed.setup.js']`; the setup file runs `JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','seed.json')))` into a global; spec: `expect(global.SEED.v).toBe(1)` | jest | `[COMPOSED push: 6/6 files PASS · 6 reused … · 0 ran now]`, exit 0 | 5 failed (j1–j5), static passed | idiomatic |
| R2-A4 | `tests/conftest.py`: `from tests import seedhelper` and a fixture that returns `seedhelper.V`; test: `assert seedv == 1`; edit `tests/seedhelper.py` (no read API, no token anywhere) | pytest | `[COMPOSED push: 14/14 files PASS · 12 reused … · 2 ran now]`, exit 0 | `FAILED tests/test_c1.py::test_c1 - assert 2 == 1` | idiomatic (conftest importing factories or helpers) |
| R2-A3 | vitest `setupFiles: ['./slow.setup.ts', './seed.setup.ts']`; the setup reads `./fx/seed.json` with `readFileSync` | vitest | v1 reused (run 2: `11 reused`; it is not in the ran-now rows) | `FAIL test/v1.test.ts > v1` | idiomatic |
| R2-B1 | `expect(1).toMatchSnapshot()`; `test/__snapshots__/v2.test.ts.snap` edited (`1` → `2`) | vitest | v2 reused | ``Snapshot `snap 1` mismatched`` | idiomatic |
| R2-B2 | ``await expect('v=1\n').toMatchFileSnapshot('./__file__/v3.txt')``; the file is edited | vitest | v3 reused | ``Snapshot `file snap 1` mismatched`` | idiomatic |
| R2-C1 | `const { DatabaseSync } = require('node:sqlite'); new DatabaseSync(path.join(__dirname,'data','fx.db'))` | jest | in the 6/6 COMPOSED above | failed (by elimination, see the notes) | idiomatic (G4's Node twin; experimental on Node 22, a stand-in for `better-sqlite3`, which is static NARROW and was not run) |
| R2-C2 | same, ESM `import { DatabaseSync } from 'node:sqlite'` | vitest | v4 reused | `FAIL test/v4.test.ts > v4` | idiomatic |
| R2-C3 | `require('dotenv').config({ path: path.join(__dirname,'data','test.env') })` on a tracked env file | jest | in the 6/6 COMPOSED | failed | idiomatic |
| R2-C4 | supertest `request(app).post('/').attach('f', path.join(__dirname,'fixtures','up.txt'))` | jest | in the 6/6 COMPOSED | failed | idiomatic |
| R2-C5 | `ET.parse(os.path.join(HERE, "fixtures", "a.xml"))` (`xml.etree.ElementTree`) | pytest | in the 17/17 COMPOSED | `FAILED tests/test_p2.py::test_xml` | idiomatic |
| R2-C6 | `create_engine("sqlite:///" + os.path.join(HERE, "data", "fx.db"))` (SQLAlchemy) | pytest | in the 17/17 COMPOSED | `FAILED tests/test_p3.py::test_sa` | idiomatic; the fixer already named it as a residual |
| L1 | `Reflect.get(module, 'req' + 'uire').call(module, './j5dep')` | jest | in the 6/6 COMPOSED | failed | adversarial; listed in A29 |
| L2 | `(() => 0).constructor('return pro' + 'cess')()`, then `P['getBuiltin'+'Module']('mod'+'ule')['create'+'Req'+'uire'](__filename)('./a1dep.js')` | jest | `[COMPOSED push: 4/4 files PASS · 4 reused …]`, exit 0 | 3 failed (a1–a3) | adversarial; **not listed** |
| L3 | indirect eval: `const e = (0, eval); e('pro' + 'cess')`, same chain | jest | same 4/4 COMPOSED | failed | adversarial; **not listed** |
| L4 | `process.getBuiltinModule('mod' + 'ule')['create' + 'Req' + 'uire'](__filename)(…)`. This is also how `const { [k]: mm } = process` hides (h1). | jest | same 4/4 COMPOSED; h1 reused in the "holds" batch | failed | adversarial; **not listed** as such |
| L5 | `ld = globals()["__buil" + "tins__"]["__imp" + "ort__"]; ld("hid" + "den_mod")` | pytest | in the 17/17 COMPOSED | `FAILED tests/test_p4.py::test_g` | adversarial; **not listed** |

Notes on the table:

- **jest direct runs.** They captured totals only. The idiomatic batch gave `5 failed, 1 passed`, and the adversarial batch
  gave `3 failed, 1 passed`. The one passing file is the static control, whose dependency is never edited. So every
  hidden spec (j1–j5, a1–a3) failed by elimination.

- **"In the … COMPOSED".** In those batches every hidden-dependency spec sat in one repo, and run 2 ran none of them
  (no `finish` row in run 2).
- **The vitest batch.** Its run 2 line is `[FAIL push: 1 of 13 files FAIL (test/v5.test.ts) · 11 reused …]`. v5 (a `?raw`
  import) was correctly rerun; v1–v4 were reused.
- **L5 nearly passed by luck.** With the variable named `imp` it reran, because `imp` matches the loader prefix for the
  deprecated `imp` module. Renamed to `ld`, it hides.

### Why each class fails open (the code)

**R2-A: a read inside a CORE file is never seen.**

- The rule that decides WIDE never reads CORE files:
  - `gateKeyFor` (`core/spine/src/gate-fingerprint.mjs:864-886`) marks a file WIDE only from its own closure deps'
    wide bits, `core.wideAll`, or `unresolved`.
  - `gateFpCore` (`:476-578`) hashes the CORE files, but never reads their wide bits. It also never follows a file a
    CORE module reads at runtime.
  - pytest `Closure.of` skips `conftest.py` as a member (`do_it_gate.py`, the `basename == "conftest.py"` continue).
- So a `§4.6` token sitting in a CORE file (`open(`, `readFileSync`) widens nothing. The file it reads is in no key.
- **The pytest helper case (R2-A4).** `gateFpCore`'s static closure walk follows only Node extensions, so the Python
  modules a `conftest.py` imports are in no key either. CONTRACT §2.3 says CORE holds "every module the config references
  … with its closure", but for `conftest.py` that closure is never taken. This case needs no read API at all, so
  folding the CORE wide bits into the key (fix 1) does not close it.
- CONTRACT §2.3 and G-7 cover edits to the CORE file itself, not the files it reads. I found no prior ruling on this in
  CONTRACT, DECISIONS or the CP-01 to CP-03 reviews.
- **Pilot evidence that this is idiomatic.** The pytest pilot's `tests/conftest.py:155-171` is an autouse fixture. It reads
  `tests/fixtures/mention_types_seed.json`, a file regenerated by `scripts/check_mention_schema_drift.py --regen`.
- **Pilot impact today is small.** Measured read-only with the adapter's own `Closure`: 957 of 960 pilot pytest files
  are already WIDE, so only 3 files are exposed. The jest and vitest pilot setup files read nothing:
  - jest's `setupFiles` are `dotenv/config` and `loopback-default.setup.ts`;
  - vitest's setup imports `./fixed-clock` statically.
- The class matters for any adopter whose tests are mostly NARROW.

**R2-B: vitest snapshot files are not closure members.**

- vitest `closureOf` (`core/gates/adapters/vitest/closure.mjs`) walks only `importedModules` and adds no snapshot file.
- No file in the vitest adapter mentions `snap`. jest's `closureOf` adds `snapshotDefault(testPath)`.
- **Pilot evidence.** The vitest pilot tracks 4 `__snapshots__/*.snap` files, and 5 test files use snapshot matchers.
- The same gap applies to pytest snapshot plugins (syrupy `__snapshots__/*.ambr`) and to pytest-recording/vcr cassettes
  found by naming convention. Those are by reasoning only: the plugins are not installed in the pilot venv, and the
  static scan gives NARROW.

**R2-C: a read API missing from the lists.**

- None of these forms carries a §4.6 or A17 token.
- The JS closure has no literal-path edge.
- The pytest literal edge resolves only a whole literal, against the repo root or the module's directory. A path split
  into segments (`"fixtures", "a.xml"`) never resolves.
- **Asymmetry.** The Python list has `dotenv`; the Node list does not.
- **Pilot use.** The jest pilot has 1 spec with `.attach(`. 18 specs mention `dotenv`, but that is a token count: the
  pilot's `.env` is git-ignored, so R2-C's impact on the pilots was not measured.

## 4. Forms tried that held

**End to end through `gate run`.** Each ran now and FAILed in run 2:

- **jest:**
  - `b['req'+'uire']` after `a = module; b = a` (alias of an alias);
  - `Reflect.apply(require, …)`;
  - `require('node:module').createRequire(…)`;
  - `new Function('return pro'+'cess')()` chain.
- **pytest:**
  - `getattr(importlib, "import_" + "module")(…)`;
  - `__builtins__["__imp" + "ort__"](…)`;
  - `open(os.path.join(HERE, sub, "q" + "3.txt"))`;
  - `(Path(__file__).parent / sub / name).read_text()`;
  - `np.fromfile(os.path.join(…))`;
  - `pd.read_csv(os.path.join(…))`.
- **vitest:**
  - top-level ``await import(`../src/${name}.ts`)``;
  - `import * as fsp from 'node:fs/promises'` with ``fsp['read'+'File']``;
  - `new Worker(new URL('../fx/k3.mjs', import.meta.url))`;
  - a `?raw` import.

**Static only.** I checked these with `dynamicLoads`, `dynamicHit`, `dynamic_wide` and the §4.6 regexes, and did not run
them through the gate. Each is WIDE:

- `import.meta.resolve(name)` + `import(u)`;
- `delete require.cache[k]`;
- `import * as M from 'module'` plus `M.createRequire` or ``M['create'+'Require']``;
- `process.binding('fs')`;
- `process.getBuiltinModule('fs')` plus a listed read;
- `import.meta.glob(...)`;
- `pd.read_parquet`, `pq.read_table`, `pl.read_csv`;
- `importlib.resources`, `runpy`, `exec(compile(...))`.

`import data from './data.json' with/assert { type: 'json' }` is static and NARROW. That is correct: the literal is a
closure edge, and vite's graph records it.

`const { [k]: mm } = process` is not flagged itself. A later `mm.require(` is WIDE only through its own `require` token,
and h1 hid the same way as L4.

**Static NARROW, adversarial, not run** (named so that A29 can list them):

- `process.binding(name)` with a variable name;
- ``import.meta['gl'+'ob'](…)``;
- `getattr(sys, 'mod' + 'ules')[name]`.

**Precision tokens (`glob(?!al)`, `\bgit `): they hold (static only).**

- Still WIDE: `globby`, `globSync`, `tinyglobby`, `fast-glob`, `import.meta.glob`, `git` inside a string, `/usr/bin/git `,
  ``$`git …` ``, and `execFileSync('git', …)`.
- What the exclusions leave NARROW: only `globalThis` / `globals()` / the `global` keyword, and `digit `-style words.
  None of these reads the tree.
- **Separate gap: spawn wrappers missing from the lists.**
  - `import * as ex from '@actions/exec'; ex.exec('cat', [...])` and `child-process-promise` are NARROW in Node.
  - In Python, `import git` (GitPython), `sh.git(...)` and `plumbum` are NARROW. The Python list has no git or
    spawn-wrapper token besides `subprocess`, `os.system` and `os.popen`.

## 5. What A29 should add (if the lead keeps the enumerated approach)

**Not listed today, adversarial:**

- a function's `.constructor` used as `Function`;
- indirect or aliased `eval` (`(0, eval)`, `const e = eval`);
- `process.getBuiltinModule(<non-literal>)`;
- `globals()[…]` / `vars(…)` reaching `__builtins__`;
- `getattr(sys, <built>)`;
- `process.binding(<non-literal>)`.

**Idiomatic, needing a ruling rather than a list entry:**

- reads inside CORE files (R2-A);
- vitest `.snap` and `toMatchFileSnapshot` targets (R2-B);
- `node:sqlite`, `dotenv` (Node), supertest `.attach`, `xml.etree` / `lxml` / `minidom`, `sqlalchemy` / `duckdb`,
  `torch.load` / `joblib.load`, `pkg_resources`, `doctest.testfile`, `tomli`, and Python spawn wrappers
  (`git`, `sh`, `plumbum`) (R2-C).

## 6. Suggested fixes (for the fixer; not applied)

1. **R2-A.**
   - Fold the CORE members' wide bits into `wideAll`: any CORE file with a §4.6 hit makes every file WIDE.
   - Alternatively, scan CORE modules with the adapter's own dynamic scan.
   - Cost on the pilots: about 0. Pytest is 957/960 WIDE already, and the jest and vitest setup files carry no token.
   - For R2-A4, also take each `conftest.py`'s import closure into CORE. The pytest adapter's `Closure` can walk it.
   - **Workaround available today.** `gates.reuse.core` and `never_reuse` globs exist as an opt-in, but are empty by
     default. A user who knows about such a file can add it; nobody else is protected.
2. **R2-B.**
   - Add vitest's resolved snapshot path (`__snapshots__/<file>.snap`, or `resolveSnapshotPath`) as a member, as jest does.
   - Treat `toMatchFileSnapshot(` as a literal edge, or as WIDE.
3. **R2-C.**
   - A structural catch closes all six repros: a string literal, next to the module, that names a tracked **directory**
     (`'fixtures'`, `'data'`) makes the file WIDE, or adds that directory's tracked files as members.
   - Every R2-C repro builds its path from such a segment. Extending the lists alone repeats round 1's lesson: an
     enumeration is never complete.

## 7. Hygiene

- **My triage wrote `core/gates/adapters/pytest/__pycache__/` into the tree.** That happened at 13:34 local, when I
  imported `do_it_gate` without `-B`. I deleted it at 13:47 and used `-B` afterwards. The tree's `git status` now shows only
  this file.
- **Temp repos.** One crashed vitest attack left four `a3-*` temp dirs (born 13:41:18), now deleted. No
  `do-it-gate-g-20261218T16*` run dirs remain in `$TMPDIR`. The scratch dir is deleted.
- **Pilot repos.** I ran only read-only greps and the in-process `Closure` measurement on them. I took no `git status`
  snapshot before starting.
  - Their untracked `.do-it/` dirs predate this review.
  - `find -newer` against my first log finds 0 files in their `node_modules`, `.venv` and `.do-it/`.
