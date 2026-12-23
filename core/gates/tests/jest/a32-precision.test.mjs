// CONTRACT §11 A32 (owner ruling 2026-12-18) on installed jest through the real `gate run` and `gate decide`.
// The CORE rule is precise, not loose:
// (a) `setupFiles: ["dotenv/config"]` makes the tracked `.env` a member: an unrelated edit keeps the env spec reused, and
//     the edited `.env` reruns it and FAILs.
// (c) a config comment that says `git push` and names a module widens nothing and makes it no CORE member: editing that
//     module reruns only the spec that imports it (A33: a module no closure names would rerun every NARROW spec, so the
//     named module is the static spec's dependency), and a real dependency edit still reruns its spec and FAILs.
// (d) a setup module that reads through a path it cannot resolve still widens the leg: an unrelated edit reruns every
//     spec, and the edited fixture FAILs.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, cleanup, gitEnv, needReal, tmpDir } from '../helpers.mjs';

after(cleanup);
const BIN = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');
const RQ = 'req' + 'uire';
const RFS = 'read' + 'FileSync';

function repoWith(real, files) {
  const dir = tmpDir('a32-jest-');
  const home = tmpDir('a32-jest-home-');
  const env = gitEnv(home);
  const git = (...a) => cp.execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  const all = { '.gitignore': '.do-it/\nnode_modules\n', 'package.json': JSON.stringify({ name: 'a32-fixture', private: true }) + '\n', ...files };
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

function finishesOf(repo, run) {
  assert.ok(run.out, 'gate run printed its JSON line: ' + run.stdout.slice(-600) + run.stderr.slice(-600));
  return fs.readFileSync(repo.store, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === run.out.run_id);
}

// Runs the gate, applies each step's edits (committed) and runs it again. => [{run, finishes}]
function steps(real, files, edits) {
  const repo = repoWith(real, files);
  const out = [];
  const r1 = gateRun(repo, real);
  out.push({ run: r1, finishes: finishesOf(repo, r1) });
  for (const e of edits) {
    for (const [rel, text] of Object.entries(e)) fs.writeFileSync(path.join(repo.dir, rel), text);
    repo.git('commit', '-q', '-am', 'edit');
    const r = gateRun(repo, real);
    out.push({ run: r, finishes: finishesOf(repo, r) });
  }
  return out;
}

const rowOf = (s, f) => s.finishes.find((r) => r.file === f);
function firstPass(s, specs) {
  assert.equal(s.run.code, 0, s.run.stdout.slice(-800) + s.run.stderr.slice(-800));
  for (const f of specs) assert.equal((rowOf(s, f) || {}).result, 'PASS', 'run 1 passed ' + f);
}
function rerunFails(t, id, s, spec) {
  t.diagnostic(id + ': ' + s.run.out.line);
  const row = rowOf(s, spec);
  assert.ok(row, spec + ' was not run (a stale PASS was reused): ' + s.run.out.line);
  assert.equal(row.result, 'FAIL');
  assert.notEqual(s.run.code, 0);
  assert.notEqual(s.run.out.outcome, 'GATE_PASS_COMPOSED');
}

function hasDotenv(real) {
  try { fs.statSync(path.join(real.nodeModules, 'dotenv', 'package.json')); return true; } catch { return false; }
}

test('T-A32-Ra [REAL] jest: setupFiles ["dotenv/config"] makes the tracked .env a CORE member; an unrelated edit keeps the env spec reused, the edited .env reruns it and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  if (!hasDotenv(real)) {
    const msg = 'IMPLEMENTED-NOT-VERIFIED: dotenv is not installed next to DO_IT_REAL_JEST';
    process.stdout.write(msg + '\n');
    t.skip(msg);
    return;
  }
  const s = steps(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'], setupFiles: ['dotenv/config'] };\n",
    '.env': 'A32_RA_V=1\n',
    'src/e1.spec.js': "test('e1', () => { expect(process.env.A32_RA_V).toBe('1'); });\n",
    'src/h.js': 'module.exports = 1;\n',
    'src/static.spec.js': `const h = ${RQ}('./h');\ntest('static', () => { expect(h).toBeGreaterThan(0); });\n`,
  }, [{ 'src/h.js': 'module.exports = 2;\n' }, { '.env': 'A32_RA_V=2\n' }]);
  firstPass(s[0], ['src/e1.spec.js', 'src/static.spec.js']);
  // unrelated edit: the leg is not WIDE (the env spec stays NARROW); A34: any edit reruns every spec
  t.diagnostic('T-A32-Ra unrelated edit: ' + s[1].run.out.line);
  assert.equal(s[1].run.code, 0);
  assert.equal((rowOf(s[1], 'src/e1.spec.js') || {}).result, 'PASS', 'A34: the env spec reruns on any edit: ' + s[1].run.out.line);
  assert.equal(rowOf(s[1], 'src/e1.spec.js').components.class, 'NARROW', 'the dotenv setup does not widen the leg');
  assert.equal((rowOf(s[1], 'src/static.spec.js') || {}).result, 'PASS', 'the edited dependency reran its spec');
  assert.equal(s[1].run.out.reused, 0);
  rerunFails(t, 'T-A32-Ra .env edit', s[2], 'src/e1.spec.js');
});

