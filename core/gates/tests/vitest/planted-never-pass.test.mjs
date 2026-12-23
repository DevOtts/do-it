import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { gateRowErrors, gateStoreScan } from '../../../spine/src/gate-results.mjs';
import { cleanup, mkVtRepo, needReal, runVitest } from './helpers.mjs';

after(cleanup);

test('T-A3-09 [REAL] a syntax-error module is FAIL with exec_error, an all-skipped module and a todo-only module are SKIPPED; none of the three is PASS', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const res = await runVitest(repo, { real, planted: true, alwaysRun: [] });
  const row = (f) => res.finishes.find((r) => r.file === 'planted/' + f + '.test.ts');
  const syntax = row('p-syntax');
  const skipped = row('p-all-skipped');
  const todo = row('p-todo-only');
  assert.ok(syntax && skipped && todo, 'a finish row each: ' + JSON.stringify(res.finishes.map((r) => [r.file, r.result])));
  assert.equal(syntax.result, 'FAIL');
  for (const r of res.rows) assert.deepEqual(gateRowErrors(r), [], 'valid under the spine row schema: ' + r.type + ' ' + r.file);
  assert.equal(gateStoreScan({ backend: 'local', dir: repo.store }).corrupt, 0, 'the spine scan rejects no row');
  assert.equal(syntax.exec_error, true);
  assert.ok(syntax.failure_ref, 'the syntax error text is kept in a side file');
  assert.equal(skipped.result, 'SKIPPED');
  assert.equal(skipped.counts.skipped, 2);
  assert.equal(todo.result, 'SKIPPED');
  assert.ok(todo.counts.pending > 0, 'todo counts as pending');
  assert.equal([syntax, skipped, todo].filter((r) => r.result === 'PASS').length, 0);
  assert.equal(res.code, 1, 'vitest itself fails the run (syntax error)');
  console.log('T-A3-09 syntax FAIL exec_error ' + syntax.exec_error + ', all-skipped SKIPPED skipped ' + skipped.counts.skipped + ', todo-only SKIPPED pending ' + todo.counts.pending);
});
