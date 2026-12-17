// one-home CONTRACT 4: the resolver's golden vectors pass on the JS module and on the Python port.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as js from '../do-it-paths.mjs';
import { runVectors } from './vectors-runner.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PATHS = path.join(HERE, '..');
const ROOT = path.join(PATHS, '..', '..');
const TMP = fs.realpathSync(process.env.TMPDIR || '/tmp');

test('P-01 golden vectors: JS module and Python port agree with vectors.json', (t) => {
  const r = runVectors({ vectorsFile: path.join(PATHS, 'vectors.json'), js, pyDir: PATHS, tmp: TMP });
  assert.ok(r.cases >= 20, 'cases: ' + r.cases);
  assert.deepEqual(r.failures, []);
  if (r.python !== 'ok') t.diagnostic('IMPLEMENTED-NOT-VERIFIED: python3 missing, Python port not run');
  else assert.ok(r.results.filter((x) => x.impl === 'py').length > 50);
});

// The port promises Python 3.9+: run it on every other interpreter found (the system one is often 3.9).
test('P-01b the Python port passes on every python3 interpreter present', (t) => {
  const seen = new Set();
  const found = ['python3', '/usr/bin/python3', '/opt/homebrew/bin/python3.9', '/usr/local/bin/python3.9'].map((p) => {
    const r = cp.spawnSync(p, ['-c', 'import sys; print(sys.executable, "%d.%d" % sys.version_info[:2])'], { encoding: 'utf8' });
    return r.status === 0 ? { bin: p, id: r.stdout.trim() } : null;
  }).filter((x) => x && !seen.has(x.id) && seen.add(x.id));
  if (!found.length) return t.skip('IMPLEMENTED-NOT-VERIFIED: no python3');
  for (const p of found) {
    const r = runVectors({ vectorsFile: path.join(PATHS, 'vectors.json'), js, pyDir: PATHS, python: p.bin, tmp: TMP });
    assert.deepEqual(r.failures.filter((x) => x.impl === 'py'), [], p.id);
    t.diagnostic('python ' + p.id + ': ' + r.results.filter((x) => x.impl === 'py').length + ' calls ok');
  }
});

test('P-02 the module writes nothing except ensureDir', () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'dip-w-'));
  try {
    const before = fs.readdirSync(dir);
    for (const s of js.DO_IT_STAGES) {
      js.stageDirActive(s, { cwd: dir, env: {} });
      js.legacyDirs(s, { cwd: dir, env: {} });
    }
    js.ledgerDir({ cwd: dir, env: {} });
    js.heldLock('build', 'RUNLOCK', { cwd: dir, env: {}, kind: 'state' });
    assert.deepEqual(fs.readdirSync(dir), before);
    const made = js.ensureDir(js.stageDir('build', { cwd: dir, env: {}, kind: 'state' }));
    assert.ok(fs.statSync(made).isDirectory());
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('P-03 the Python port names the same layout and stages', (t) => {
  const py = fs.readFileSync(path.join(PATHS, 'do_it_paths.py'), 'utf8');
  for (const s of js.DO_IT_STAGES) assert.match(py, new RegExp('"' + s + '"'));
  for (const [stage, kinds] of Object.entries(js.DO_IT_LAYOUT)) {
    for (const e of Object.values(kinds)) {
      assert.ok(py.includes('"' + e.sub + '"'), stage + ' sub ' + e.sub);
      for (const l of e.legacy) assert.ok(py.includes('"' + l + '"'), stage + ' legacy ' + l);
    }
  }
  assert.ok(py.includes('DO_IT_PATHS_VERSION = "' + js.DO_IT_PATHS_VERSION + '"'));
});

test('P-04 the plugin carries a byte-identical copy of the module', () => {
  const canon = fs.readFileSync(path.join(PATHS, 'do-it-paths.mjs'));
  const copy = fs.readFileSync(path.join(ROOT, 'plugins', 'do-it', 'lib', 'do-it-paths.mjs'));
  assert.ok(canon.equals(copy));
});

test('P-05 notices: one text per state, same in both ports', (t) => {
  assert.equal(js.stageNotice({ dir: '/p/.do-it/plan', legacy: false }), null);
  assert.equal(js.stageNotice({ dir: '/p/.plan-it', legacy: true }), 'legacy folder /p/.plan-it in use — run do-it migrate');
  assert.equal(js.stageNotice({ dir: '/p/docs/.plan-it', legacy: true, nested: true }), 'sub-project plan folder /p/docs/.plan-it in use (do-it migrate leaves nested plan folders in place)');
  const r = cp.spawnSync('python3', ['-I', '-B', '-c', 'import sys,json; sys.path.insert(0, sys.argv[1]); import do_it_paths as m; print(json.dumps([m.stage_notice({"dir": "/p/.plan-it", "legacy": True}), m.stage_notice({"dir": "/p/docs/.plan-it", "legacy": True, "nested": True}), m.stage_notice({"dir": "x", "legacy": False})]))', PATHS], { encoding: 'utf8' });
  if (r.status !== 0 && r.error) return t.skip('IMPLEMENTED-NOT-VERIFIED: python3 missing');
  assert.deepEqual(JSON.parse(r.stdout), [js.stageNotice({ dir: '/p/.plan-it', legacy: true }), js.stageNotice({ dir: '/p/docs/.plan-it', legacy: true, nested: true }), null]);
});
