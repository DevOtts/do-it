// CP-04 round 2 on installed jest through the real `gate run` and the real `gate decide` (CONTRACT §11 A31). R2-A2: a
// `setupFiles` module reads a tracked fixture into a global; the spec never names the fixture. R2-C3: dotenv's
// `config({ path })` reads a tracked env file through a path built at run time. Run 1 passes; the hidden file is edited
// to fail and committed; run 2 must run the spec now and report FAIL, never compose the old PASS.
// One repo per mechanism, so the leg-wide rerun of R2-A2 cannot turn R2-C3 green for the wrong reason.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, cleanup, gitEnv, needReal, tmpDir } from '../helpers.mjs';

after(cleanup);
const BIN = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');
const RQ = 'req' + 'uire';

function repoWith(real, files) {
  const dir = tmpDir('cp04r2-jest-');
  const home = tmpDir('cp04r2-jest-home-');
  const env = gitEnv(home);
  const git = (...a) => cp.execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  const all = { '.gitignore': '.do-it/\nnode_modules\n', 'package.json': JSON.stringify({ name: 'cp04r2-fixture', private: true }) + '\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  fs.symlinkSync(real.nodeModules, path.join(dir, 'node_modules'));
  return { dir, env, git, store: path.join(dir, '.git', 'do-it', 'gate-results', 'results.jsonl') };
}

function gateRun(repo, real) {
  const r = cp.spawnSync(process.execPath, [BIN, 'gate', 'run', '--scope', 'push', '--runner', 'jest', '--json', '--', real.bin, '--ci', '--runInBand'], {
    cwd: repo.dir, env: repo.env, encoding: 'utf8', timeout: 300000,
  });
  const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
  let out = null;
  try { out = JSON.parse(lines[lines.length - 1]); } catch { out = null; }
  return { code: r.status, out, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function finishesOf(repo, runId) {
  return fs.readFileSync(repo.store, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === runId);
}

function scenario(real, files, edits, o) {
  const repo = repoWith(real, files);
  const r1 = gateRun(repo, real);
  const between = o && o.between ? gateRun(repo, real) : null;
  for (const [rel, text] of Object.entries(edits)) fs.writeFileSync(path.join(repo.dir, rel), text);
  repo.git('commit', '-q', '-am', 'edit the hidden file');
  const r2 = gateRun(repo, real);
  return { r1, between, r2, f1: r1.out ? finishesOf(repo, r1.out.run_id) : [], f2: r2.out ? finishesOf(repo, r2.out.run_id) : [] };
}

function check(t, id, s, spec, o) {
  assert.equal(s.r1.code, 0, s.r1.stdout + s.r1.stderr.slice(-1500));
  assert.equal((s.f1.find((r) => r.file === spec) || {}).result, 'PASS', 'run 1 passed');
  if (s.between) {
    t.diagnostic(id + ' no-edit run: ' + (s.between.out && s.between.out.line));
    assert.equal(s.between.out.outcome, 'GATE_PASS_COMPOSED', 'a no-edit run reuses: ' + s.between.out.line);
    assert.match(s.between.out.line, / 0 ran now/);
  }
  t.diagnostic(id + ' run 2: ' + (s.r2.out && s.r2.out.line));
  const row = s.f2.find((r) => r.file === spec);
  assert.ok(row, id + ' was not run in run 2 (a stale PASS was reused): ' + (s.r2.out && s.r2.out.line));
  assert.equal(row.result, 'FAIL');
  assert.notEqual(s.r2.code, 0);
  assert.notEqual(s.r2.out.outcome, 'GATE_PASS_COMPOSED');
  // A34: any edit reruns every spec (the static control included)
  if (o && o.reused) assert.equal(s.r2.out.reused, 0, 'A34: the static control reruns too: ' + s.r2.out.line);
}

test('T-CP04R2-A2 [REAL] jest: a setupFiles module reads a tracked fixture with readFileSync; the edited fixture reruns the spec and the gate FAILs (never COMPOSED PASS)', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = scenario(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'], setupFiles: ['<rootDir>/test/seed.setup.js'] };\n",
    'test/seed.setup.js': `const fs = ${RQ}('fs');\nconst path = ${RQ}('path');\nglobal.SEED = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'seed.json'), 'utf8'));\n`,
    'test/fixtures/seed.json': '{"v": 1}\n',
    'src/j1.spec.js': "test('j1', () => { expect(global.SEED.v).toBe(1); });\n",
    'src/static.spec.js': "test('static', () => { expect(1).toBe(1); });\n",
  }, { 'test/fixtures/seed.json': '{"v": 2}\n' }, { between: true });
  check(t, 'T-CP04R2-A2', s, 'src/j1.spec.js');
});

function hasDotenv(real) {
  try { fs.statSync(path.join(real.nodeModules, 'dotenv', 'package.json')); return true; } catch { return false; }
}

test('T-CP04R2-C3 [REAL] jest: dotenv config({ path }) on a tracked env file whose path is built (no literal names it); the edited env file reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  if (!hasDotenv(real)) {
    const msg = 'IMPLEMENTED-NOT-VERIFIED: dotenv is not installed next to DO_IT_REAL_JEST';
    process.stdout.write(msg + '\n');
    t.skip(msg);
    return;
  }
  const spec = `const path = ${RQ}('path');\n${RQ}('dotenv').config({ path: path.join(__dirname, 'cfg' + '.env'), quiet: true });\n`
    + "test('d1', () => { expect(process.env.CP04R2_D1).toBe('1'); });\n";
  for (const tok of ['readFile', 'fs', 'fixtures', 'cfg.env']) assert.ok(!spec.includes(tok), 'the spec holds no other trigger: ' + tok);
  const s = scenario(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
    'src/cfg.env': 'CP04R2_D1=1\n',
    'src/d1.spec.js': spec,
    'src/static.spec.js': "test('static', () => { expect(1).toBe(1); });\n",
    // A33: this spec names the env file by a literal and so claims it: d1 must rerun through its own key
    'src/claim.spec.js': "const P = 'src/cfg.env';\ntest('claim', () => { expect(P.length).toBeGreaterThan(0); });\n",
  }, { 'src/cfg.env': 'CP04R2_D1=2\n' });
  check(t, 'T-CP04R2-C3', s, 'src/d1.spec.js', { reused: true });
});
