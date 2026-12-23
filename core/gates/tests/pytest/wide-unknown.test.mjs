import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { FAKE_DECIDE_CMD } from '../helpers.mjs';
import { cleanup, mkManifest, mkPyRepo, pyDriver, write } from './helpers.mjs';

after(cleanup);

test('T-A2-07 importlib marks t10 WIDE, a broken closure member makes its file unknown and it runs even when decide omitted it, a plain file is NARROW', () => {
  const repo = mkPyRepo();
  write(repo, 'src/pkg/broken.py', 'def broken(:\n    pass\n');
  write(repo, 'tests/test_uses_broken.py', 'from src.pkg import broken\n\n\ndef test_x():\n    assert broken\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'planted');
  const files = ['tests/test_t05.py', 'tests/test_t10.py', 'tests/test_uses_broken.py'];
  const m = mkManifest(repo, {});
  const run = path.join(m.runDir, 'fixed-run-list.json');
  // decide omits the file with the broken member: it lists only the plain file
  fs.writeFileSync(run, JSON.stringify({ schema: 'do-it-gate-run-list/1', run_id: m.runId, files: ['tests/test_t05.py'], entries: [] }));
  const res = pyDriver({
    op: 'select', manifest_file: m.manifestFile, repo: repo.dir, files, token: 'x',
    env: { ...process.env, DO_IT_GATE_DECIDE: FAKE_DECIDE_CMD, FAKE_DECIDE_MODE: 'fixed', FAKE_DECIDE_RUNLIST: run },
  });
  const by = Object.fromEntries(res.keys.files.map((f) => [f.file, f]));
  assert.equal(by['tests/test_t10.py'].class, 'WIDE', 't10 uses importlib.import_module');
  assert.equal(by['tests/test_t10.py'].unknown, false);
  assert.equal(by['tests/test_uses_broken.py'].unknown, true, 'a syntax error in a closure member means closure unknown');
  assert.equal(by['tests/test_t05.py'].class, 'NARROW');
  assert.equal(by['tests/test_t05.py'].unknown, false);
  assert.equal(res.selection.status, 'ok');
  assert.deepEqual(res.selection.run, ['tests/test_t05.py', 'tests/test_uses_broken.py'], 'the unknown file is in the final run list although decide omitted it');
  assert.ok(!res.selection.run.includes('tests/test_t10.py'), 'WIDE is a class, not a run-list entry: decide alone decides it');
  console.log('T-A2-07 t10 WIDE; broken-member file unknown and in the final run list; t05 NARROW');
});