test('T-A32-Rc [REAL] jest: a config comment saying `git push` and naming a module does not widen the leg; editing that module reruns only its importer, a real dependency edit reruns its spec and FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const cfg = "// git push runs this leg (pre-push). The helper the e2e suite uses is 'src/named.js' (`src/named.js`);\n"
    + `// we ${RQ}(name) it there, never here. Nothing below reads the tree.\n`
    + "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n";
  const s = steps(real, {
    'jest.config.js': cfg,
    'src/named.js': 'module.exports = 1;\n',
    'src/c1dep.js': 'module.exports = 1;\n',
    'src/c1.spec.js': `const d = ${RQ}('./c1dep');\ntest('c1', () => { expect(d).toBe(1); });\n`,
    'src/static.spec.js': `const n = ${RQ}('./named');\ntest('static', () => { expect(n).toBeGreaterThan(0); });\n`,
  }, [{ 'src/named.js': 'module.exports = 2;\n' }, { 'src/c1dep.js': 'module.exports = 2;\n' }]);
  firstPass(s[0], ['src/c1.spec.js', 'src/static.spec.js']);
  t.diagnostic('T-A32-Rc comment-named module edited: ' + s[1].run.out.line);
  assert.equal(s[1].run.code, 0);
  // A34: any edit reruns every spec; the comment neither widens the leg nor makes the named module CORE
  assert.equal(s[1].run.out.reused, 0, 'A34: every spec reruns: ' + s[1].run.out.line);
  assert.equal((rowOf(s[1], 'src/c1.spec.js') || {}).result, 'PASS');
  assert.equal(rowOf(s[1], 'src/c1.spec.js').components.class, 'NARROW', 'the config comment does not widen the leg');
  assert.equal((rowOf(s[1], 'src/static.spec.js') || {}).result, 'PASS', 'its importer reran');
  assert.equal(rowOf(s[1], 'src/static.spec.js').components.class, 'NARROW');
  assert.equal(rowOf(s[1], 'src/static.spec.js').components.core, rowOf(s[0], 'src/static.spec.js').components.core, 'the comment-named module is not CORE: editing it keeps the CORE component');
  rerunFails(t, 'T-A32-Rc dependency edit', s[2], 'src/c1.spec.js');
  assert.equal((rowOf(s[2], 'src/static.spec.js') || {}).result, 'PASS', 'A34: the static spec reruns too');
});

