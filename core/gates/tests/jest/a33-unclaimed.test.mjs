// CONTRACT §11 A33 on installed jest through the real `gate run` and `gate decide`: the unclaimed-files digest.
// Round 3 (CP-04 r3) repros, each: run 1 PASS; a no-edit run reuses every spec; the hidden file is edited to fail and
// committed; run 2 must run the spec and report FAIL, never compose the old PASS.
// - X3 (R3-B): `setupFiles: ['dotenv/config']` with DOTENV_CONFIG_PATH=config/test.env.
// - R3-E1: `jest.config.json` with `setupFiles: ["dotenv/config"]` and a tracked `.env`.
// - R3-E3: a root `jest.base.js` spread into the config (Y4), and a `config/jest.base.js` re-exported (X5), whose
//   `setupFiles` are `<rootDir>/…`.
// Then the precision cases (A34: no claim set): (a) a helper's edit reruns every spec, (b) a README edit reruns the leg,
// (c) with `gates.inert: ["**/*.md"]` the README edit keeps reuse, (d) an unchanged tree reuses everything.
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
  const dir = tmpDir('a33-jest-');
  const home = tmpDir('a33-jest-home-');
  const env = gitEnv(home);
  const git = (...a) => cp.execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  const all = { '.gitignore': '.do-it/\nnode_modules\n', 'package.json': JSON.stringify({ name: 'a33-fixture', private: true }) + '\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  fs.symlinkSync(real.nodeModules, path.join(dir, 'node_modules'));
  return { dir, env, git, store: path.join(dir, '.git', 'do-it', 'gate-results', 'results.jsonl') };
}

