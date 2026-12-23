// CP-04 round 2 on installed vitest through the real `gate run` (CONTRACT §11 A31). R2-A3: a `setupFiles` module reads
// a tracked fixture with readFileSync. R2-B1: a `toMatchSnapshot` spec whose `__snapshots__/*.snap` is edited. R2-B2: a
// `toMatchFileSnapshot` target edited. R2-C2: `node:sqlite` opens a tracked database through a built path. Run 1 passes;
// the hidden file is edited to fail and committed; run 2 must run the spec now and report FAIL, never compose the old
// PASS. R2-A3 has its own repo (it reruns the whole leg); the per-file cases share one with the fixture's static specs
// as the reused control.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, gitEnv } from '../helpers.mjs';
import { cleanup, mkVtRepo, needReal, write } from './helpers.mjs';

after(cleanup);
const BUNDLE = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');

function gateRun(repo) {
  const r = cp.spawnSync(process.execPath, [BUNDLE, 'gate', 'run', '--scope', 'edit', '--runner', 'vitest', '--json'], {
    cwd: repo.dir, env: { ...gitEnv(repo.home), FIXTURE_VITE_CACHE: repo.cache }, encoding: 'utf8', timeout: 300000,
  });
  let out = null;
  try { out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch { out = null; }
  return { code: r.status, out, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function finishesOf(repo, runId) {
  const f = path.join(repo.dir, '.git', 'do-it', 'gate-results', 'results.jsonl');
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === runId);
}

function scenario(real, files, edits, o) {
  const repo = mkVtRepo({ real });
  for (const [rel, text] of Object.entries(files)) write(repo, rel, text);
  if (o && o.prepare) o.prepare(repo);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'case');
  const r1 = gateRun(repo);
  const between = o && o.between ? gateRun(repo) : null;
  for (const [rel, text] of Object.entries(edits)) write(repo, rel, text);
  if (o && o.edit) o.edit(repo);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'edit the hidden file');
  const r2 = gateRun(repo);
  return { repo, r1, between, r2, f1: r1.out ? finishesOf(repo, r1.out.run_id) : [], f2: r2.out ? finishesOf(repo, r2.out.run_id) : [] };
}

function check(t, id, s, spec, o) {
  assert.equal(s.r1.code, 0, s.r1.stdout + s.r1.stderr.slice(-1500));
  assert.equal((s.f1.find((r) => r.file === spec) || {}).result, 'PASS', id + ': run 1 passed');
  if (s.between) {
    t.diagnostic(id + ' no-edit run: ' + (s.between.out && s.between.out.line));
    assert.equal(s.between.out.outcome, 'GATE_PASS_COMPOSED', 'a no-edit run reuses: ' + s.between.out.line);
    assert.match(s.between.out.line, / 0 ran now/);
  }
  t.diagnostic(id + ' run 2: ' + (s.r2.out && s.r2.out.line));
  const row = s.f2.find((r) => r.file === spec);
  assert.ok(row, id + ': the spec was not run in run 2 (a stale PASS was reused): ' + (s.r2.out && s.r2.out.line));
  assert.equal(row.result, 'FAIL');
  assert.notEqual(s.r2.code, 0);
  assert.notEqual(s.r2.out.outcome, 'GATE_PASS_COMPOSED');
  // A34: any edit reruns every file (the static specs included)
  if (o && o.reused) assert.equal(s.r2.out.reused, 0, 'A34: the static specs rerun too: ' + s.r2.out.line);
}

