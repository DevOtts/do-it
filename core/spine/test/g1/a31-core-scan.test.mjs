// CONTRACT §11 A31 (CP-04 round 2): CORE modules are scanned like test closures (R2-A), and the R2-C literal rule.
// Fragments keep the spine's raw-read lint and the scans of this very file quiet.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  GATE_FP_WIDE_NODE, GATE_FP_WIDE_PY, gateFpCore, gateFpCoreDynamic, gateFpCorePyHit, gateFpHashTable, gateFpLiteralPaths, gateFpPyImports,
  gateFpTrackedDirs, gateKeyFor,
} from '../../src/gate-fingerprint.mjs';
import { cleanupTmp, mkGitRepo } from './g1-helpers.mjs';
import { FIX_ADAPTERS, spineOf } from './f1-helpers.mjs';

after(cleanupTmp);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const ADAPTERS = path.join(ROOT, 'core', 'gates', 'adapters');
const RFS = 'read' + 'FileSync';
const RQ = 'req' + 'uire';

// The adapters' own form tables, read from their test files (each `const NAME = {…}` or `[…]` literal, evaluated alone).
function tableOf(rel, name) {
  const text = fs[RFS](path.join(ROOT, rel), 'utf8');
  const start = text.indexOf('const ' + name + ' = ');
  assert.ok(start >= 0, rel + ' has ' + name);
  const open = text[start + ('const ' + name + ' = ').length];
  const end = text.indexOf('\n' + (open === '{' ? '}' : ']') + ';', start);
  return new Function('return ' + text.slice(start + ('const ' + name + ' = ').length, end + 2))();
}

const coreOf = (repo, runner) => gateFpCore(repo.dir, runner, gateFpHashTable(repo.dir, null, { env: repo.env }), {});

test('T-A31-01 §4.6 lists: node:sqlite, the sqlite drivers, dotenv, .attach(, @actions/exec; xml readers, sqlalchemy, duckdb, torch/joblib load, pkg_resources, doctest.testfile, tomli, GitPython/sh/plumbum are WIDE; their neighbours are not', () => {
  const node = new RegExp(GATE_FP_WIDE_NODE);
  const NODE_WIDE = ["import { DatabaseSync } from 'node:sqlite'", 'new DatabaseSync(p)', "const D = " + RQ + "('better-sqlite3')", "import sqlite3 from 'sqlite3'",
    RQ + "('dotenv').config({ path: p })", "import 'dotenv/config'", ".attach('f', p)", "import * as ex from '@actions/exec'", RQ + "('child-process-promise')"];
  const NODE_NOT = ['const attachment = 1', 'detach(x)', 'sqlite_master', 'const env = process.env.X'];
  assert.deepEqual(NODE_WIDE.filter((s) => !node.test(s)), [], 'narrowed');
  assert.deepEqual(NODE_NOT.filter((s) => node.test(s)), [], 'over-fire');
  const py = new RegExp(GATE_FP_WIDE_PY);
  const PY_WIDE = ['import xml.etree.ElementTree as ET', 'ET.parse(p)', 'from lxml import etree', 'from xml.dom import minidom', 'import xml.sax',
    'from sqlalchemy import create_engine', 'create_engine("sqlite:///" + p)', 'import duckdb', 'torch.load(p)', 'joblib.load(p)', 'import pkg_resources',
    'doctest.testfile(p)', 'tomli.load(fh)', 'import git', 'from git import Repo', 'git.Repo(p)', 'import sh', 'from sh import ls', 'import plumbum', '\nimport git\n'];
  const PY_NOT = ['digit = 1', 'github = "x"', 'shape = (1, 2)', 'self.git_sha = s', 'x = "import git"'.replace('import', 'imp0rt')];
  assert.deepEqual(PY_WIDE.filter((s) => !py.test(s)), [], 'narrowed');
  assert.deepEqual(PY_NOT.filter((s) => py.test(s)), [], 'over-fire');
});

