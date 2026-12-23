import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { NON_GUARD, cleanup, mkPyRepo, needReal, runListFiles, runPytest } from './helpers.mjs';

after(cleanup);

test('T-A2-09 [REAL] SIGKILL (controller and workers) after 6 finish rows, then resume: the run list is 13 minus the non-guard finish rows and ends with a fresh row for each', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const killed = await runPytest(repo, {
    real, env: { FIXTURE_SLOW_MS: '400' }, killWhen: (c) => c.rows().filter((r) => r.type === 'finish').length >= 6, timeoutMs: 120000,
  });
  assert.equal(killed.killed, true);
  const done = killed.rows.filter((r) => r.type === 'finish' && r.result === 'PASS');
  const nonGuard = done.filter((r) => r.file !== 'tests/test_guard.py').length;
  assert.ok(done.length >= 6 && nonGuard >= 5 && nonGuard <= 8, 'finish rows at the kill: ' + done.length + ' (' + nonGuard + ' non-guard)');
  const resumed = await runPytest(repo, { real, resume: true });
  const list = runListFiles(resumed);
  assert.equal(list.length, 13 - nonGuard, 'run list size is 13 minus the non-guard finish rows (' + nonGuard + ')');
  assert.ok(list.includes('tests/test_guard.py'), 'the guard is always listed');
  assert.deepEqual(resumed.finishes.map((r) => r.file).sort(), list, 'a fresh finish row for every listed file');
  assert.ok(resumed.finishes.every((r) => r.result === 'PASS'));
  const finished = new Set(done.map((r) => r.file));
  for (const f of NON_GUARD) if (finished.has(f)) assert.ok(!list.includes(f), f + ' finished before the kill and is reused, not re-run');
  assert.equal(resumed.decideCalls, 1);
  console.log('T-A2-09 non-guard finish rows at kill ' + nonGuard + '; resumed run list ' + list.length + ' (' + (13 - nonGuard) + ')');
});
