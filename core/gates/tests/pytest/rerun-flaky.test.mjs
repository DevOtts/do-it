import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { cleanup, mkPyRepo, needReal, runPytest } from './helpers.mjs';

after(cleanup);

test('T-A2-04 [REAL] --reruns 2 with t11 failing its first attempt: PASS and retried true, the fold is FLAKY, the next decide selects t11 with reason flaky', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const args = ['--reruns', '2'];
  const first = await runPytest(repo, { real, planted: true, args });
  assert.equal(first.code, 0, first.stdout.slice(-300) + first.stderr.slice(-300));
  const t11 = first.finishes.filter((r) => r.file === 'tests/test_t11.py');
  assert.equal(t11.length, 1);
  assert.equal(t11[0].result, 'PASS');
  assert.equal(t11[0].retried, true);
  assert.equal(t11[0].counts.passed, 1);
  assert.deepEqual(first.finishes.filter((r) => r.retried).map((r) => r.file), ['tests/test_t11.py'], 'no other file is marked retried');
  // the next run: the spine's fold (decide) names t11 FLAKY and selects it
  const second = await runPytest(repo, { real, planted: true, args });
  const d = second.decision.files.find((f) => f.file === 'tests/test_t11.py');
  assert.equal(d.fold, 'FLAKY');
  assert.equal(d.decision, 'run');
  assert.match(d.why, /flaky/);
  assert.ok(second.runList.files.includes('tests/test_t11.py'));
  assert.ok(second.finishes.some((r) => r.file === 'tests/test_t11.py'));
  console.log('T-A2-04 t11 PASS retried; next run decision ' + d.decision + ' ' + d.why + ' fold ' + d.fold);
});