function gateRun(repo, real, extraEnv) {
  const r = cp.spawnSync(process.execPath, [BIN, 'gate', 'run', '--scope', 'push', '--runner', 'jest', '--json', '--', real.bin, '--ci', '--runInBand'], {
    cwd: repo.dir, env: { ...repo.env, ...(extraEnv || {}) }, encoding: 'utf8', timeout: 300000,
  });
  const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
  let out = null;
  try { out = JSON.parse(lines[lines.length - 1]); } catch { out = null; }
  return { code: r.status, out, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function finishesOf(repo, run) {
  assert.ok(run.out, 'gate run printed its JSON line: ' + run.stdout.slice(-600) + run.stderr.slice(-600));
  return fs.readFileSync(repo.store, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === run.out.run_id);
}

const rowOf = (fin, f) => fin.find((r) => r.file === f);

// run 1, a no-edit run, then each edit (committed) followed by a run. => {repo, runs: [{run, finishes}]}
function steps(real, files, edits, o) {
  const repo = repoWith(real, files);
  if (o && o.settings) {
    fs.mkdirSync(path.join(repo.dir, '.do-it'), { recursive: true });
    fs.writeFileSync(path.join(repo.dir, '.do-it', 'settings.json'), JSON.stringify(o.settings) + '\n');
  }
  const env = (o && o.env) || {};
  const runs = [];
  const go = () => { const r = gateRun(repo, real, env); runs.push({ run: r, finishes: finishesOf(repo, r) }); };
  go();
  go();
  for (const e of edits) {
    for (const [rel, text] of Object.entries(e)) {
      fs.mkdirSync(path.dirname(path.join(repo.dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(repo.dir, rel), text);
    }
    // a new file stays untracked (`-a`); an edit of only such files still commits
    repo.git('commit', '-q', '--allow-empty', '-am', 'edit');
    go();
  }
  return { repo, runs };
}

function firstPassAndReuse(t, id, s, specs) {
  const [r1, between] = s.runs;
  assert.equal(r1.run.code, 0, r1.run.stdout.slice(-800) + r1.run.stderr.slice(-800));
  for (const f of specs) assert.equal((rowOf(r1.finishes, f) || {}).result, 'PASS', id + ': run 1 passed ' + f);
  t.diagnostic(id + ' no-edit run: ' + between.run.out.line);
  assert.equal(between.run.code, 0);
  assert.equal(between.run.out.outcome, 'GATE_PASS_COMPOSED', '(d) an unchanged tree reuses every spec: ' + between.run.out.line);
  assert.match(between.run.out.line, / 0 ran now/);
}

function rerunFails(t, id, step, spec) {
  t.diagnostic(id + ' run 2: ' + step.run.out.line);
  const row = rowOf(step.finishes, spec);
  assert.ok(row, spec + ' was not run (a stale PASS was reused): ' + step.run.out.line);
  assert.equal(row.result, 'FAIL');
  assert.notEqual(step.run.code, 0);
  assert.notEqual(step.run.out.outcome, 'GATE_PASS_COMPOSED');
}

function hasDotenv(t, real) {
  try { fs.statSync(path.join(real.nodeModules, 'dotenv', 'package.json')); return true; } catch { /* missing */ }
  const msg = 'IMPLEMENTED-NOT-VERIFIED: dotenv is not installed next to DO_IT_REAL_JEST';
  process.stdout.write(msg + '\n');
  t.skip(msg);
  return false;
}

test('T-A33-X3 [REAL] jest (R3-B): `dotenv/config` reads DOTENV_CONFIG_PATH=config/test.env; the edited env file reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real || !hasDotenv(t, real)) return;
  const s = steps(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'], setupFiles: ['dotenv/config'] };\n",
    'config/test.env': 'A33_X3=1\n',
    'src/x3.spec.js': "test('x3', () => { expect(process.env.A33_X3).toBe('1'); });\n",
  }, [{ 'config/test.env': 'A33_X3=2\n' }], { env: { DOTENV_CONFIG_PATH: 'config/test.env' } });
  firstPassAndReuse(t, 'T-A33-X3', s, ['src/x3.spec.js']);
  rerunFails(t, 'T-A33-X3', s.runs[2], 'src/x3.spec.js');
});

test('T-A33-E1 [REAL] jest (R3-E1): jest.config.json with setupFiles ["dotenv/config"]; the edited .env reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real || !hasDotenv(t, real)) return;
  const s = steps(real, {
    'jest.config.json': JSON.stringify({ testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'], setupFiles: ['dotenv/config'] }) + '\n',
    '.env': 'A33_E1=1\n',
    'src/e1.spec.js': "test('e1', () => { expect(process.env.A33_E1).toBe('1'); });\n",
  }, [{ '.env': 'A33_E1=2\n' }]);
  firstPassAndReuse(t, 'T-A33-E1', s, ['src/e1.spec.js']);
  rerunFails(t, 'T-A33-E1', s.runs[2], 'src/e1.spec.js');
});

const SETUP = 'global.A33_V = 1;\n';
const SPEC = "test('e3', () => { expect(global.A33_V).toBe(1); });\n";

test('T-A33-E3a [REAL] jest (R3-E3, Y4): a root jest.base.js spread into the config names `<rootDir>/test/setup.js`; the edited setup reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = steps(real, {
    'jest.base.js': "module.exports = { testEnvironment: 'node', setupFiles: ['<rootDir>/test/setup.js'] };\n",
    'jest.config.js': `const base = ${RQ}('./jest.base');\nmodule.exports = { ...base, testMatch: ['<rootDir>/src/**/*.spec.js'] };\n`,
    'test/setup.js': SETUP,
    'src/e3.spec.js': SPEC,
  }, [{ 'test/setup.js': 'global.A33_V = 2;\n' }]);
  firstPassAndReuse(t, 'T-A33-E3a', s, ['src/e3.spec.js']);
  rerunFails(t, 'T-A33-E3a', s.runs[2], 'src/e3.spec.js');
});

test('T-A33-E3b [REAL] jest (R3-E3, X5): config/jest.base.js re-exported by the config names `<rootDir>/test/setup.js`; the edited setup reruns the spec and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = steps(real, {
    'config/jest.base.js': "const path = require('path');\nmodule.exports = { rootDir: path.join(__dirname, '..'), testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'], setupFiles: ['<rootDir>/test/setup.js'] };\n",
    'jest.config.js': `module.exports = ${RQ}('./config/jest.base');\n`,
    'test/setup.js': SETUP,
    'src/e3.spec.js': SPEC,
  }, [{ 'test/setup.js': 'global.A33_V = 2;\n' }]);
  firstPassAndReuse(t, 'T-A33-E3b', s, ['src/e3.spec.js']);
  rerunFails(t, 'T-A33-E3b', s.runs[2], 'src/e3.spec.js');
});

