import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { TESTS, cleanup, mkVtRepo, needReal, runListFiles, runVitest, walkSidecars, write } from './helpers.mjs';

after(cleanup);

test('A3-shape [REAL] (extra) an edit that adds an import to a closure member: the changed files still get PASS rows in that run (re-learned closure), and the next select lists only the NEVER file', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const first = await runVitest(repo, { real });
  assert.equal(first.code, 0, first.stdout + first.stderr);
  write(repo, 'src/m3.ts', "import { m5 } from './m5';\n\nexport const m3 = (n: number): number => n + 3 + (m5(0) - 5);\n");
  const second = await runVitest(repo, { real });
  assert.equal(second.code, 0, second.stdout + second.stderr);
  // A34: the edit moves the whole-tree digest on every key, so every file runs (was: t3, t4, t6, t8)
  assert.deepEqual(runListFiles(second), TESTS);
  for (const f of ['test/t3.test.ts', 'test/t4.test.ts']) {
    const row = second.finishes.find((r) => r.file === f);
    assert.ok(row && row.result === 'PASS', f + ' has a PASS finish row although its closure gained a member');
  }
  assert.equal(second.report.tainted, false);
  assert.ok(!second.report.reasons.includes('KEY_DRIFT') && !second.report.reasons.includes('KEY_MISMATCH'), JSON.stringify(second.report.reasons));
  const sc = walkSidecars(repo).find((s) => s.sidecar.file === 'test/t3.test.ts').sidecar;
  assert.ok(sc.members.includes('src/m5.ts'), 'the sidecar learned the new member');
  const third = await runVitest(repo, { real, selectOnly: true });
  assert.deepEqual(runListFiles(third), ['test/t8.test.ts'], 'the re-learned rows are reused');
  console.log('A3-shape t3 and t4 PASS after m3 gained an import of m5; third select ' + JSON.stringify(runListFiles(third)));
});
