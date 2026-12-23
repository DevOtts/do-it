import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { cleanup, mkVtRepo, needReal, runVitest } from './helpers.mjs';

after(cleanup);
const LATE = 'planted/p-late-throw.test.ts';

test('T-A3-03 [REAL] a module that passes and then throws from a timer: finish row PASS at write time, runner report tainted UNHANDLED_ERRORS, and the next select.mjs lists the file', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const first = await runVitest(repo, { real, planted: true, alwaysRun: [] });
  const row = first.finishes.find((r) => r.file === LATE);
  assert.ok(row, 'finish row for ' + LATE + ': ' + first.stdout.slice(-500) + first.stderr.slice(-500));
  assert.equal(row.result, 'PASS', 'the module state is PASS at write time');
  assert.equal(first.report.tainted, true);
  assert.equal(first.report.reason, 'UNHANDLED_ERRORS');
  assert.ok(first.report.unhandled_errors >= 1);
  const endRow = first.rows.find((r) => r.type === 'run_end');
  assert.ok(endRow === undefined || endRow.tainted === true, 'run_end composed from the report is tainted');
  const second = await runVitest(repo, { real, planted: true, alwaysRun: [], selectOnly: true });
  assert.ok(second.list.includes(LATE), 'the PASS of a tainted run is void: ' + JSON.stringify(second.list));
  const d = second.decision.files.find((f) => f.file === LATE);
  assert.equal(d.decision, 'run');
  // control: the same state with an untainted run_end is reused, so the taint (and nothing else) is what voided the row
  const repo2 = mkVtRepo({ real });
  await runVitest(repo2, { real, planted: true, alwaysRun: [], runEnd: { tainted: false, reason: null } });
  const control = await runVitest(repo2, { real, planted: true, alwaysRun: [], selectOnly: true });
  assert.ok(!control.list.includes(LATE), 'control: without the taint the PASS row is reused: ' + JSON.stringify(control.list));
  console.log('T-A3-03 late throw: row PASS, report tainted ' + first.report.reason + ' (' + first.report.unhandled_errors + ' unhandled); next list ' + JSON.stringify(second.list) + '; control list ' + JSON.stringify(control.list));
});
