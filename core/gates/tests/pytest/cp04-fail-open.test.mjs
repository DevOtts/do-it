// CP-04 G4 on the real pytest through the real `gate run` (CONTRACT §11 A29). A test reads a tracked sqlite fixture with
// `sqlite3.connect`, a read API the §4.6 Python list and the A17-py AST scan did not know. The file was NARROW with a
// closure that holds no `.db` (the path is built, so no literal names it), so editing the database left its key
// unchanged and the next run reused a stale PASS.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { gitEnv, REPO_ROOT } from '../helpers.mjs';
import { cleanup, mkPyRepo, needReal, write } from './helpers.mjs';

after(cleanup);

test('T-CP04-G4 [REAL] pytest: a tracked sqlite fixture read with sqlite3.connect and edited to fail; the next `gate run --runner pytest` runs the file and reports FAIL, never a reused PASS', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const env = { ...gitEnv(repo.home), PYTHONDONTWRITEBYTECODE: '1' };
  const sql = (stmt) => cp.execFileSync(real.python, ['-I', '-c', 'import sqlite3, sys\nc = sqlite3.connect(sys.argv[1])\nc.executescript(sys.argv[2])\nc.commit()\nc.close()\n', path.join(repo.dir, 'tests', 'fx.db'), stmt], { env });
  sql('create table t(v integer); insert into t values (1);');
  // The path is built: a string literal naming a tracked file is already a closure edge, so a literal would not hide it.
  const src = 'import sqlite3\n\nDB = "tests/fx" + ".db"\n\n\ndef test_reads_the_fixture_db():\n    con = sqlite3.connect(DB)\n    assert con.execute("select v from t").fetchone()[0] == 1\n';
  write(repo, 'tests/test_g4.py', src);
  // A33: claimed the edited database so test_g4 had to rerun through its own key. A34: any edit reruns every file
  write(repo, 'tests/test_claim.py', 'CLAIMED = "tests/fx.db"\n\n\ndef test_claim():\n    assert CLAIMED\n');
  for (const other of ['open(', 'Path(', 'pathlib', 'os.']) assert.ok(!src.includes(other), 'the fixture holds no other trigger: ' + other);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'g4');
  const run = () => cp.spawnSync(process.execPath, [path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs'), 'gate', 'run', '--scope', 'push', '--runner', 'pytest', '--', real.python, '-m', 'pytest', '-q', '-n', '2'], {
    cwd: repo.dir, env, encoding: 'utf8', timeout: 240000,
  });
  const first = run();
  assert.equal(first.status, 0, first.stdout.slice(-600) + first.stderr.slice(-600));
  assert.match(first.stdout, /\[FRESH push: 15\/15 files PASS/);
  sql('update t set v = 2;');
  repo.git('commit', '-q', '-am', 'edit the fixture db');
  const second = run();
  const line = second.stdout.split('\n').find((l) => /^\[(?:FAIL|COMPOSED|FRESH)/.test(l)) || '';
  t.diagnostic('T-CP04-G4 run 2: ' + line);
  assert.notEqual(second.status, 0, 'a stale reused PASS: ' + line + '\n' + second.stderr.slice(-600));
  assert.match(line, /^\[FAIL push: 1 of 15 files FAIL \(tests\/test_g4\.py\)/);
  assert.match(line, / 0 reused from /, 'A34: any edit reruns every file');
});
