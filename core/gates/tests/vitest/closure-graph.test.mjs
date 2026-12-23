import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { TESTS, cleanup, expectedClosures, mkVtRepo, needReal, runVitest, sha256Of, walkSidecars } from './helpers.mjs';

after(cleanup);

test('T-A3-05 [REAL] the sidecar closure equals expected-closures.json (t2 includes the dynamically imported lazy), has nothing under node_modules and a sha256 for every dep', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const first = await runVitest(repo, { real });
  assert.equal(first.code, 0, first.stdout + first.stderr);
  const exp = expectedClosures();
  const sidecars = new Map(walkSidecars(repo).map((s) => [s.sidecar.file, s.sidecar]));
  assert.deepEqual(Array.from(sidecars.keys()).sort(), TESTS);
  for (const f of TESTS) {
    const sc = sidecars.get(f);
    assert.deepEqual(sc.members.filter((p) => p !== f).sort(), exp.closures[f].slice().sort(), 'closure of ' + f);
    assert.equal(sc.class, exp.wide.includes(f) ? 'WIDE' : 'NARROW', 'class of ' + f);
    for (const d of sc.deps) {
      assert.ok(!d.path.includes('node_modules'), d.path);
      assert.equal(d.sha256, sha256Of(path.join(repo.dir, d.path)), 'sha256 of ' + d.path);
    }
    assert.equal(sc.key, first.finishes.find((r) => r.file === f).key, 'the sidecar names the key of its finish row');
  }
  const t2 = sidecars.get('test/t2.test.ts');
  assert.ok(t2.members.includes('src/m2.ts') && t2.members.includes('test/lazy.ts'), 'm2 and the dynamic import');
  assert.ok(fs.statSync(path.join(repo.dir, 'test/lazy.ts')).isFile());
  console.log('T-A3-05 t2 sidecar members ' + JSON.stringify(t2.members) + '; 8 of 8 closures equal expected-closures.json');
});
