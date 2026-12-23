import assert from 'node:assert/strict';
import path from 'node:path';
import { after, test } from 'node:test';
import { gateRowLine } from '../../../spine/src/gate-results.mjs';
import { canonicalJson } from '../../../spine/src/hash.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { GOLDEN_ROW, readJson as readJ } from '../helpers.mjs';
import { cleanup, pyDriver } from './helpers.mjs';

after(cleanup);

// 20 rows: the golden row plus nested counts, a non-ASCII file name (tests/test_ação.py), nulls, every row type
function corpus() {
  const base = readJ(path.join(GOLDEN_ROW, 'golden-row.json'));
  const rows = [base];
  const rid = base.run_id;
  const fin = (o) => ({ ...base, file: 'tests/test_t' + String(rows.length).padStart(2, '0') + '.py', ...o });
  rows.push({ ...base, type: 'start', result: undefined, counts: undefined, retried: undefined, exec_error: undefined, duration_ms: undefined, failure_ref: undefined });
  rows.push(fin({ file: 'tests/test_ação.py', result: 'SKIPPED', counts: { passed: 0, failed: 0, skipped: 3, pending: 2 } }));
  rows.push(fin({ result: 'FAIL', exec_error: true, counts: { passed: 0, failed: 1, skipped: 0, pending: 0 }, failure_ref: 'failures/' + 'ab'.repeat(32) + '.txt' }));
  rows.push(fin({ result: 'DESELECTED', counts: { passed: 0, failed: 0, skipped: 0, pending: 0 }, duration_ms: 0 }));
  rows.push(fin({ retried: true, failure_ref: null }));
  rows.push(fin({ file: 'src/a b/\u{1D4B3}.py', counts: { passed: 1, failed: 0, skipped: 0, pending: 0 } }));
  rows.push(fin({ file: 'tests/test_"q"\\s.py' }));
  rows.push(fin({ file: 'tests/test_\u00e9\u3042\ud83d\ude00.py', duration_ms: 123456789012 }));
  rows.push(fin({ clean: true, tree_dirty: true }));
  rows.push(fin({ components: { ...base.components, class: 'WIDE', tree: 'c'.repeat(64) } }));
  rows.push(fin({ components: { gate: 'a'.repeat(64), runner: 'f'.repeat(64) }, failure_ref: null }));
  rows.push(fin({ scope: 'nightly', leg: 'integration' }));
  rows.push({ schema: base.schema, type: 'run_start', run_id: rid, at: base.at, scope: 'push', leg: 'unit', pid: 4242, pid_start: 'Fri Nov  6 13:07:01 2026', clean: false, components: base.components });
  rows.push({ schema: base.schema, type: 'run_end', run_id: rid, at: base.at, tainted: false, reason: null, verdict: 'GATE_PASS_FRESH' });
  rows.push({ schema: base.schema, type: 'run_end', run_id: rid, at: base.at, tainted: true, reason: 'FORCE_EXIT', verdict: 'GATE_FAIL' });
  rows.push({ schema: base.schema, type: 'clean', run_id: rid, at: base.at, scope: 'nightly', leg: 'unit', clean: true });
  rows.push(fin({ counts: { passed: 99, failed: 0, skipped: 0, pending: 0 }, retried: true, exec_error: false }));
  rows.push(fin({ file: 'tests/ctrl\u0001\u001f.py' }));
  rows.push(fin({ file: 'tests/nest/a/b/c/d.py', components: { ...base.components, deps: '0'.repeat(64), env: '1'.repeat(64) } }));
  return rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)));
}

test('T-A2-01 the Python crc and row bytes equal the Node spine for a 20-row golden corpus (nested counts, non-ASCII file names, nulls)', () => {
  const rows = corpus();
  assert.equal(rows.length, 20);
  const res = pyDriver({ op: 'rows', rows });
  assert.equal(res.lines.length, 20);
  for (let i = 0; i < rows.length; i++) {
    try { gateRowLine(rows[i]); } catch (e) { assert.fail('row ' + i + ' is not a valid row: ' + JSON.stringify(e.details || e.message)); }
    const { crc, ...rest } = JSON.parse(res.lines[i]);
    const nodeCrc = crypto.createHash('sha256').update(canonicalJson(rest)).digest('hex').slice(0, 16);
    assert.equal(crc, nodeCrc, 'row ' + i + ' crc');
    assert.equal(res.crcs[i], nodeCrc);
    assert.equal(res.lines[i], gateRowLine(rows[i]), 'row ' + i + ' bytes');
  }
  assert.ok(rows.some((r) => r.file === 'tests/test_ação.py'));
  const golden = readJ(path.join(GOLDEN_ROW, 'golden-row.json'));
  assert.equal(JSON.parse(pyDriver({ op: 'rows', rows: [golden] }).lines[0]).crc, fs.readFileSync(path.join(GOLDEN_ROW, 'golden-row.crc'), 'utf8').trim());
});
