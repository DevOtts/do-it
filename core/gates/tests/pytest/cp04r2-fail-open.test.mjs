// CP-04 round 2 on the real pytest through the real `gate run` (CONTRACT §11 A31). Each case hid a file the spec depends
// on: a read inside a conftest.py fixture (R2-A1), a helper module imported only by conftest.py (R2-A4), and reads
// through an API the lists did not know or a path built from a tracked directory's name (R2-C). Run 1 passes; the hidden
// file is edited to fail and committed; run 2 must run the spec now and report FAIL, never compose the old PASS.
// One repo per mechanism, so a leg-wide rerun in one case cannot turn another case green for the wrong reason.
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

function finishesOf(repo, runId) {
  const f = path.join(repo.dir, '.git', 'do-it', 'gate-results', 'results.jsonl');
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === runId);
}

// files: the case's files; edits: the files rewritten between run 1 and run 2. `between` (leg-wide cases): a no-edit run
// between them must compose with every file reused, so run 2's rerun is caused by the edit, not by a disabled reuse.
function scenario(real, files, edits, o) {
  const repo = mkPyRepo();
  for (const [rel, text] of Object.entries(files)) write(repo, rel, text);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'case');
  const r1 = gateRun(repo, real);
  const between = o && o.between ? gateRun(repo, real) : null;
  for (const [rel, text] of Object.entries(edits)) write(repo, rel, text);
  repo.git('commit', '-q', '-am', 'edit the hidden file');
  const r2 = gateRun(repo, real);
  return { repo, r1, between, r2, f1: r1.out ? finishesOf(repo, r1.out.run_id) : [], f2: r2.out ? finishesOf(repo, r2.out.run_id) : [] };
}

function check(t, id, s, specs, o) {
  assert.equal(s.r1.code, 0, s.r1.stdout.slice(-800) + s.r1.stderr.slice(-800));
  for (const f of specs) assert.equal((s.f1.find((r) => r.file === f) || {}).result, 'PASS', id + ': run 1 passed ' + f);
  if (s.between) {
    t.diagnostic(id + ' no-edit run: ' + (s.between.out && s.between.out.line));
    assert.equal(s.between.code, 0);
    assert.equal(s.between.out.outcome, 'GATE_PASS_COMPOSED', 'a no-edit run reuses: ' + s.between.out.line);
    assert.match(s.between.out.line, / 0 ran now/);
  }
  t.diagnostic(id + ' run 2: ' + (s.r2.out && s.r2.out.line));
  for (const f of specs) {
    const row = s.f2.find((r) => r.file === f);
    assert.ok(row, id + ': ' + f + ' was not run in run 2 (a stale PASS was reused): ' + (s.r2.out && s.r2.out.line));
    assert.equal(row.result, 'FAIL');
  }
  assert.notEqual(s.r2.code, 0);
  assert.notEqual(s.r2.out.outcome, 'GATE_PASS_COMPOSED');
  // A34: any edit reruns every file
  if (o && o.reused) assert.equal(s.r2.out.reused, 0, id + ': A34: every file reruns: ' + s.r2.out.line);
}

const CONFTEST_READ = 'import json\nimport os\n\nimport pytest\n\nHERE = os.path.dirname(os.path.abspath(__file__))\n\n\n'
  + '@pytest.fixture\ndef seed():\n    with open(os.path.join(HERE, "data", "seed.json")) as fh:\n        return json.load(fh)\n';

test('T-CP04R2-A1 [REAL] pytest: a conftest.py fixture reads a tracked data file; the edited file reruns the spec and the gate FAILs (never COMPOSED PASS)', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = scenario(real, {
    'tests/conftest.py': CONFTEST_READ,
    'tests/data/seed.json': '{"v": 1}\n',
    'tests/test_p1.py': 'def test_seed(seed):\n    assert seed["v"] == 1\n',
  }, { 'tests/data/seed.json': '{"v": 2}\n' }, { between: true });
  check(t, 'T-CP04R2-A1', s, ['tests/test_p1.py']);
});

test('T-CP04R2-A4 [REAL] pytest: a helper module imported only by conftest.py (no read API anywhere); the edited helper reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  // a bare import: pytest puts the conftest's own directory (no __init__.py) on the import path
  const conftest = 'import cp04r2_seedhelper\nimport pytest\n\n\n@pytest.fixture\ndef seedv():\n    return cp04r2_seedhelper.V\n';
  const s = scenario(real, {
    'tests/conftest.py': conftest,
    'tests/cp04r2_seedhelper.py': 'V = 1\n',
    'tests/test_c1.py': 'def test_c1(seedv):\n    assert seedv == 1\n',
  }, { 'tests/cp04r2_seedhelper.py': 'V = 2\n' }, { between: true });
  for (const tok of ['open(', 'Path(', 'read', 'json', 'os.']) assert.ok(!conftest.includes(tok), 'the conftest holds no read token: ' + tok);
  check(t, 'T-CP04R2-A4', s, ['tests/test_c1.py']);
});

const XML_SPEC = 'import os\nimport xml.etree.ElementTree as ET\n\nHERE = os.path.dirname(os.path.abspath(__file__))\n\n\n'
  + 'def test_xml():\n    assert ET.parse(os.path.join(HERE, "a" + ".xml")).getroot().attrib["v"] == "1"\n';
const FILEIO_SPEC = 'import io\nimport os\n\nHERE = os.path.dirname(os.path.abspath(__file__))\n\n\n'
  + 'def test_fileio():\n    with io.FileIO(os.path.join(HERE, "fixtures", "n" + ".txt")) as fh:\n        assert fh.read().strip() == b"1"\n';

test('T-CP04R2-C5 [REAL] pytest: xml.etree.ElementTree.parse on a tracked file (the read API token) and io.FileIO on a path built from a tracked directory\'s name (the literal rule); both edited files rerun their specs and FAIL', (t) => {
  const real = needReal(t);
  if (!real) return;
  for (const tok of ['open(', 'Path(', 'fixtures']) assert.ok(!XML_SPEC.includes(tok), 'the xml spec holds no other trigger: ' + tok);
  for (const tok of ['open(', 'Path(', 'read_', 'ElementTree']) assert.ok(!FILEIO_SPEC.includes(tok), 'the FileIO spec holds no listed read API: ' + tok);
  const s = scenario(real, {
    'tests/test_xml.py': XML_SPEC,
    'tests/a.xml': '<r v="1"/>\n',
    'tests/test_fileio.py': FILEIO_SPEC,
    'tests/fixtures/n.txt': '1\n',
    // A33: claims the two edited files, so the two specs must rerun through their own keys
    'tests/test_claim.py': 'CLAIMED = ("tests/a.xml", "tests/fixtures/n.txt")\n\n\ndef test_claim():\n    assert CLAIMED\n',
  }, { 'tests/a.xml': '<r v="2"/>\n', 'tests/fixtures/n.txt': '2\n' });
  check(t, 'T-CP04R2-C5', s, ['tests/test_xml.py', 'tests/test_fileio.py'], { reused: true });
});
