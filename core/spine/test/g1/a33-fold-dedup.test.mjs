// CONTRACT §11 A33/A34: the fold de-duplicates finish rows on (type, run_id, file, leg, key). The A33 post-run re-key
// that needed it is gone under A34 (one whole-tree digest, no learned claim set); the de-dup rule stays.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gateFold } from '../../src/gate-results.mjs';

test('T-A33-11 fold: an exact duplicate finish collapses; a second row of the same run on another key counts on its own key', () => {
  const at = new Date().toISOString();
  const row = (key) => ({ schema: 'do-it-gate-result/1', type: 'finish', run_id: 'g-20260101T000000Z-aaaa', at, file: 'a.spec.js', leg: 'unit', key, components: {}, result: 'PASS', exec_error: false, retried: false, counts: { passed: 1, failed: 0, skipped: 0, pending: 0 } });
  const items = [
    { type: 'run_start', run_id: 'g-20260101T000000Z-aaaa', at },
    row('1'.repeat(64)), row('1'.repeat(64)), row('2'.repeat(64)),
    { type: 'run_end', run_id: 'g-20260101T000000Z-aaaa', at, tainted: false, verdict: 'GATE_PASS_FRESH' },
  ].map((r, pos) => ({ ok: true, pos, row: r }));
  for (const k of ['1', '2']) {
    const f = gateFold(items, { key: k.repeat(64), components: {} }, Date.now(), { file: 'a.spec.js', leg: 'unit' });
    assert.equal(f.state, 'PASS', 'key ' + k + ': ' + f.reason);
  }
});
