import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { gateKeyAssemble } from '../../../spine/src/gate-fingerprint.mjs';
import { GOLDEN_ROW, appendRow, nowIso, readJson, storeRows } from '../helpers.mjs';
import { REAL_DECIDE_BUNDLE, cleanup, mkManifest, mkPyRepo, pyDriver, write } from './helpers.mjs';

after(cleanup);

const GOLD = path.join(GOLDEN_ROW, 'rtg-key-golden');

test('T-A2-11 the Python rtg-key/1 composer equals the F1 golden bytes; a mid-run edit of src/pkg/b.py yields no finish row and KEY_DRIFT, unedited keys equal the run list', () => {
  // parity with F1's golden manifest
  const input = readJson(path.join(GOLD, 'input.json'));
  const c = pyDriver({ op: 'compose', spine: input.spine, adapter: input.adapter });
  assert.equal(c.manifest, fs.readFileSync(path.join(GOLD, 'manifest.txt'), 'utf8'));
  assert.equal(c.key, fs.readFileSync(path.join(GOLD, 'key.txt'), 'utf8').trim());
  assert.equal(c.manifest, gateKeyAssemble(input.spine, input.adapter).manifest);

  // adversarial re-read: edit after keys.json and before the finish row
  const repo = mkPyRepo();
  const m = mkManifest(repo, { alwaysRun: [] });
  appendRow(repo, {
    schema: 'do-it-gate-result/1', type: 'run_start', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit',
    pid: process.pid, pid_start: null, clean: false, components: m.components,
  });
  const files = ['tests/test_t03.py', 'tests/test_t05.py', 'tests/test_t07.py'];
  const env = { ...process.env, DO_IT_GATE_DECIDE: JSON.stringify([process.execPath, REAL_DECIDE_BUNDLE, 'gate', 'decide']) };
  const sel = pyDriver({ op: 'select', manifest_file: m.manifestFile, repo: repo.dir, files, env, token: 'k' });
  assert.equal(sel.selection.status, 'ok');
  const runList = readJson(path.join(m.runDir, 'run-list.json'));
  assert.deepEqual(runList.files.slice().sort(), files);
  write(repo, 'src/pkg/b.py', fs.readFileSync(path.join(repo.dir, 'src/pkg/b.py'), 'utf8') + '\n# edited mid-run\n');
  const steps = [];
  for (const f of files) {
    const nodeid = f + '::test_x';
    steps.push({ start: nodeid });
    for (const when of ['setup', 'call', 'teardown']) steps.push({ nodeid, when, outcome: 'passed' });
  }
  const res = pyDriver({
    op: 'synth', manifest_file: m.manifestFile, repo: repo.dir, rootdir: repo.dir, token: 'k',
    ids: files.map((f) => f + '::test_x'), steps,
  });
  const fin = storeRows(repo).filter((r) => r.type === 'finish');
  assert.ok(!fin.some((r) => r.file === 'tests/test_t03.py'), 'the edited file gets no finish row');
  assert.deepEqual(fin.map((r) => r.file).sort(), ['tests/test_t05.py', 'tests/test_t07.py']);
  const report = readJson(path.join(m.runDir, 'runner-report.json'));
  assert.equal(report.reason, 'KEY_DRIFT');
  assert.ok(res.reasons.includes('KEY_DRIFT'));
  assert.ok(!res.reasons.includes('KEY_MISMATCH'), 'the composed key of every unedited file equals the decide key');
  const keyOf = (f) => runList.entries.find((e) => e.file === f).key;
  for (const r of fin) assert.equal(r.key, keyOf(r.file), r.file + ' key equals the run list');
  assert.ok(Array.isArray(res.own) && res.own.length === 3);
  for (const o of res.own) assert.equal(o.key, keyOf(o.file), 'independently composed key of ' + o.file + (o.file === 'tests/test_t03.py' ? ' (keys.json predates the edit)' : ''));
  console.log('T-A2-11 golden manifest bytes equal; t03 no finish row, reason ' + report.reason + '; t05 and t07 keys equal the run list');
});
