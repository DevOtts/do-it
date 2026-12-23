import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, test } from 'node:test';
import { NEVER, TESTS, cleanup, finishFiles, mkVtRepo, needReal, runListFiles, runVitest, walkSidecars } from './helpers.mjs';

after(cleanup);

test('T-A3-02 [REAL] first run: 8 finish rows PASS, 0 start rows, 8 sidecars; second run through select.mjs: exactly t8, 1 start and 1 finish row, 7 reused', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const first = await runVitest(repo, { real });
  assert.equal(first.code, 0, first.stdout + first.stderr);
  assert.deepEqual(finishFiles(first), TESTS);
  assert.ok(first.finishes.every((r) => r.result === 'PASS' && r.exec_error === false && r.counts.passed === 1), 'every finish row is PASS');
  assert.equal(first.starts.length, 0, 'no sidecar yet: no start row');
  assert.equal(walkSidecars(repo).length, 8, 'one closure sidecar per finish row');
  assert.equal(first.report.tainted, false);
  assert.equal(first.decideCalls, 1);
  const second = await runVitest(repo, { real });
  assert.equal(second.code, 0, second.stdout + second.stderr);
  assert.deepEqual(runListFiles(second), [NEVER], 'selection is exactly the NEVER file');
  assert.deepEqual(second.list, [NEVER]);
  assert.equal(second.starts.length, 1);
  assert.equal(second.finishes.length, 1);
  assert.equal(second.finishes[0].file, NEVER);
  assert.equal(second.decision.files.filter((d) => d.decision === 'reuse').length, 7, '7 reused');
  assert.equal(second.decideCalls, 1);
  assert.equal(second.report.tainted, false);
  assert.equal(second.report.received, 1);
  assert.ok(fs.readdirSync(repo.cache).length > 0, 'vite wrote its cache to the redirected directory, not through the linked node_modules');
  console.log('T-A3-02 first run 8 PASS rows 0 start rows 8 sidecars; second run list ' + JSON.stringify(second.list) + ' reused 7');
});