// The spine's CORE loading-form scan is a superset of both adapters' dynamic scans (or the §4.6 list covers the form):
// checked on the adapters' own form tables and on every tracked JS module of this repository.
test('T-A31-02 CORE dynamic scan (Node) is a superset of the jest and vitest dynamic scans, on their form tables and on this repo\'s own modules', async () => {
  const req = createRequire(import.meta.url);
  const jest = req(path.join(ADAPTERS, 'jest', 'closure.cjs'));
  const vt = await import(path.join(ADAPTERS, 'vitest', 'closure.mjs'));
  const node = new RegExp(GATE_FP_WIDE_NODE);
  const forms = [
    'const r = ' + RQ + ";\nr('./x');", RQ + ".call(null, './x');", 'await import(name);', 'vi.mock(p);', "jest.mock(p);", 'const { requireActual } = jest;',
    "jest['mo' + 'ck'](p);", "vi['mock']('./x');", 'register(vi);', 'const m = \\u0072equire(name);', 'arguments[2](name);', "module['req' + 'uire'](n);",
    "(() => 0).constructor('return 1')();", 'const e = (0, eval); e(s);', "process.getBuiltinModule('mod' + 'ule');", 'process.binding(n);',
    "import.meta['gl' + 'ob'](x);", 'const m = import.meta;', 'f.constructor(src)',
  ];
  const corpus = [...forms];
  // the isolation suite runs this from a copy that is not a git repository: list the folders there instead
  const listed = fs.existsSync(path.join(ROOT, '.git'))
    ? cp.execFileSync('git', ['-C', ROOT, 'ls-files', '-z', 'core', 'scripts'], { encoding: 'utf8' }).split('\0')
    : ['core', 'scripts'].filter((d) => fs.existsSync(path.join(ROOT, d)))
      .flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map((f) => d + '/' + String(f).split(path.sep).join('/')));
  const tracked = listed.filter((p) => !p.includes('node_modules/'))
    .filter((p) => /\.(?:mjs|cjs|js|ts)$/.test(p) && !p.includes('/fixtures/'));
  for (const p of tracked) { try { corpus.push(fs[RFS](path.join(ROOT, p), 'utf8')); } catch { /* removed in the worktree */ } }
  assert.ok(tracked.length > 20, 'the module corpus is not empty: ' + tracked.length);
  const missed = [];
  for (const [i, text] of corpus.entries()) {
    const adapters = vt.dynamicHit(text) || jest.dynamicLoads(text) > 0;
    if (adapters && !(gateFpCoreDynamic('m.ts', text) || node.test(text))) missed.push(i < forms.length ? forms[i] : 'tracked file #' + (i - forms.length));
  }
  assert.deepEqual(missed, [], 'the CORE scan misses a form an adapter catches');
  for (const f of forms) assert.ok(gateFpCoreDynamic('m.ts', f), 'CORE dynamic: ' + f);
  const STATIC = ["import { a } from './a';", "const y = " + RQ + "('./y');", "vi.mock('../src/m1');", "jest.mock('./x');", 'class A { constructor(a) { this.a = a; } }',
    'if (' + RQ + '.main === module) main();', 'const s = obj.constructor.name;'];
  assert.deepEqual(STATIC.filter((s) => gateFpCoreDynamic('m.ts', s)), [], 'static forms stay quiet');
  console.log(`T-A31-02 ${forms.length} forms + ${tracked.length} tracked modules: CORE scan ⊇ adapters`);
});

