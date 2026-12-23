import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { NON_GUARD, cleanup, mkPyRepo, needReal, runListFiles, runPytest } from './helpers.mjs';

after(cleanup);

test('T-A2-08 [REAL] a full run then an unchanged tree under -n 3: decide once, only the NEVER guard runs, 12 reused, selected + deselected = collected', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const first = await runPytest(repo, { real });
  assert.equal(first.finishes.length, 13);
  assert.ok(first.finishes.every((r) => r.result === 'PASS'), '13 PASS');
  const second = await runPytest(repo, { real });
  assert.equal(second.code, 0, second.stdout.slice(-300) + second.stderr.slice(-300));
  assert.equal(second.decideCalls, 1, 'decide invoked exactly once');
  assert.deepEqual(runListFiles(second), ['tests/test_guard.py']);
  assert.deepEqual(second.finishes.map((r) => r.file), ['tests/test_guard.py'], 'the second run executes exactly the guard');
  assert.equal(second.decision.files.filter((d) => d.decision === 'reuse').length, 12);
  assert.deepEqual(second.decision.files.filter((d) => d.decision === 'reuse').map((d) => d.file).sort(), NON_GUARD.slice().sort());
  const s = second.selected;
  assert.equal(s.files.length, 1);
  assert.equal(s.selected + s.deselected, s.collected, 'selected + deselected equals collected');
  assert.equal(s.deselected, s.collected - 1);
  assert.match(second.stdout, /1 passed/);
  console.log('T-A2-08 run list ' + JSON.stringify(s.files) + ' collected ' + s.collected + ' selected ' + s.selected + ' deselected ' + s.deselected + ' reused 12 decide calls ' + second.decideCalls);
});
