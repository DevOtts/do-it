import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { classify, isPass, shapeOf } from '../../adapters/vitest/reporter.mjs';
import { gateRowErrors } from '../../../spine/src/gate-results.mjs';
import { cleanup, driveModules, fakeModule, mkVtRepo } from './helpers.mjs';

after(cleanup);

// T-A3-01: 5 module states x errors 0 or 1 x passed cases 0 or 2 = 20 synthetic TestModule shapes (G-2).
const STATES = ['queued', 'pending', 'skipped', 'failed', 'passed'];

function shapes() {
  const out = [];
  for (const state of STATES) {
    for (const errors of [0, 1]) {
      for (const passed of [0, 2]) {
        out.push({
          state, errors, passed,
          mod: fakeModule({
            moduleId: '/r/test/x.test.ts', state, errors: errors ? [{ message: 'boom' }] : [], cases: Array.from({ length: passed }, () => ({ state: 'passed' })),
          }),
        });
      }
    }
  }
  return out;
}

test('T-A3-01 the 20-shape matrix yields exactly one PASS; every shape with errors is FAIL with exec_error; queued, pending and skipped are never PASS', () => {
  const all = shapes();
  assert.equal(all.length, 20);
  const verdicts = all.map((s) => ({ ...s, shape: shapeOf(s.mod) })).map((s) => ({ ...s, result: classify(s.shape) }));
  const pass = verdicts.filter((v) => v.result === 'PASS');
  assert.equal(pass.length, 1, 'exactly one PASS: ' + JSON.stringify(pass.map((p) => [p.state, p.errors, p.passed])));
  assert.deepEqual([pass[0].state, pass[0].errors, pass[0].passed], ['passed', 0, 2]);
  assert.ok(isPass(pass[0].shape));
  const withErrors = verdicts.filter((v) => v.errors === 1);
  assert.equal(withErrors.length, 10);
  for (const v of withErrors) {
    assert.equal(v.result, 'FAIL', JSON.stringify([v.state, v.passed]));
    assert.ok(v.shape.errors.length > 0, 'exec_error is derived from the module errors');
  }
  for (const v of verdicts.filter((x) => ['queued', 'pending', 'skipped'].includes(x.state))) assert.notEqual(v.result, 'PASS');
  console.log('T-A3-01 20 shapes, 1 PASS (passed, no errors, 2 passed cases), 10 with errors all FAIL');
});

test('T-A3-01 a failed case, an unfinished case or a todo-only module is never PASS; skipped and todo cases make SKIPPED', () => {
  const mod = (cases, state) => classify(shapeOf(fakeModule({ moduleId: '/r/a.test.ts', state: state || 'passed', cases })));
  assert.equal(mod([{ state: 'passed' }, { state: 'failed' }], 'failed'), 'FAIL');
  assert.equal(mod([{ state: 'passed' }, { state: 'failed' }], 'passed'), 'FAIL', 'a failed case voids PASS even when the module state says passed');
  assert.equal(mod([{ state: 'passed' }, { state: 'pending' }]), 'FAIL');
  assert.equal(mod([{ state: 'skipped', mode: 'todo' }, { state: 'skipped', mode: 'todo' }], 'skipped'), 'SKIPPED');
  assert.equal(mod([{ state: 'skipped', mode: 'skip' }], 'skipped'), 'SKIPPED');
  assert.equal(mod([], 'skipped'), 'FAIL', 'an empty module is not a skip');
  const s = shapeOf(fakeModule({ moduleId: '/r/a.test.ts', state: 'skipped', cases: [{ state: 'skipped', mode: 'todo' }, { state: 'skipped', mode: 'skip' }] }));
  assert.deepEqual([s.todo, s.skipped], [1, 1]);
});

test('T-A3-01 the same 20 shapes through onTestModuleEnd: one PASS row, ten FAIL rows with exec_error true (and valid under the spine row schema), the rest never PASS', async () => {
  const repo = mkVtRepo();
  const all = shapes();
  const specs = all.map((s, i) => ({
    rel: 'test/shape' + i + '.test.ts', state: s.state, errors: s.errors ? [{ message: 'boom' }] : [], cases: Array.from({ length: s.passed }, () => ({ state: 'passed' })),
  }));
  const { rows } = await driveModules(repo, specs);
  assert.equal(Object.keys(rows).length, 20);
  all.forEach((s, i) => {
    const row = rows['test/shape' + i + '.test.ts'];
    assert.deepEqual(gateRowErrors(row), [], 'row of shape ' + i + ' is valid');
    assert.equal(row.exec_error, s.errors === 1, 'exec_error of ' + JSON.stringify([s.state, s.errors, s.passed]));
    assert.equal(row.result === 'PASS', s.state === 'passed' && s.errors === 0 && s.passed === 2);
    if (s.errors === 1) assert.equal(row.result, 'FAIL');
  });
  assert.equal(Object.values(rows).filter((r) => r.result === 'PASS').length, 1);
});