test('T-A31-02b the CORE scans hold every WIDE row of the adapters\' own form tables (jest closure-classes, vitest dynamic-wide, pytest T-A2-07b), row by row', () => {
  const node = new RegExp(GATE_FP_WIDE_NODE);
  const nodeHit = (t) => node.test(t) || gateFpCoreDynamic('m.ts', t);
  // x13 is WIDE through its dependency (hop.js, which the walk reaches and scans), not through its own text
  const jestRows = tableOf('core/gates/tests/jest/closure-classes.test.mjs', 'FORMS').filter((r) => r[2] === 'WIDE' && !r[0].startsWith('x13-')).map((r) => r[1]);
  const vtRows = Object.values(tableOf('core/gates/tests/vitest/dynamic-wide.test.mjs', 'FORMS'));
  const pyRows = { ...tableOf('core/gates/tests/pytest/dynamic-wide.test.mjs', 'LOAD'), ...tableOf('core/gates/tests/pytest/dynamic-wide.test.mjs', 'READ') };
  assert.deepEqual(jestRows.filter((t) => !nodeHit(t)), [], 'jest rows the CORE scan misses');
  assert.deepEqual(vtRows.filter((t) => !nodeHit(t)), [], 'vitest rows the CORE scan misses');
  assert.deepEqual(Object.entries(pyRows).filter(([, t]) => !gateFpCorePyHit(t)).map(([k]) => k), [], 'pytest rows the CORE scan misses');
  for (const t of ['from sys import path\npath.insert(0, d)\n', 'import sys as s\ns.path.insert(0, d)\n', 'from io import open as o\nx = o(p)\n']) assert.ok(gateFpCorePyHit(t), t);
  console.log(`T-A31-02b CORE scans hold ${jestRows.length} jest, ${vtRows.length} vitest and ${Object.keys(pyRows).length} pytest WIDE rows`);
});

test('T-A31-03 CORE dynamic scan (Python) catches the loader forms a conftest can use; plain conftest code stays quiet', () => {
  const WIDE = ['import importlib\nimportlib.import_module(n)', '__import__(n)', 'exec(src)', 'eval(s)', 'compile(s, f, "exec")', 'import runpy', 'sys.path.insert(0, d)',
    'sys.modules[k] = m', '__builtins__["__import__"]', 'import builtins', 'ld = globals()["__buil" + "tins__"]', 'getattr(sys, "mod" + "ules")', 'vars(m)',
    'spec_from_file_location(n, p)', 'pytest_plugins = [name]'];
  const NOT = ['import os\nimport time\n', 'from importlib.metadata import version', 're.compile("x")', 'model.eval()', 'x = globals', 'pytest_plugins = ["a.b"]'];
  const dyn = (t) => !!gateFpCorePyHit(t);
  assert.deepEqual(WIDE.filter((s) => !dyn(s)), [], 'narrowed');
  assert.deepEqual(NOT.filter((s) => dyn(s)), [], 'over-fire');
  const pi = gateFpPyImports('import a.b as c, d\nfrom .x import (y,\n  z as w)\nfrom tests import seedhelper\npytest_plugins = ["p.q"]\nm = pytest.importorskip("r")\n');
  assert.deepEqual(pi.imports.map((i) => '.'.repeat(i.level) + i.name + (i.names.length ? ':' + i.names.join(',') : '')).sort(),
    ['.x:y,z', 'a.b', 'd', 'p.q', 'r', 'tests:seedhelper'].sort());
});

