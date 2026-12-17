// one-home CONTRACT 4: the resolver's golden vectors pass on the JS module and on the Python port.
import assert from 'node:assert/strict';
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
  assert.ok(r.cases >= 14, 'cases: ' + r.cases);
  assert.deepEqual(r.failures, []);
  if (r.python !== 'ok') t.diagnostic('IMPLEMENTED-NOT-VERIFIED: python3 missing, Python port not run');
  else assert.ok(r.results.filter((x) => x.impl === 'py').length > 50);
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
