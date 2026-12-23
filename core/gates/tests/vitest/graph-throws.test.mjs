import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { gateRowErrors, gateStoreScan } from '../../../spine/src/gate-results.mjs';
import { sidecarName } from '../../adapters/vitest/closure.mjs';
import { TESTS, cleanup, mkVtRepo, needReal, readJson, runVitest } from './helpers.mjs';

after(cleanup);
const T3 = 'test/t3.test.ts';

test('T-A3-04 [REAL] DO_IT_FAULT=graph_throw for t3: SKIPPED with exec_error and a closure-unavailable side file, 7 PASS, no sidecar, next select lists t3 as unknown', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const first = await runVitest(repo, { real, env: { DO_IT_FAULT: 'graph_throw', DO_IT_FAULT_FILE: 't3.test.ts' } });
  assert.deepEqual(first.finishes.map((r) => r.file).sort(), TESTS);
  const row = first.finishes.find((r) => r.file === T3);
  for (const r of first.rows) assert.deepEqual(gateRowErrors(r), [], 'valid under the spine row schema: ' + r.type + ' ' + r.file);
  assert.equal(gateStoreScan({ backend: 'local', dir: repo.store }).corrupt, 0, 'the spine scan rejects no row');
  assert.equal(row.result, 'SKIPPED');
  assert.equal(row.exec_error, true);
  assert.ok(row.failure_ref, 'failure_ref names a side file');
  assert.match(fs.readFileSync(path.join(repo.store, row.failure_ref), 'utf8'), /closure unavailable/);
  assert.equal(first.finishes.filter((r) => r.result === 'PASS').length, 7);
  assert.ok(first.report.reasons.includes('CLOSURE_UNAVAILABLE'));
  assert.equal(first.report.tainted, false);
  const manifest = first.manifest;
  assert.ok(!fs.existsSync(path.join(repo.store, 'closures', sidecarName(manifest, T3))), 'no sidecar for t3');
  for (const f of TESTS.filter((x) => x !== T3)) assert.ok(fs.existsSync(path.join(repo.store, 'closures', sidecarName(manifest, f))), 'sidecar for ' + f);
  const second = await runVitest(repo, { real, selectOnly: true });
  assert.ok(second.list.includes(T3), 'next select lists t3: ' + JSON.stringify(second.list));
  const keys = readJson(path.join(second.runDir, 'keys.json'));
  assert.equal(keys.files.find((f) => f.file === T3).unknown, true);
  assert.deepEqual(second.list, [T3, 'test/t8.test.ts']);
  console.log('T-A3-04 t3 SKIPPED exec_error, failure_ref closure unavailable, 7 PASS, no t3 sidecar; next list ' + JSON.stringify(second.list));
});
