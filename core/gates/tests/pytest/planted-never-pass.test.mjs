import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { cleanup, mkPyRepo, needReal, runPytest } from './helpers.mjs';

after(cleanup);

test('T-A2-05 [REAL] planted worker crash, syntax error, all-skipped (t05) and xfail-only (t08) under -n 2 never produce a PASS row (G-2)', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const files = ['planted/test_crash.py', 'planted/test_syntax.py', 'tests/test_t05.py', 'tests/test_t08.py'];
  const res = await runPytest(repo, { real, planted: true, n: 2, paths: files, args: ['--continue-on-collection-errors'] });
  const by = Object.fromEntries(res.finishes.map((r) => [r.file, r]));
  assert.deepEqual(Object.keys(by).sort(), files.slice().sort(), 'one finish row per planted file');
  assert.equal(by['planted/test_crash.py'].result, 'FAIL');
  assert.equal(by['planted/test_crash.py'].exec_error, true);
  const ref = by['planted/test_crash.py'].failure_ref;
  assert.ok(ref, 'the synthesized crash report is kept as a failure side file');
  assert.match(fs.readFileSync(path.join(repo.store, ref), 'utf8'), /\[\?\?\?\]/, 'the synthesized report has when equal to ???');
  assert.equal(by['planted/test_syntax.py'].result, 'FAIL');
  assert.equal(by['planted/test_syntax.py'].exec_error, true);
  assert.equal(by['tests/test_t05.py'].result, 'SKIPPED');
  assert.equal(by['tests/test_t05.py'].counts.skipped, 2);
  assert.equal(by['tests/test_t08.py'].result, 'SKIPPED');
  assert.equal(by['tests/test_t08.py'].counts.pending, 1);
  assert.equal(res.rows.filter((r) => r.result === 'PASS').length, 0, 'zero PASS rows among the four');
  assert.equal(res.report.tainted, true);
  assert.equal(res.report.reason, 'FORCE_EXIT');
  console.log('T-A2-05 crash FAIL exec_error, syntax FAIL exec_error, t05 SKIPPED skipped 2, t08 SKIPPED pending 1; tainted ' + res.report.reason);
});