const PRECISION = {
  'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
  'src/h.js': 'module.exports = 1;\n',
  'src/k.js': 'module.exports = 1;\n',
  'src/a.spec.js': `const h = ${RQ}('./h');\ntest('a', () => { expect(h).toBe(1); });\n`,
  'src/b.spec.js': `const k = ${RQ}('./k');\ntest('b', () => { expect(k).toBe(1); });\n`,
  'src/c.spec.js': "test('c', () => { expect(1).toBe(1); });\n",
  'README.md': 'one\n',
};

test('T-A33-a/b/d [REAL] jest: an unchanged tree reuses every spec; A34: a helper edit and a README edit each rerun every spec', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = steps(real, PRECISION, [{ 'src/h.js': 'module.exports = 1; // touched\n' }, { 'README.md': 'two\n' }]);
  firstPassAndReuse(t, 'T-A33-d', s, ['src/a.spec.js', 'src/b.spec.js', 'src/c.spec.js']);
  const helper = s.runs[2];
  t.diagnostic('T-A33-a helper edit: ' + helper.run.out.line);
  assert.equal(helper.run.code, 0);
  // A34 (was: a reran, b and c reused, reused 2): the helper edit moves the whole-tree digest on every key
  for (const f of ['src/a.spec.js', 'src/b.spec.js', 'src/c.spec.js']) assert.equal((rowOf(helper.finishes, f) || {}).result, 'PASS', f + ' reran');
  assert.equal(helper.run.out.reused, 0);
  const readme = s.runs[3];
  t.diagnostic('T-A33-b README edit: ' + readme.run.out.line);
  assert.equal(readme.run.code, 0);
  assert.equal(readme.run.out.reused, 0, 'an unclaimed edit reruns every NARROW spec: ' + readme.run.out.line);
  for (const f of ['src/a.spec.js', 'src/b.spec.js', 'src/c.spec.js']) assert.equal((rowOf(readme.finishes, f) || {}).result, 'PASS', f + ' reran');
});

test('T-A33-c [REAL] jest: with gates.inert ["**/*.md"] in the project settings, a README edit keeps every spec reused, and a non-inert unclaimed edit still reruns the leg', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = steps(real, { ...PRECISION, 'data/seed.txt': 'one\n' }, [{ 'README.md': 'two\n' }, { 'data/seed.txt': 'two\n' }], { settings: { version: 1, gates: { inert: ['**/*.md'] } } });
  firstPassAndReuse(t, 'T-A33-c', s, ['src/a.spec.js', 'src/b.spec.js', 'src/c.spec.js']);
  assert.ok((s.runs[0].run.out.warnings || []).some((w) => w.startsWith('gates.inert: 1 pattern')), 'the inert declaration is named on the run: ' + JSON.stringify(s.runs[0].run.out.warnings));
  const readme = s.runs[2];
  t.diagnostic('T-A33-c inert README edit: ' + readme.run.out.line);
  assert.equal(readme.run.code, 0);
  assert.equal(readme.run.out.outcome, 'GATE_PASS_COMPOSED');
  assert.match(readme.run.out.line, / 0 ran now/);
  const data = s.runs[3];
  t.diagnostic('T-A33-c non-inert edit: ' + data.run.out.line);
  assert.equal(data.run.out.reused, 0, 'a non-inert unclaimed edit reruns every spec: ' + data.run.out.line);
});

test('T-A33-e [REAL] jest: a write under `.do-it/` between two runs keeps full reuse; an edit to a normal unclaimed file still reruns the leg', (t) => {
  const real = needReal(t);
  if (!real) return;
  const s = steps(real, PRECISION, [{ '.do-it/state/stop-refusals.json': '{"n":1}\n', 'src/.do-it/x.json': '{}\n' }, { 'README.md': 'two\n' }]);
  firstPassAndReuse(t, 'T-A33-e', s, ['src/a.spec.js', 'src/b.spec.js', 'src/c.spec.js']);
  const own = s.runs[2];
  t.diagnostic('T-A33-e .do-it write: ' + own.run.out.line);
  assert.equal(own.run.code, 0);
  assert.equal(own.run.out.reused, 3, own.run.out.line);
  assert.match(own.run.out.line, / 0 ran now/);
  const readme = s.runs[3];
  t.diagnostic('T-A33-e README edit: ' + readme.run.out.line);
  assert.equal(readme.run.out.reused, 0, 'a normal unclaimed edit reruns every NARROW spec: ' + readme.run.out.line);
});