test('T-CP04R2-A3 [REAL] vitest: a setupFiles module reads a tracked fixture with readFileSync; the edited fixture reruns the spec and the gate FAILs (never COMPOSED PASS)', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = scenario(real, {
    'seed.setup.ts': "import fs from 'node:fs';\nimport path from 'node:path';\n\n(globalThis as any).SEED = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'fx', 'seed.json'), 'utf8'));\n",
    'fx/seed.json': '{"v": 1}\n',
    'test/v1.test.ts': "import { expect, test } from 'vitest';\n\ntest('v1', () => {\n  expect((globalThis as any).SEED.v).toBe(1);\n});\n",
  }, { 'fx/seed.json': '{"v": 2}\n' }, {
    between: true,
    prepare: (repo) => {
      const f = path.join(repo.dir, 'vitest.config.ts');
      const cfg = fs.readFileSync(f, 'utf8');
      assert.ok(cfg.includes("setupFiles: ['./slow.setup.ts']"));
      fs.writeFileSync(f, cfg.replace("setupFiles: ['./slow.setup.ts']", "setupFiles: ['./slow.setup.ts', './seed.setup.ts']"));
    },
  });
  check(t, 'T-CP04R2-A3', s, 'test/v1.test.ts');
});

const SNAP = (v) => '// Vitest Snapshot v1, https://vitest.dev/guide/snapshot.html\n\nexports[`snap 1`] = `' + v + '`;\n';
const SQLITE_SPEC = "import { expect, test } from 'vitest';\nimport { DatabaseSync } from 'node:sqlite';\nimport path from 'node:path';\n\n"
  + "const db = new DatabaseSync(path.join(process.cwd(), 'fx' + '.db'));\n\n"
  + "test('v4', () => {\n  expect((db.prepare('select v from t').get() as any).v).toBe(1);\n});\n";

function sqlite(file, stmt) {
  cp.execFileSync(process.execPath, ['--no-warnings', '-e', "const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(process.argv[1]); d.exec(process.argv[2]); d.close();", file, stmt]);
}

let perFile = null;
function perFileScenario(real) {
  if (perFile) return perFile;
  perFile = scenario(real, {
    'test/v2.test.ts': "import { expect, test } from 'vitest';\n\ntest('snap', () => {\n  expect(1).toMatchSnapshot();\n});\n",
    'test/__snapshots__/v2.test.ts.snap': SNAP(1),
    'test/v3.test.ts': "import { expect, test } from 'vitest';\n\ntest('file snap', async () => {\n  await expect('v=1\\n').toMatchFileSnapshot('./__file__/v3.txt');\n});\n",
    'test/__file__/v3.txt': 'v=1\n',
    'test/v4.test.ts': SQLITE_SPEC,
    // A33: claims the three edited files, so v2, v3 and v4 must rerun through their own keys
    'test/claim.test.ts': "import { expect, test } from 'vitest';\n\nconst claimed = ['test/__snapshots__/v2.test.ts.snap', 'test/__file__/v3.txt', 'fx.db'];\ntest('claim', () => {\n  expect(claimed.length).toBe(3);\n});\n",
  }, {
    'test/__snapshots__/v2.test.ts.snap': SNAP(2),
    'test/__file__/v3.txt': 'v=2\n',
  }, {
    prepare: (repo) => sqlite(path.join(repo.dir, 'fx.db'), 'create table t(v integer); insert into t values (1);'),
    edit: (repo) => sqlite(path.join(repo.dir, 'fx.db'), 'update t set v = 2;'),
  });
  return perFile;
}

test('T-CP04R2-B1 [REAL] vitest: the toMatchSnapshot .snap file is edited; run 2 reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  check(t, 'T-CP04R2-B1', perFileScenario(real), 'test/v2.test.ts', { reused: true });
});

test('T-CP04R2-B2 [REAL] vitest: a literal toMatchFileSnapshot target is edited; run 2 reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  check(t, 'T-CP04R2-B2', perFileScenario(real), 'test/v3.test.ts', { reused: true });
});

test('T-CP04R2-C2 [REAL] vitest: node:sqlite opens a tracked database through a built path; the edited database reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  for (const tok of ['readFile', "'fs'", 'fixtures', 'fx.db']) assert.ok(!SQLITE_SPEC.includes(tok), 'the spec holds no other trigger: ' + tok);
  check(t, 'T-CP04R2-C2', perFileScenario(real), 'test/v4.test.ts', { reused: true });
});
