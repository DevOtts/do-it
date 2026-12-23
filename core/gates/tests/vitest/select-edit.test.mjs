import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { TESTS, cleanup, mkVtRepo, needReal, runListFiles, runVitest, write } from './helpers.mjs';
import fs from 'node:fs';
import path from 'node:path';

after(cleanup);

test('T-A3-06 [REAL] all-PASS run, then an edit of src/m3.ts: decide once; A34: the run list is every file, 0 reused', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const first = await runVitest(repo, { real });
  assert.equal(first.code, 0, first.stdout + first.stderr);
  write(repo, 'src/m3.ts', fs.readFileSync(path.join(repo.dir, 'src/m3.ts'), 'utf8') + '// edited\n');
  const second = await runVitest(repo, { real, selectOnly: true });
  assert.equal(second.decideCalls, 1);
  // A34 (was: t3, t4, t6, t8 listed and 4 reused): any edit moves the whole-tree digest on every key
  assert.deepEqual(runListFiles(second), TESTS);
  assert.equal(second.decision.files.filter((d) => d.decision === 'reuse').length, 0);
  const why = Object.fromEntries(second.decision.files.map((d) => [d.file, d.why]));
  assert.equal(why['test/t8.test.ts'], 'never-set');
  console.log('T-A3-06 decide calls ' + second.decideCalls + '; run list ' + JSON.stringify(runListFiles(second)) + '; reused 0');
});