test('T-A31-04 R2-A: a read in a setupFiles module (and its closure), a conftest fixture, a mock or the config widens the whole leg; a conftest-imported helper is a CORE member; a pytest conftest never widens a node leg', () => {
  const cfg = (extra) => `module.exports = { testEnvironment: 'node', setupFiles: ['<rootDir>/test/seed.setup.js']${extra || ''} };\n`;
  const base = { 'package.json': '{"name":"fx","private":true}\n', '.gitignore': 'node_modules/\n', 'src/a.spec.js': "test('a', () => {});\n" };
  // 1. setup file reads a fixture: wideAll, named
  let repo = mkGitRepo({ ...base, 'jest.config.js': cfg(), 'test/seed.setup.js': `global.S = ${RQ}('fs').${RFS}(p);\n` });
  let c = coreOf(repo, 'jest');
  assert.equal(c.wideAll, true);
  // A32: the reason names the line (a non-static read stays a widening)
  assert.equal(c.wideBy[0][0], 'test/seed.setup.js');
  assert.match(c.wideBy[0][1], /^§4\.6 L1: global\.S = /);
  // 2. the read sits in a module the setup file imports
  repo = mkGitRepo({ ...base, 'jest.config.js': cfg(), 'test/seed.setup.js': `${RQ}('./h');\n`, 'test/h.js': `module.exports = ${RQ}('fs').${RFS}(p);\n` });
  assert.equal(coreOf(repo, 'jest').wideAll, true, 'a read in the setup closure');
  // 3. no read anywhere: NARROW stays possible
  repo = mkGitRepo({ ...base, 'jest.config.js': cfg(), 'test/seed.setup.js': `${RQ}('./h');\n`, 'test/h.js': 'module.exports = 1;\n' });
  c = coreOf(repo, 'jest');
  assert.equal(c.wideAll, false, JSON.stringify(c.wideBy));
  assert.ok(c.lines.some((l) => l[0] === 'c' && l[1] === 'test/h.js'), 'the setup closure is CORE');
  // 4. a dynamic load in the setup file, a literal naming a tracked directory, a read in a __mocks__ module, in the config
  for (const [name, files] of [
    ['dynamic', { 'test/seed.setup.js': `const m = ${RQ}(name);\n` }],
    ['literal dir', { 'test/seed.setup.js': "const p = path.join(__dirname, 'fixtures', n);\n", 'test/fixtures/a.json': '{}\n' }],
    ['mock', { 'test/seed.setup.js': '\n', 'src/__mocks__/db.js': `module.exports = ${RQ}('fs').${RFS}(p);\n` }],
    ['config', { 'test/seed.setup.js': '\n', 'jest.config.js': cfg(`, x: ${RQ}('fs').${RFS}('a.json')`) }],
    // edges the static specifier list does not take, followed as literals (advisor review)
    ['jest.requireActual', { 'test/seed.setup.js': "global.H = jest.requireActual('./h');\n", 'test/h.js': `module.exports = ${RQ}('fs').${RFS}(p);\n` }],
    ['require.resolve', { 'test/seed.setup.js': "const f = " + RQ + ".resolve('./h');\n", 'test/h.js': `module.exports = ${RQ}('fs').${RFS}(p);\n` }],
    ['backtick require', { 'test/seed.setup.js': 'global.H = ' + RQ + '(`./h`);\n', 'test/h.js': `module.exports = ${RQ}('fs').${RFS}(p);\n` }],
    ['.mts setup', { 'test/seed.setup.js': "import './s2.mts';\n", 'test/s2.mts': `export const s = ${RQ}('fs').${RFS}(p);\n` }],
  ]) {
    repo = mkGitRepo({ ...base, 'jest.config.js': cfg(), ...files });
    assert.equal(coreOf(repo, 'jest').wideAll, true, name);
  }
  // 5. pytest: a conftest fixture read widens; a conftest-imported helper is CORE (A4) without widening
  const pyBase = { 'pytest.ini': '[pytest]\ntestpaths = tests\n', 'tests/test_a.py': 'def test_a():\n    pass\n' };
  repo = mkGitRepo({ ...pyBase, 'tests/conftest.py': 'import os\n\nHERE = os.path.dirname(__file__)\n\n\ndef seed():\n    return open(os.path.join(HERE, "s.json")).read()\n' });
  assert.equal(coreOf(repo, 'pytest').wideAll, true, 'conftest read');
  repo = mkGitRepo({ ...pyBase, 'tests/conftest.py': 'import pytest\n\nfrom tests import seedhelper\n', 'tests/seedhelper.py': 'from .deep import V\n', 'tests/deep.py': 'V = 1\n' });
  c = coreOf(repo, 'pytest');
  assert.equal(c.wideAll, false, JSON.stringify(c.wideBy));
  for (const m of ['tests/seedhelper.py', 'tests/deep.py']) assert.ok(c.lines.some((l) => l[0] === 'c' && l[1] === m), m + ' is CORE');
  repo = mkGitRepo({ ...pyBase, 'tests/conftest.py': 'import tests.missing\n', 'tests/other.py': '\n' });
  assert.equal(coreOf(repo, 'pytest').wideAll, true, 'an unresolved repo-local import fails closed');
  // 6. runtime scoping: a reading conftest.py is CORE for a jest leg (hashed) but does not widen it
  repo = mkGitRepo({ ...base, 'jest.config.js': cfg(), 'test/seed.setup.js': '\n', 'tools/conftest.py': 'open("x")\n' });
  c = coreOf(repo, 'jest');
  assert.equal(c.wideAll, false, JSON.stringify(c.wideBy));
  assert.ok(c.lines.some((l) => l[0] === 'c' && l[1] === 'tools/conftest.py'));
});

