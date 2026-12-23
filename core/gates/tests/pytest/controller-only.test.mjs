import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { NON_GUARD, cleanup, mkPyRepo, needReal, runPytest } from './helpers.mjs';

after(cleanup);

test('T-A2-02 [REAL] under -n 3 --dist load: 13 finish rows and 13 start rows, one per file, 0 duplicates, t06 on at least 2 workers', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const res = await runPytest(repo, { real });
  assert.equal(res.code, 0, res.stdout.slice(-400) + res.stderr.slice(-400));
  const files = ['tests/test_guard.py', ...NON_GUARD];
  assert.equal(res.finishes.length, 13);
  assert.equal(res.starts.length, 13);
  assert.deepEqual(res.finishes.map((r) => r.file).sort(), files.slice().sort());
  assert.deepEqual(res.starts.map((r) => r.file).sort(), files.slice().sort());
  assert.equal(new Set(res.finishes.map((r) => r.file)).size, 13, '0 duplicates (a worker write would duplicate)');
  assert.equal(res.rows.filter((r) => r.type === 'start' || r.type === 'finish').length, 26);
  assert.ok(res.finishes.every((r) => r.result === 'PASS'));
  const w = res.report.workers['tests/test_t06.py'];
  assert.ok(Array.isArray(w) && new Set(w).size >= 2, 'six sleeping items of t06 ran on ' + JSON.stringify(w));
  assert.equal(res.decideCalls, 1);
  console.log('T-A2-02 13 start + 13 finish rows, t06 workers ' + JSON.stringify(w));
});
