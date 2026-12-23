// CONTRACT §11 A33 on the real pytest through the real `gate run` and `gate decide`: the unclaimed-files digest.
// Round 3 (CP-04 r3) found reads of files that no key named. Each repro here: run 1 PASS; a no-edit run reuses every
// file; the hidden file is edited to fail and committed; run 2 must run the spec and report FAIL, never compose the old
// PASS.
// - X1 (R3-A): `dbm.open('tests/data/cache')` on a dbm.dumb fixture. The tracked files carry suffixes (`.dat`, `.dir`).
// - X2 (R3-A): sqlite `ATTACH DATABASE 'tests/data/ref.db'` from an in-memory connection.
// - R3-C: a local plugin loaded by `addopts = -p plug_r3`.
// Then the precision pair (A34: no claim set): (a) a helper's edit reruns the leg, (b) a README edit reruns the leg.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { gitEnv, REPO_ROOT } from '../helpers.mjs';
import { cleanup, mkPyRepo, needReal, write } from './helpers.mjs';

after(cleanup);
const BIN = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');

function gateRun(repo, real) {
  const r = cp.spawnSync(process.execPath, [BIN, 'gate', 'run', '--scope', 'push', '--runner', 'pytest', '--json', '--', real.python, '-m', 'pytest', '-q', '-n', '2'], {
    cwd: repo.dir, env: { ...gitEnv(repo.home), PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8', timeout: 300000,
  });
  const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
  let out = null;
  try { out = JSON.parse(lines[lines.length - 1]); } catch { out = null; }
  return { code: r.status, out, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function finishesOf(repo, runId) {
  const f = path.join(repo.dir, '.git', 'do-it', 'gate-results', 'results.jsonl');
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === runId);
}

const py = (real, repo, code) => cp.execFileSync(real.python, ['-c', code], { cwd: repo.dir, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });

// files, then `prepare(repo)` (generated fixtures), commit; run 1; a no-edit run; edits + `edit(repo)`, commit; run 2.
function scenario(real, files, edits, o) {
  const repo = mkPyRepo();
  for (const [rel, text] of Object.entries(files)) write(repo, rel, text);
  if (o && o.prepare) o.prepare(repo);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'case');
  const r1 = gateRun(repo, real);
  const between = gateRun(repo, real);
  for (const [rel, text] of Object.entries(edits)) write(repo, rel, text);
  if (o && o.edit) o.edit(repo);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'edit the hidden file');
  const r2 = gateRun(repo, real);
  return { repo, r1, between, r2, f1: r1.out ? finishesOf(repo, r1.out.run_id) : [], f2: r2.out ? finishesOf(repo, r2.out.run_id) : [] };
}

function check(t, id, s, spec) {
  assert.equal(s.r1.code, 0, s.r1.stdout.slice(-800) + s.r1.stderr.slice(-800));
  assert.equal((s.f1.find((r) => r.file === spec) || {}).result, 'PASS', id + ': run 1 passed');
  t.diagnostic(id + ' no-edit run: ' + (s.between.out && s.between.out.line));
  assert.equal(s.between.code, 0);
  assert.equal(s.between.out.outcome, 'GATE_PASS_COMPOSED', 'a no-edit run reuses: ' + s.between.out.line);
  assert.match(s.between.out.line, / 0 ran now/);
  t.diagnostic(id + ' run 2: ' + (s.r2.out && s.r2.out.line));
  const row = s.f2.find((r) => r.file === spec);
  assert.ok(row, id + ': ' + spec + ' was not run in run 2 (a stale PASS was reused): ' + (s.r2.out && s.r2.out.line));
  assert.equal(row.result, 'FAIL');
  assert.notEqual(s.r2.code, 0);
  assert.notEqual(s.r2.out.outcome, 'GATE_PASS_COMPOSED');
}