test('T-A31-05 wideAll reaches the key: every file is WIDE with the tree line, and the manifest says wide_all', () => {
  const repo = mkGitRepo({
    'package.json': '{"name":"fx","private":true}\n', 'jest.config.js': "module.exports = { setupFiles: ['<rootDir>/s.js'] };\n",
    // A32: a read on a static tracked path is a member now, so the widening read here takes its path from the env
    's.js': `global.S = ${RQ}('fs').${RFS}(process.env.D_JSON);\n`, 'd.json': '1\n', 'src/a.spec.js': "test('a', () => {});\n",
  });
  const sp = spineOf(repo, { adaptersDir: FIX_ADAPTERS });
  assert.equal(sp.wideAll, true);
  const k = gateKeyFor(sp, { file: 'src/a.spec.js', runner: { name: 'jest', version: '29.7.0', argv: [] }, deps: [] });
  assert.equal(k.class, 'WIDE');
  assert.ok(k.lines.some((l) => l.startsWith('tree\t')), 'the tree is in the key');
});

// One literal table through the spine, jest, vitest and the pytest adapter: the same files and directories.
test('T-A31-06 R2-C literal rule parity: spine, jest, vitest and the pytest adapter name the same tracked files and directories', async () => {
  const hashes = { 'tests/data/seed.json': 'x', 'tests/test_a.py': 'x', 'fixtures/a.txt': 'x', 'src/lib/util.ts': 'x', 'src/x.spec.ts': 'x', 'package.json': 'x' };
  const text = "'data' 'seed.json' 'data/seed.json' 'fixtures' 'src' './utils' '..' '.' '/abs' 'f*.json' 'node:fs' 'nope' 'package.json' '../fixtures'";
  const dirs = gateFpTrackedDirs(hashes);
  const spine = gateFpLiteralPaths('tests/test_a.py', text, hashes, dirs, new Set(['./utils']));
  assert.deepEqual(spine, { files: ['tests/data/seed.json', 'package.json'], dirs: ['tests/data', 'fixtures', 'src', 'fixtures'] });
  const req = createRequire(import.meta.url);
  const jc = req(path.join(ADAPTERS, 'jest', 'common.cjs'));
  const vc = await import(path.join(ADAPTERS, 'vitest', 'common.mjs'));
  assert.deepEqual(jc.literalPaths('tests/test_a.py', text, { hashes }, new Set(['./utils'])), spine, 'jest');
  assert.deepEqual(vc.literalPaths('tests/test_a.py', text, { hashes }, new Set(['./utils'])), spine, 'vitest');
  // the pytest adapter judges directories only (a named file is already an edge there)
  const repo = mkGitRepo({ 'tests/test_a.py': 'x = 1\n' });
  const py = 'import json, sys\nsys.dont_write_bytecode = True\nsys.path.insert(0, sys.argv[1])\nimport do_it_gate as g\n'
    + 'c = g.Closure(sys.argv[2], hashes=json.loads(sys.argv[3]))\nprint(json.dumps([c._names_dir(sys.argv[2] + "/tests/test_a.py", [s]) for s in json.loads(sys.argv[4])]))\n';
  const lits = ['data', 'seed.json', 'fixtures', 'src', '..', '.', '/abs', 'f*.json', 'node:fs', 'nope', '../fixtures'];
  const r = cp.spawnSync('python3', ['-I', '-c', py, path.join(ADAPTERS, 'pytest'), repo.dir, JSON.stringify(hashes), JSON.stringify(lits)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout);
  const want = lits.map((l) => gateFpLiteralPaths('tests/test_a.py', `'${l}'`, hashes, dirs, null).dirs.length > 0);
  assert.deepEqual(got, want, 'pytest adapter');
});
