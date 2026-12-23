import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { cleanup, mkPyRepo, needReal, runPytest, mkManifest } from './helpers.mjs';
import { gitEnv } from '../helpers.mjs';

after(cleanup);

// the same pytest invocation without the plugin: exit code and summary the plugin must not change
function baseline(repo, real) {
  const r = cp.spawnSync(real.python, ['-m', 'pytest', '-p', 'no:cacheprovider', '-q', '-n', '3', '--dist', 'load'], {
    cwd: repo.dir, env: { ...gitEnv(repo.home), PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8', timeout: 120000,
  });
  return { code: r.status, summary: r.stdout.trim().split('\n').pop().replace(/ in [0-9.]+s.*$/, '') };
}

const summaryOf = (res) => res.stdout.trim().split('\n').pop().replace(/ in [0-9.]+s.*$/, '');

test('T-A2-10 [REAL] missing manifest, schema mismatch and a failing decide: pytest keeps its exit code, no rows for the first two, all 13 files run for the third (CONTRACT 6, G-1)', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const base = baseline(repo, real);
  assert.equal(base.code, 0);
  // (a) the manifest does not exist
  const a = await runPytest(repo, { real, env: { DO_IT_GATE_MANIFEST: path.join(repo.state, 'absent', 'manifest.json') }, noManifest: true });
  assert.equal(a.code, base.code);
  assert.equal(summaryOf(a), base.summary);
  assert.ok(a.stderr.includes('[do-it-gate] manifest unreadable'), a.stderr.slice(-300));
  assert.equal(a.rows.filter((r) => r.type === 'start' || r.type === 'finish').length, 0, 'zero rows');
  // (b) schema mismatch: a manifest of another schema
  const mf = mkManifest(repo, {});
  const m = JSON.parse(fs.readFileSync(mf.manifestFile, 'utf8'));
  m.schema = 'rtg-manifest/99';
  const bad = path.join(repo.state, 'bad-manifest.json');
  fs.writeFileSync(bad, JSON.stringify(m));
  const b = await runPytest(repo, { real, env: { DO_IT_GATE_MANIFEST: bad }, noManifest: true });
  assert.equal(b.code, base.code);
  assert.equal(summaryOf(b), base.summary);
  assert.ok(b.stderr.includes('[do-it-gate] manifest unreadable'), b.stderr.slice(-300));
  assert.equal(b.rows.filter((r) => r.type === 'start' || r.type === 'finish').length, 0, 'zero rows');
  // (c) a decide stand-in that exits 1: every file runs
  const c = await runPytest(repo, { real, env: { FAKE_DECIDE_MODE: 'exit1' } });
  assert.equal(c.code, base.code);
  assert.equal(summaryOf(c), base.summary, 'all 19 tests of the 13 files ran');
  assert.ok(c.stderr.includes('[do-it-gate] decide failed: running every file'), c.stderr.slice(-400));
  assert.equal(c.finishes.length, 13, 'all 13 files ran and wrote a row');
  assert.equal(c.decideCalls, 1);
  console.log('T-A2-10 exit ' + base.code + ' unchanged in all three; (a)(b) zero rows; (c) 13 files ran');
});
