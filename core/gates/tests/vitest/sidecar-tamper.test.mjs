import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { sidecarName } from '../../adapters/vitest/closure.mjs';
import { NEVER, TESTS, cleanup, fakeModule, graphFor, mkVtRepo, readJson, runSelect, seedAllPass, startRun, storeRows, tmpDir } from './helpers.mjs';

after(cleanup);

// Select over a seeded all-PASS store (no vitest process: the reporter driven in-process over the fixture's expected closures).
async function seeded() {
  const repo = mkVtRepo();
  const seed = await seedAllPass(repo);
  const filesFrom = path.join(tmpDir('a3-files-'), 'files.json');
  fs.writeFileSync(filesFrom, JSON.stringify(TESTS));
  const select = (o) => {
    const m = startRun(repo);
    const res = runSelect(repo, m, { filesFrom, ...(o || {}) });
    return { ...res, m, keys: readJson(path.join(m.runDir, 'keys.json')), decision: readJson(path.join(m.runDir, 'decision.json')) };
  };
  return { repo, seed, select, sidecar: (f) => path.join(repo.store, 'closures', sidecarName(readJson(path.join(seed.runDir, 'manifest.json')), f)) };
}

test('T-A3-07 an untouched all-PASS store lists only the NEVER file (baseline for the tamper cases)', async () => {
  const s = await seeded();
  const r = s.select();
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.list, [NEVER]);
  assert.ok(r.keys.files.every((f) => f.unknown === false));
});

test('T-A3-07 deleting the closures directory lists all 8 files with unknown true; a corrupt sidecar lists it and t8; a sidecar missing a member lists it and t8 (its key no longer matches); a failing decide prints all 8', async () => {
  // delete the closures directory
  let s = await seeded();
  fs.rmSync(path.join(s.repo.store, 'closures'), { recursive: true, force: true });
  let r = s.select();
  assert.deepEqual(r.list, TESTS);
  assert.ok(r.keys.files.every((f) => f.unknown === true), 'unknown: true for all');

  // corrupt one sidecar (t1: its only member src/m1.ts is also claimed by t7)
  s = await seeded();
  fs.writeFileSync(s.sidecar('test/t1.test.ts'), '{"schema": "rtg-closure/1", "file": "test/t1.te');
  r = s.select();
  assert.deepEqual(r.list, ['test/t1.test.ts', NEVER]);
  assert.equal(r.keys.files.find((f) => f.file === 'test/t1.test.ts').unknown, true);
  assert.equal(r.keys.files.filter((f) => f.unknown).length, 1);

  // A34 (was, under A33: every NARROW file listed, because t4 was the only claimant of src/m4.ts and the claim set
  // shrank): there is no claim set, so a corrupt sidecar lists its own file and t8, as the t1 case above
  s = await seeded();
  fs.writeFileSync(s.sidecar('test/t4.test.ts'), '{"schema": "rtg-closure/1", "file": "test/t4.te');
  r = s.select();
  assert.deepEqual(r.list, ['test/t4.test.ts', NEVER]);
  assert.equal(r.keys.files.find((f) => f.file === 'test/t4.test.ts').unknown, true);

  // remove one member from another sidecar (adversarial): the entry is well formed, the key it yields is not the recorded one
  s = await seeded();
  const f = s.sidecar('test/t7.test.ts');
  const sc = readJson(f);
  assert.ok(sc.deps.some((d) => d.path === 'src/m5.ts'));
  sc.deps = sc.deps.filter((d) => d.path !== 'src/m5.ts');
  sc.members = sc.members.filter((p) => p !== 'src/m5.ts');
  fs.writeFileSync(f, JSON.stringify(sc));
  r = s.select();
  assert.deepEqual(r.list, ['test/t7.test.ts', NEVER]);
  assert.equal(r.keys.files.find((x) => x.file === 'test/t7.test.ts').unknown, false);
  const d = r.decision.files.find((x) => x.file === 'test/t7.test.ts');
  assert.equal(d.decision, 'run');
  assert.notEqual(d.why, 'reuse');

  // a decide that fails: every file is printed (G-1)
  s = await seeded();
  r = s.select({ env: { FAKE_DECIDE_MODE: 'exit1' } });
  assert.equal(r.code, 0);
  assert.deepEqual(r.list, TESTS);
  assert.match(r.stderr, /decide failed/);
  const sel = readJson(path.join(r.m.runDir, 'selected.json'));
  assert.deepEqual([sel.decide, sel.sent], ['failed', 8]);
  console.log('T-A3-07 closures deleted: 8 listed unknown; corrupt: 2 (t1, t8), corrupt t4: 2 (t4, t8); truncated: 2 (t7, t8); decide failure: 8 printed');
});

test('A3-drift (extra) a member edited between select and the module end yields no finish row and KEY_DRIFT; an untouched file still gets its row', async () => {
  const { default: Reporter } = await import('../../adapters/vitest/reporter.mjs');
  const s = await seeded();
  const m = startRun(s.repo);
  const filesFrom = path.join(tmpDir('a3-files-'), 'files.json');
  fs.writeFileSync(filesFrom, JSON.stringify(TESTS));
  const sel = runSelect(s.repo, m, { filesFrom });
  assert.equal(sel.code, 0, sel.stderr);
  fs.writeFileSync(path.join(s.repo.dir, 'src/m1.ts'), fs.readFileSync(path.join(s.repo.dir, 'src/m1.ts'), 'utf8') + '// edited mid-run\n');
  const rep = new Reporter({ env: { ...process.env, DO_IT_GATE_MANIFEST: m.manifestFile }, cwd: s.repo.dir });
  rep.onInit({ config: { root: s.repo.dir } });
  const mods = ['test/t1.test.ts', 'test/t5.test.ts'].map((f) => fakeModule({ moduleId: path.join(s.repo.dir, f), state: 'passed', cases: [{ state: 'passed' }], graph: graphFor(s.repo, f) }));
  for (const mod of mods) { rep.onTestModuleStart(mod); rep.onTestModuleEnd(mod); }
  rep.onTestRunEnd(mods, [], 'passed');
  const fin = storeRows(s.repo).filter((r) => r.run_id === m.runId && r.type === 'finish').map((r) => r.file);
  assert.deepEqual(fin, ['test/t5.test.ts']);
  const report = readJson(path.join(m.runDir, 'runner-report.json'));
  assert.equal(report.reason, 'KEY_DRIFT');
  assert.equal(report.tainted, false);
});
