import assert from 'node:assert/strict';
import cp from 'node:child_process';
import path from 'node:path';
import { after, test } from 'node:test';
import { gitEnv, REPO_ROOT } from '../helpers.mjs';
import { cleanup, mkPyRepo, needReal, write } from './helpers.mjs';

after(cleanup);

// A17-py (G-7 stale reuse): a test that loads its dependency through an aliased import_module cannot be followed by the
// static closure, so it must be WIDE (the tree digest is in its key). Before the fix it was NARROW with a closure of one
// file, so editing the dependency to fail left the key unchanged and the next gated run reused a stale PASS.
test('T-A2-13 [REAL] (A17-py) a dependency loaded through an aliased import_module and edited to fail: the next `gate run --runner pytest` runs the file and reports FAIL, never a reused PASS', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  write(repo, 'src/pkg/dyn.py', 'def ok():\n    return True\n');
  write(repo, 'tests/test_t13.py', 'from importlib import import_module as imp\n\n\ndef test_loads_through_an_alias():\n    assert imp("src.pkg.dyn").ok()\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 't13');
  const env = { ...gitEnv(repo.home), PYTHONDONTWRITEBYTECODE: '1' };
  const run = () => cp.spawnSync(process.execPath, [path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs'), 'gate', 'run', '--scope', 'edit', '--runner', 'pytest', '--', real.python, '-m', 'pytest', '-q', '-n', '2'], {
    cwd: repo.dir, env, encoding: 'utf8', timeout: 240000,
  });
  const first = run();
  assert.equal(first.status, 0, first.stdout.slice(-600) + first.stderr.slice(-600));
  assert.match(first.stdout, /\[FRESH edit: 14\/14 files PASS/);
  write(repo, 'src/pkg/dyn.py', 'def ok():\n    return False\n');
  const second = run();
  const line = second.stdout.split('\n').find((l) => /^\[(?:FAIL|COMPOSED|FRESH)/.test(l)) || '';
  assert.notEqual(second.status, 0, 'a stale reused PASS: ' + line + '\n' + second.stderr.slice(-600));
  assert.match(line, /^\[FAIL edit: 1 of 14 files FAIL \(tests\/test_t13\.py\)/);
  assert.match(line, / reused from /, 'NARROW files are still reused');
  console.log('T-A2-13 run 2: ' + line);
});