test('T-A33-X1 [REAL] pytest (R3-A): a conftest opens a dbm.dumb fixture by its suffix-less name; the regenerated fixture reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const mk = (v) => (repo) => py(real, repo, `import dbm.dumb, os\nos.makedirs('tests/data', exist_ok=True)\ndb = dbm.dumb.open('tests/data/cache', 'n')\ndb[b'k'] = b'${v}'\ndb.close()\n`);
  const s = scenario(real, {
    'tests/conftest.py': 'import dbm\n\nimport pytest\n\n\n@pytest.fixture\ndef cached():\n'
      + "    with dbm.open('tests/data/cache', 'r') as db:\n        return db[b'k']\n",
    'tests/test_dbm.py': "def test_dbm(cached):\n    assert cached == b'1'\n",
  }, {}, { prepare: mk(1), edit: mk(2) });
  const tracked = s.repo.git('ls-files', 'tests/data').trim().split('\n');
  assert.ok(tracked.includes('tests/data/cache.dat') && !tracked.includes('tests/data/cache'), 'the fixture is tracked under suffixed names: ' + tracked);
  check(t, 'T-A33-X1', s, 'tests/test_dbm.py');
});

test('T-A33-X2 [REAL] pytest (R3-A): an in-memory connection ATTACHes a tracked database named in SQL text; the edited database reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const mk = (v) => (repo) => py(real, repo, `import os, sqlite3\nos.makedirs('tests/data', exist_ok=True)\nif os.path.exists('tests/data/ref.db'): os.remove('tests/data/ref.db')\nc = sqlite3.connect('tests/data/ref.db')\nc.execute('create table t (v integer)')\nc.execute('insert into t values (${v})')\nc.commit()\nc.close()\n`);
  const s = scenario(real, {
    'tests/conftest.py': 'import sqlite3\n\nimport pytest\n\n\n@pytest.fixture\ndef ref():\n'
      + "    conn = sqlite3.connect(':memory:')\n    conn.execute(\"ATTACH DATABASE 'tests/data/ref.db' AS ref\")\n"
      + "    return conn.execute('select v from ref.t').fetchone()[0]\n",
    'tests/test_attach.py': 'def test_attach(ref):\n    assert ref == 1\n',
  }, {}, { prepare: mk(1), edit: mk(2) });
  check(t, 'T-A33-X2', s, 'tests/test_attach.py');
});

test('T-A33-R3C [REAL] pytest (R3-C): a root plugin loaded by `addopts = -p plug_r3` defines a fixture; the edited plugin reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = scenario(real, {
    'pytest.ini': '[pytest]\ntestpaths = tests\npythonpath = src\naddopts = -m "not integration" -p plug_r3\nmarkers =\n    integration: needs a live service; deselected by addopts\n',
    'plug_r3.py': 'import pytest\n\n\n@pytest.fixture\ndef answer():\n    return 42\n',
    'tests/test_plug.py': 'def test_plug(answer):\n    assert answer == 42\n',
  }, { 'plug_r3.py': 'import pytest\n\n\n@pytest.fixture\ndef answer():\n    return 43\n' });
  check(t, 'T-A33-R3C', s, 'tests/test_plug.py');
});

test('T-A33-a/b [REAL] pytest: A34: a helper edit reruns every file; a README edit reruns every file', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  write(repo, 'README.md', 'one\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'readme');
  const r1 = gateRun(repo, real);
  assert.equal(r1.code, 0, r1.stdout.slice(-800) + r1.stderr.slice(-800));
  const all = finishesOf(repo, r1.out.run_id).map((r) => r.file).sort();
  // (a) src/pkg/b.py is a member of tests/test_t03.py only
  write(repo, 'src/pkg/b.py', fs.readFileSync(path.join(repo.dir, 'src/pkg/b.py'), 'utf8') + '\n# touched\n');
  repo.git('commit', '-q', '-am', 'helper');
  const r2 = gateRun(repo, real);
  t.diagnostic('T-A33-a helper edit: ' + r2.out.line);
  assert.equal(r2.code, 0);
  const ran2 = finishesOf(repo, r2.out.run_id).map((r) => r.file);
  // A34 (was: t03 reran, t01/t02/t05/t09 stayed reused, reused >= 8): the edit moves the digest on every key
  assert.deepEqual(ran2.slice().sort(), all, 'every file reran');
  assert.equal(r2.out.reused, 0, r2.out.line);
  // (b) README.md is in no closure and no CORE module: every NARROW file reruns
  write(repo, 'README.md', 'two\n');
  repo.git('commit', '-q', '-am', 'readme');
  const r3 = gateRun(repo, real);
  t.diagnostic('T-A33-b README edit: ' + r3.out.line);
  assert.equal(r3.code, 0);
  assert.equal(r3.out.reused, 0, 'a README edit reruns every file: ' + r3.out.line);
  assert.deepEqual(finishesOf(repo, r3.out.run_id).map((r) => r.file).sort(), all);
});
