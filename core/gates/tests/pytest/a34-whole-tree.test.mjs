// CONTRACT §11 A34 on the real pytest through the real `gate run` and `gate decide`: one whole-tree digest on every key.
// T-A34-C: the reuse contract on the fixture plus a WIDE file (reads a data file) and an always-failing file, with
// `.do-it/` not ignored: the same tree reuses every passed file, a `.do-it/` write and an inert edit keep full reuse
// (WIDE too), a normal edit reruns every file, a FAILed file always reruns.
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
  assert.ok(out, 'gate run printed its JSON line: ' + (r.stdout || '').slice(-600) + (r.stderr || '').slice(-1200));
  const f = path.join(repo.dir, '.git', 'do-it', 'gate-results', 'results.jsonl');
  const finishes = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((x) => x.type === 'finish' && x.run_id === out.run_id);
  return { code: r.status, out, finishes, ran: new Set(finishes.map((x) => x.file)), stdout: r.stdout || '', stderr: r.stderr || '' };
}

const resultOf = (run, f) => (run.finishes.find((x) => x.file === f) || {}).result;

test('T-A34-C [REAL] pytest: NARROW and WIDE: same tree reuses every passed file, an un-ignored .do-it/ write and an inert edit keep it, a normal edit reruns all, a FAILed file always reruns', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  write(repo, 'tests/data/w.txt', 'w\n');
  write(repo, 'tests/test_wide.py', "import os\n\n\ndef test_wide():\n    with open(os.path.join(os.path.dirname(__file__), 'data', 'w.txt')) as f:\n        assert f.read() == 'w\\n'\n");
  write(repo, 'tests/test_fails.py', 'def test_fails():\n    assert 1 == 2\n');
  write(repo, 'README.md', 'one\n');
  write(repo, 'docs/notes.md', 'one\n');
  write(repo, '.do-it/settings.json', JSON.stringify({ version: 1, gates: { inert: ['docs/**'] } }) + '\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'case');
  const r1 = gateRun(repo, real);
  const passed = r1.finishes.filter((x) => x.result === 'PASS').map((x) => x.file).sort();
  const classes = new Set(r1.finishes.filter((x) => x.result === 'PASS').map((x) => x.components && x.components.class));
  t.diagnostic('run 1: ' + r1.out.line + ' classes ' + [...classes].join(','));
  assert.equal(resultOf(r1, 'tests/test_wide.py'), 'PASS', r1.out.line + r1.stderr.slice(-1500));
  assert.equal(r1.finishes.find((x) => x.file === 'tests/test_wide.py').components.class, 'WIDE', 'the data reader is WIDE');
  assert.ok(classes.has('NARROW'), 'the fixture has NARROW files');
  assert.equal(resultOf(r1, 'tests/test_fails.py'), 'FAIL');
  const notPassed = r1.finishes.filter((x) => x.result !== 'PASS').map((x) => x.file).sort();
  const fullReuse = (id, run) => {
    t.diagnostic(id + ': ' + run.out.line);
    assert.deepEqual([...run.ran].sort(), notPassed, id + ': only the files that did not pass run: ' + run.out.line);
    assert.equal(resultOf(run, 'tests/test_fails.py'), 'FAIL');
    assert.equal(run.out.reused, passed.length, run.out.line);
  };
  fullReuse('same tree', gateRun(repo, real));
  write(repo, '.do-it/state/counter.json', '{"n":1}\n');
  write(repo, 'src/.do-it/x.json', '{}\n');
  assert.match(repo.git('status', '--porcelain', '--untracked-files=all'), /\.do-it\/state\/counter\.json/, '.do-it/ is not ignored here');
  fullReuse('.do-it write', gateRun(repo, real));
  write(repo, 'docs/notes.md', 'two\n');
  repo.git('commit', '-q', '-am', 'inert');
  fullReuse('inert edit', gateRun(repo, real));
  write(repo, 'README.md', 'two\n');
  repo.git('commit', '-q', '-am', 'readme');
  const edit = gateRun(repo, real);
  t.diagnostic('normal edit: ' + edit.out.line);
  assert.equal(edit.out.reused, 0, 'a normal edit reruns every file: ' + edit.out.line);
  for (const f of [...passed, 'tests/test_fails.py']) assert.ok(edit.ran.has(f), f + ' reran');
});
