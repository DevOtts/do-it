import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { NON_GUARD, cleanup, mkPyRepo, needReal, runPytest } from './helpers.mjs';

after(cleanup);

test('T-A2-03 [REAL] t12 marked integration under addopts -m "not integration": one DESELECTED finish row, never PASS, the other 12 files have their own rows', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const res = await runPytest(repo, { real, planted: true });
  const t12 = res.finishes.filter((r) => r.file === 'tests/test_t12.py');
  assert.equal(t12.length, 1, 'exactly one finish row for t12');
  assert.equal(t12[0].result, 'DESELECTED');
  assert.deepEqual(t12[0].counts, { passed: 0, failed: 0, skipped: 0, pending: 0 });
  assert.equal(t12[0].exec_error, false);
  assert.ok(!res.rows.some((r) => r.file === 'tests/test_t12.py' && r.result === 'PASS'), 'the file is never PASS');
  const others = ['tests/test_guard.py', ...NON_GUARD.filter((f) => f !== 'tests/test_t12.py')];
  assert.equal(others.length, 12);
  for (const f of others) assert.equal(res.finishes.filter((r) => r.file === f).length, 1, f + ' has its own finish row');
  assert.equal(res.finishes.length, 13);
  assert.match(res.stdout, /deselected|passed/);
  console.log('T-A2-03 t12 DESELECTED counts 0; 12 other files each one finish row');
});
