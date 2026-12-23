// CONTRACT §11 A33 on installed vitest through the real `gate run` and `gate decide`: the unclaimed-files digest.
// Round 3 (CP-04 r3) repros, each: run 1 PASS; a no-edit run reuses every file; the `.env.test` file is edited to fail
// and committed; run 2 must run the spec and report FAIL, never compose the old PASS.
// - R3-D: the vitest config sets `test.env: loadEnv('test', process.cwd(), '')`.
// - R3-E2: the spec reads `import.meta.env.VITE_A33` (vite loads `.env.test` in test mode), no config code.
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

function scenario(real, files, edits, prepare) {
  const repo = mkVtRepo({ real });
  for (const [rel, text] of Object.entries(files)) write(repo, rel, text);
  if (prepare) prepare(repo);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'case');
  const r1 = gateRun(repo);
  const between = gateRun(repo);
  for (const [rel, text] of Object.entries(edits)) write(repo, rel, text);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'edit the hidden file');
  const r2 = gateRun(repo);
  return { repo, r1, between, r2, f1: r1.out ? finishesOf(repo, r1.out.run_id) : [], f2: r2.out ? finishesOf(repo, r2.out.run_id) : [] };
}

function check(t, id, s, spec) {
  assert.equal(s.r1.code, 0, s.r1.stdout + s.r1.stderr.slice(-1500));
  assert.equal((s.f1.find((r) => r.file === spec) || {}).result, 'PASS', id + ': run 1 passed');
  t.diagnostic(id + ' no-edit run: ' + (s.between.out && s.between.out.line));
  assert.equal(s.between.out.outcome, 'GATE_PASS_COMPOSED', 'a no-edit run reuses: ' + s.between.out.line);
  assert.match(s.between.out.line, / 0 ran now/);
  t.diagnostic(id + ' run 2: ' + (s.r2.out && s.r2.out.line));
  const row = s.f2.find((r) => r.file === spec);
  assert.ok(row, id + ': the spec was not run in run 2 (a stale PASS was reused): ' + (s.r2.out && s.r2.out.line));
  assert.equal(row.result, 'FAIL');
  assert.notEqual(s.r2.code, 0);
  assert.notEqual(s.r2.out.outcome, 'GATE_PASS_COMPOSED');
}

test('T-A33-R3D [REAL] vitest (R3-D): the config sets test.env from loadEnv; the edited .env.test reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = scenario(real, {
    '.env.test': 'A33_D=1\n',
    'test/env-d.test.ts': "import { expect, test } from 'vitest';\n\ntest('d', () => {\n  expect(process.env.A33_D).toBe('1');\n});\n",
  }, { '.env.test': 'A33_D=2\n' }, (repo) => {
    const f = path.join(repo.dir, 'vitest.config.ts');
    const cfg = fs.readFileSync(f, 'utf8');
    assert.ok(cfg.includes("import { defineConfig } from 'vitest/config';") && cfg.includes("environment: 'node',"));
    fs.writeFileSync(f, cfg.replace("import { defineConfig } from 'vitest/config';", "import { loadEnv } from 'vite';\nimport { defineConfig } from 'vitest/config';")
      .replace("environment: 'node',", "environment: 'node',\n    env: loadEnv('test', process.cwd(), ''),"));
  });
  check(t, 'T-A33-R3D', s, 'test/env-d.test.ts');
});

test('T-A33-R3E2 [REAL] vitest (R3-E2): the spec reads import.meta.env.VITE_A33 from a tracked .env.test, no config code; the edited file reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = scenario(real, {
    '.env.test': 'VITE_A33=1\n',
    'test/env-e2.test.ts': "import { expect, test } from 'vitest';\n\ntest('e2', () => {\n  expect(import.meta.env.VITE_A33).toBe('1');\n});\n",
  }, { '.env.test': 'VITE_A33=2\n' });
  check(t, 'T-A33-R3E2', s, 'test/env-e2.test.ts');
});

test('T-A33-V1 [REAL] vitest: the first run\'s rows are reused by the next run (A34: no re-key needed); an edit then reuses no file', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  write(repo, 'README.md', 'one\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'readme');
  const r1 = gateRun(repo);
  assert.equal(r1.code, 0, r1.stdout + r1.stderr.slice(-1500));
  const r2 = gateRun(repo);
  t.diagnostic('T-A33-V1 no-edit run: ' + r2.out.line);
  assert.match(r2.out.line, / 0 ran now/);
  write(repo, 'README.md', 'two\n');
  repo.git('commit', '-q', '-am', 'edit');
  const r3 = gateRun(repo);
  t.diagnostic('T-A33-V1 README edit: ' + r3.out.line);
  assert.equal(r3.code, 0);
  // only the WIDE file may be reused by its tree key, and the tree moved too
  assert.equal(r3.out.reused, 0, r3.out.line);
  const r4 = gateRun(repo);
  t.diagnostic('T-A33-V1 second no-edit run: ' + r4.out.line);
  assert.match(r4.out.line, / 0 ran now/);
});

test('T-A33-V2 [REAL] vitest: a member named only by a literal, which the spine classes as wide, is WIDE for the reporter too; a no-edit run reuses every file and reports no missing result', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  write(repo, 'src/registry.ts', "export const HOW = 'read' + 'er';\n// readFileSync\n");
  write(repo, 'test/lit.test.ts', "import { expect, test } from 'vitest';\n\nconst where = 'src/registry.ts';\n\ntest('lit', () => {\n  expect(where).toContain('registry');\n});\n");
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'case');
  const r1 = gateRun(repo);
  assert.equal(r1.code, 0, r1.stdout + r1.stderr.slice(-1500));
  const r2 = gateRun(repo);
  t.diagnostic('T-A33-V2 no-edit run: ' + r2.out.line);
  assert.equal(r2.code, 0, r2.out.line);
  assert.match(r2.out.line, / 0 ran now/);
});
