// CONTRACT §11 A32 (owner ruling 2026-12-18) on the real pytest through the real `gate run`.
// (b) A conftest.py fixture reads `Path(__file__).parent / 'data' / 'seed.json'`. That form resolves statically, so the
//     seed file is a CORE member and the leg is not WIDE:
//     - an unrelated edit keeps the NARROW test files reused (A33: the edited file is a claimed member, src/pkg/c.py of
//       tests/test_t09.py; a file no closure names reruns every NARROW file);
//     - the edited seed reruns the spec that uses it, and the gate FAILs.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { gitEnv, REPO_ROOT } from '../helpers.mjs';
import { cleanup, mkPyRepo, needReal, write } from './helpers.mjs';

after(cleanup);
const BIN = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');

function gateRun(repo, real) {
  const r = cp.spawnSync(process.execPath, [BIN, 'gate', 'run', '--scope', 'push', '--runner', 'pytest', '--json', '--', real.python, '-m', 'pytest', '-q', '-n', '2'], {
    cwd: repo.dir, env: { ...gitEnv(repo.home), PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8', timeout: 300000,
  });
  const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
  let out = null;
  try { out = JSON.parse(lines[lines.length - 1]); } catch { out = null; }
  return { code: r.status, out, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function finishesOf(repo, run) {
  assert.ok(run.out, 'gate run printed its JSON line: ' + run.stdout.slice(-600) + run.stderr.slice(-600));
  const f = path.join(repo.dir, '.git', 'do-it', 'gate-results', 'results.jsonl');
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === run.out.run_id);
}

const CONFTEST = 'import json\nfrom pathlib import Path\n\nimport pytest\n\n\n@pytest.fixture\ndef seed():\n'
  + '    return json.loads((Path(__file__).parent / "data" / "seed.json").read_text())\n';

test('T-A32-Rb [REAL] pytest: a conftest fixture reads Path(__file__).parent / "data" / "seed.json"; the leg stays NARROW (A34: an unrelated edit reruns every file), the edited seed reruns its spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  for (const [rel, text] of Object.entries({
    'tests/conftest.py': CONFTEST,
    'tests/data/seed.json': '{"v": 1}\n',
    'tests/test_seed.py': 'def test_seed(seed):\n    assert seed["v"] == 1\n',
  })) write(repo, rel, text);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'case');
  const r1 = gateRun(repo, real);
  assert.equal(r1.code, 0, r1.stdout.slice(-800) + r1.stderr.slice(-800));
  assert.equal((finishesOf(repo, r1).find((r) => r.file === 'tests/test_seed.py') || {}).result, 'PASS');
  // an unrelated edit: the leg is not WIDE (the seed spec stays NARROW); A34: every file reruns
  write(repo, 'src/pkg/c.py', fs.readFileSync(path.join(repo.dir, 'src/pkg/c.py'), 'utf8') + '\n# touched\n');
  repo.git('commit', '-q', '-am', 'unrelated');
  const r2 = gateRun(repo, real);
  t.diagnostic('T-A32-Rb unrelated edit: ' + (r2.out && r2.out.line));
  assert.equal(r2.code, 0);
  const seedRow = finishesOf(repo, r2).find((r) => r.file === 'tests/test_seed.py');
  assert.equal((seedRow || {}).result, 'PASS', 'A34: the seed spec reruns on any edit: ' + r2.out.line);
  assert.equal(seedRow.components.class, 'NARROW', 'the static conftest read keeps the leg NARROW');
  assert.equal(r2.out.reused, 0, 'A34: every file reruns: ' + r2.out.line);
  // the seed edit changes CORE: the spec reruns and FAILs
  write(repo, 'tests/data/seed.json', '{"v": 2}\n');
  repo.git('commit', '-q', '-am', 'edit the seed');
  const r3 = gateRun(repo, real);
  t.diagnostic('T-A32-Rb seed edit: ' + (r3.out && r3.out.line));
  const row = finishesOf(repo, r3).find((r) => r.file === 'tests/test_seed.py');
  assert.ok(row, 'the seed spec was not run (a stale PASS was reused): ' + r3.out.line);
  assert.equal(row.result, 'FAIL');
  assert.notEqual(r3.code, 0);
  assert.notEqual(r3.out.outcome, 'GATE_PASS_COMPOSED');
});