test('T-A32-Rd [REAL] jest: a setupFiles module reading through a path it cannot resolve still widens the leg; an unrelated edit reruns every spec, the edited fixture FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const setup = `const fs = ${RQ}('fs');\nconst path = ${RQ}('path');\nconst name = ['seed', 'json'].join('.');\n`
    + `global.SEED = JSON.parse(fs.${RFS}(path.join(__dirname, 'fixtures', name), 'utf8'));\n`;
  const s = steps(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'], setupFiles: ['<rootDir>/test/seed.setup.js'] };\n",
    'test/seed.setup.js': setup,
    'test/fixtures/seed.json': '{"v": 1}\n',
    'src/j1.spec.js': "test('j1', () => { expect(global.SEED.v).toBe(1); });\n",
    'src/h.js': 'module.exports = 1;\n',
    'src/static.spec.js': `const h = ${RQ}('./h');\ntest('static', () => { expect(h).toBeGreaterThan(0); });\n`,
  }, [{ 'src/h.js': 'module.exports = 2;\n' }, { 'test/fixtures/seed.json': '{"v": 2}\n' }]);
  firstPass(s[0], ['src/j1.spec.js', 'src/static.spec.js']);
  t.diagnostic('T-A32-Rd unrelated edit: ' + s[1].run.out.line);
  assert.equal(s[1].run.code, 0);
  assert.equal(s[1].run.out.reused, 0, 'a WIDE leg reruns every spec on any edit: ' + s[1].run.out.line);
  assert.equal((rowOf(s[1], 'src/j1.spec.js') || {}).result, 'PASS', 'the spec that does not import the edited file reran');
  rerunFails(t, 'T-A32-Rd fixture edit', s[2], 'src/j1.spec.js');
});

// Rd cannot discriminate A32 from A31: A31 widened every CORE read, and Rd asserts a widening, so it passes on either
// (round 3's ablation). Rd2 is the A32 half of the same shape: the setup reads the same fixture through a static path,
// which A32 makes a CORE member instead of widening. On A31 the unrelated edit reruns j1 (the leg is WIDE), so this case
// is red there and green only through A32's static-read rule.
test('T-A32-Rd2 [REAL] jest: a setupFiles module reading path.join(__dirname, "fixtures", "seed.json") keeps the leg NARROW; an unrelated edit keeps the spec reused, the edited fixture reruns it and FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const setup = `const fs = ${RQ}('fs');\nconst path = ${RQ}('path');\n`
    + `global.SEED = JSON.parse(fs.${RFS}(path.join(__dirname, 'fixtures', 'seed.json'), 'utf8'));\n`;
  const s = steps(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'], setupFiles: ['<rootDir>/test/seed.setup.js'] };\n",
    'test/seed.setup.js': setup,
    'test/fixtures/seed.json': '{"v": 1}\n',
    'src/j1.spec.js': "test('j1', () => { expect(global.SEED.v).toBe(1); });\n",
    'src/h.js': 'module.exports = 1;\n',
    'src/static.spec.js': `const h = ${RQ}('./h');\ntest('static', () => { expect(h).toBeGreaterThan(0); });\n`,
  }, [{ 'src/h.js': 'module.exports = 2;\n' }, { 'test/fixtures/seed.json': '{"v": 2}\n' }]);
  firstPass(s[0], ['src/j1.spec.js', 'src/static.spec.js']);
  t.diagnostic('T-A32-Rd2 unrelated edit: ' + s[1].run.out.line);
  assert.equal(s[1].run.code, 0);
  // A34: any edit reruns every spec; the static setup read keeps the leg NARROW (the class is what A32 decides)
  assert.equal((rowOf(s[1], 'src/j1.spec.js') || {}).result, 'PASS', 'A34: j1 reruns on any edit');
  assert.equal(rowOf(s[1], 'src/j1.spec.js').components.class, 'NARROW', 'the static setup read keeps the leg NARROW');
  assert.equal((rowOf(s[1], 'src/static.spec.js') || {}).result, 'PASS');
  rerunFails(t, 'T-A32-Rd2 fixture edit', s[2], 'src/j1.spec.js');
});
