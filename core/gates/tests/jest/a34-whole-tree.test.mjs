// CONTRACT §11 A34 on installed jest through the real `gate run` and `gate decide`: one whole-tree digest on every key.
// The repo universe (tracked + untracked-not-ignored files), minus do-it's own state (`.do-it/`, `.worktrees/`) and the
// `gates.inert` matches, is in every NARROW and WIDE key. There is no claim set: any other change reruns the leg.
// - T-A34-B1 (CP-04 r4 B1): a module reads `config/default.json` through an installed convention-reading package, and a
//   second spec imports the same file. Under A33 the import "claimed" the file, so editing it reran only the claimer.
// - T-A34-B1c: the same with the real `cosmiconfig` and a `.greeterrc.json`.
// - T-A34-I2 (CP-04 r4 I2): a WIDE spec reads a submodule; a new commit checked out inside it (gitlink not bumped), then
//   an uncommitted edit inside it, each rerun the spec.
// - T-A34-C: the reuse contract, NARROW and WIDE, with `.do-it/` not ignored: same tree reuses every passed file, a
//   `.do-it/` write and an inert edit keep full reuse, a normal edit reruns everything, a FAILed spec always reruns.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, cleanup, gitEnv, needReal, tmpDir } from '../helpers.mjs';

after(cleanup);
const BIN = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');
const RQ = 'req' + 'uire';

// o.nmExtra: {pkg: {file: text}} stand-in packages; then node_modules is a real directory of links to the runner's
// entries plus those packages. Otherwise node_modules is one link.
function repoWith(real, files, o) {
  const dir = tmpDir('a34-jest-');
  const home = tmpDir('a34-jest-home-');
  const env = gitEnv(home);
  const git = (...a) => cp.execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  const all = { '.gitignore': 'node_modules\n', 'package.json': JSON.stringify({ name: 'a34-fixture', private: true }) + '\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  if (o && o.nmExtra) {
    const nm = path.join(dir, 'node_modules');
    fs.mkdirSync(nm);
    for (const e of fs.readdirSync(real.nodeModules)) fs.symlinkSync(path.join(real.nodeModules, e), path.join(nm, e));
    for (const [pkg, pf] of Object.entries(o.nmExtra)) {
      for (const [rel, text] of Object.entries(pf)) {
        fs.mkdirSync(path.dirname(path.join(nm, pkg, rel)), { recursive: true });
        fs.writeFileSync(path.join(nm, pkg, rel), text);
      }
    }
  } else {
    fs.symlinkSync(real.nodeModules, path.join(dir, 'node_modules'));
  }
  return { dir, env, git, store: path.join(dir, '.git', 'do-it', 'gate-results', 'results.jsonl') };
}

function gateRun(repo, real) {
  const r = cp.spawnSync(process.execPath, [BIN, 'gate', 'run', '--scope', 'push', '--runner', 'jest', '--json', '--', real.bin, '--ci', '--runInBand'], {
    cwd: repo.dir, env: repo.env, encoding: 'utf8', timeout: 300000,
  });
  const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
  let out = null;
  try { out = JSON.parse(lines[lines.length - 1]); } catch { out = null; }
  assert.ok(out, 'gate run printed its JSON line: ' + (r.stdout || '').slice(-600) + (r.stderr || '').slice(-600));
  const finishes = fs.readFileSync(repo.store, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((x) => x.type === 'finish' && x.run_id === out.run_id);
  return { code: r.status, out, finishes, ran: new Set(finishes.map((x) => x.file)), stdout: r.stdout || '', stderr: r.stderr || '' };
}

const resultOf = (run, f) => (run.finishes.find((x) => x.file === f) || {}).result;

function commitEdit(repo, files) {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo.dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo.dir, rel), text);
  }
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'edit');
}

function passThenReuse(t, id, repo, real, specs) {
  const r1 = gateRun(repo, real);
  assert.equal(r1.code, 0, r1.stdout.slice(-800) + r1.stderr.slice(-800));
  for (const f of specs) assert.equal(resultOf(r1, f), 'PASS', id + ': run 1 passed ' + f);
  const r2 = gateRun(repo, real);
  t.diagnostic(id + ' no-edit run: ' + r2.out.line);
  assert.equal(r2.out.outcome, 'GATE_PASS_COMPOSED', 'an unchanged tree reuses every spec: ' + r2.out.line);
  assert.match(r2.out.line, / 0 ran now/);
}

function staleRerunFails(t, id, run, spec) {
  t.diagnostic(id + ' after the edit: ' + run.out.line);
  assert.ok(run.ran.has(spec), spec + ' was not run (a stale PASS was reused): ' + run.out.line);
  assert.equal(resultOf(run, spec), 'FAIL');
  assert.notEqual(run.code, 0);
  assert.notEqual(run.out.outcome, 'GATE_PASS_COMPOSED');
  assert.equal(run.out.reused, 0, 'any change reruns every spec: ' + run.out.line);
}

const CONFIG_LITE = {
  'package.json': JSON.stringify({ name: 'config-lite', version: '1.0.0', main: 'index.js' }),
  // reads config/default.json and config/<NODE_ENV>.json from the cwd, as the node-config package does
  'index.js': "const fs = require('fs');\nconst path = require('path');\nconst dir = process.env.NODE_CONFIG_DIR || path.join(process.cwd(), 'config');\n"
    + "const data = {};\nfor (const n of ['default', process.env.NODE_ENV || 'development']) {\n  const f = path.join(dir, n + '.json');\n"
    + "  if (fs.existsSync(f)) Object.assign(data, JSON.parse(fs.readFileSync(f, 'utf8')));\n}\nmodule.exports = { get: (k) => data[k] };\n",
};
const cfg = (g) => JSON.stringify({ greeting: g, retries: 3 }, null, 2) + '\n';

test('T-A34-B1 [REAL] jest (CP-04 r4 B1): config read by an installed package by convention, the same file imported by another spec; the config edit reruns the reader and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = repoWith(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
    'config/default.json': cfg('hello'),
    'src/greet.js': `const config = ${RQ}('config-lite');\n\nfunction greet(name) {\n  return config.get('greeting') + ', ' + name;\n}\n\nmodule.exports = { greet };\n`,
    'src/greet.spec.js': `const { greet } = ${RQ}('./greet');\n\ntest('greets', () => {\n  expect(greet('Ada')).toBe('hello, Ada');\n});\n`,
    'src/config.spec.js': `const defaults = ${RQ}('../config/default.json');\n\ntest('default config has the required keys', () => {\n  expect(Object.keys(defaults).sort()).toEqual(['greeting', 'retries']);\n});\n`,
    'src/other.spec.js': "test('other', () => { expect(1 + 1).toBe(2); });\n",
  }, { nmExtra: { 'config-lite': CONFIG_LITE } });
  passThenReuse(t, 'T-A34-B1', repo, real, ['src/greet.spec.js', 'src/config.spec.js', 'src/other.spec.js']);
  commitEdit(repo, { 'config/default.json': cfg('hi') });
  staleRerunFails(t, 'T-A34-B1', gateRun(repo, real), 'src/greet.spec.js');
});

test('T-A34-B1c [REAL] jest (CP-04 r4 B1): the real cosmiconfig reads .greeterrc.json, another spec imports it; the rc edit reruns the reader and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  try { fs.statSync(path.join(real.nodeModules, 'cosmiconfig', 'package.json')); } catch {
    const msg = 'IMPLEMENTED-NOT-VERIFIED: cosmiconfig is not installed next to DO_IT_REAL_JEST';
    process.stdout.write(msg + '\n');
    t.skip(msg);
    return;
  }
  const repo = repoWith(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
    '.greeterrc.json': cfg('hello'),
    'src/greet.js': `const { cosmiconfigSync } = ${RQ}('cosmiconfig');\n\nconst found = cosmiconfigSync('greeter').search();\n\nmodule.exports = (name) => found.config.greeting + ', ' + name;\n`,
    'src/greet.spec.js': `const greet = ${RQ}('./greet');\n\ntest('greets', () => {\n  expect(greet('Ada')).toBe('hello, Ada');\n});\n`,
    'src/rc.spec.js': `const rc = ${RQ}('../.greeterrc.json');\n\ntest('rc file has the required keys', () => {\n  expect(Object.keys(rc).sort()).toEqual(['greeting', 'retries']);\n});\n`,
    'src/other.spec.js': "test('other', () => { expect(1 + 1).toBe(2); });\n",
  });
  passThenReuse(t, 'T-A34-B1c', repo, real, ['src/greet.spec.js', 'src/rc.spec.js', 'src/other.spec.js']);
  commitEdit(repo, { '.greeterrc.json': cfg('hi') });
  staleRerunFails(t, 'T-A34-B1c', gateRun(repo, real), 'src/greet.spec.js');
});

test('T-A34-I2 [REAL] jest (CP-04 r4 I2): a WIDE spec reads a submodule; a newer commit checked out inside it, then an uncommitted edit inside it, each rerun the spec', (t) => {
  const real = needReal(t);
  if (!real) return;
  const sub = tmpDir('a34-sub-origin-');
  const repo = repoWith(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
    'src/cases.spec.js': "const fs = require('fs');\nconst path = require('path');\nconst dir = path.join(__dirname, '..', 'vendor', 'cases');\n\n"
      + "for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {\n  test(f, () => {\n"
      + "    const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));\n    expect(c.input * 2).toBe(c.output);\n  });\n}\n",
  });
  const g = (cwd, ...a) => cp.execFileSync('git', a, { cwd, env: repo.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g(sub, 'init', '-q', '-b', 'main');
  g(sub, 'config', 'user.email', 't@example.com');
  g(sub, 'config', 'user.name', 'T');
  fs.writeFileSync(path.join(sub, 'one.json'), '{"input": 2, "output": 4}\n');
  g(sub, 'add', '-A');
  g(sub, 'commit', '-q', '-m', 'v1');
  fs.writeFileSync(path.join(sub, 'one.json'), '{"input": 2, "output": 5}\n');
  g(sub, 'commit', '-q', '-am', 'v2 breaks the spec');
  g(sub, 'checkout', '-q', 'HEAD~1');
  g(repo.dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'vendor/cases');
  g(repo.dir, 'commit', '-q', '-m', 'add cases');
  passThenReuse(t, 'T-A34-I2', repo, real, ['src/cases.spec.js']);
  const inner = path.join(repo.dir, 'vendor', 'cases');
  g(inner, 'checkout', '-q', 'main');
  assert.match(g(repo.dir, 'status', '--porcelain'), /^ M vendor\/cases/m, 'the gitlink is not bumped');
  staleRerunFails(t, 'T-A34-I2 checkout', gateRun(repo, real), 'src/cases.spec.js');
  // back to the passing commit: passes and is recorded; then an uncommitted edit inside the submodule
  g(inner, 'checkout', '-q', 'HEAD~1');
  const back = gateRun(repo, real);
  assert.equal(back.code, 0, back.out.line);
  fs.writeFileSync(path.join(inner, 'one.json'), '{"input": 2, "output": 6}\n');
  staleRerunFails(t, 'T-A34-I2 dirty', gateRun(repo, real), 'src/cases.spec.js');
  // the same dirty state edited again (same `git status`), still a rerun
  fs.writeFileSync(path.join(inner, 'one.json'), '{"input": 2, "output": 4}\n ');
  const again = gateRun(repo, real);
  t.diagnostic('T-A34-I2 dirty again: ' + again.out.line);
  assert.ok(again.ran.has('src/cases.spec.js'), 'a second dirty edit reruns the spec: ' + again.out.line);
});

// The contract case. a (NARROW, imports a helper), w (WIDE: reads a data file by a computed path), x (always FAILs).
const CONTRACT = {
  'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
  'src/h.js': 'module.exports = 1;\n',
  'src/a.spec.js': `const h = ${RQ}('./h');\ntest('a', () => { expect(h).toBe(1); });\n`,
  'data/w.txt': 'w\n',
  'src/w.spec.js': "const fs = require('fs');\nconst path = require('path');\nconst n = ['w', 'txt'].join('.');\n"
    + "test('w', () => { expect(fs.readFileSync(path.join(__dirname, '..', 'data', n), 'utf8')).toBe('w\\n'); });\n",
  'src/x.spec.js': "test('x', () => { expect(1).toBe(2); });\n",
  'README.md': 'one\n',
  'docs/notes.md': 'one\n',
  '.do-it/settings.json': JSON.stringify({ version: 1, gates: { inert: ['docs/**'] } }) + '\n',
};

test('T-A34-C [REAL] jest: NARROW and WIDE: same tree reuses every passed spec, an un-ignored .do-it/ write and an inert edit keep it, a normal edit reruns all, a FAILed spec always reruns', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = repoWith(real, CONTRACT);
  const r1 = gateRun(repo, real);
  assert.equal(resultOf(r1, 'src/a.spec.js'), 'PASS');
  assert.equal(resultOf(r1, 'src/w.spec.js'), 'PASS');
  assert.equal(resultOf(r1, 'src/x.spec.js'), 'FAIL');
  assert.equal(r1.finishes.find((x) => x.file === 'src/w.spec.js').components.class, 'WIDE', 'w is WIDE');
  assert.equal(r1.finishes.find((x) => x.file === 'src/a.spec.js').components.class, 'NARROW', 'a is NARROW');
  const fullReuse = (id, run) => {
    t.diagnostic(id + ': ' + run.out.line);
    assert.deepEqual([...run.ran].sort(), ['src/x.spec.js'], id + ': only the FAILed spec runs: ' + run.out.line);
    assert.equal(resultOf(run, 'src/x.spec.js'), 'FAIL');
    assert.equal(run.out.reused, 2, run.out.line);
  };
  fullReuse('same tree', gateRun(repo, real));
  // do-it's own state, not ignored by the project: untracked writes at the root and below
  fs.mkdirSync(path.join(repo.dir, '.do-it', 'state'), { recursive: true });
  fs.writeFileSync(path.join(repo.dir, '.do-it', 'state', 'counter.json'), '{"n":1}\n');
  fs.mkdirSync(path.join(repo.dir, 'src', '.do-it'), { recursive: true });
  fs.writeFileSync(path.join(repo.dir, 'src', '.do-it', 'x.json'), '{}\n');
  assert.match(repo.git('status', '--porcelain', '--untracked-files=all'), /\.do-it\/state\/counter\.json/, '.do-it/ is not ignored here');
  fullReuse('.do-it write', gateRun(repo, real));
  commitEdit(repo, { 'docs/notes.md': 'two\n' });
  fullReuse('inert edit', gateRun(repo, real));
  commitEdit(repo, { 'README.md': 'two\n' });
  const edit = gateRun(repo, real);
  t.diagnostic('normal edit: ' + edit.out.line);
  assert.equal(edit.out.reused, 0, 'a normal edit reruns every spec: ' + edit.out.line);
  for (const f of ['src/a.spec.js', 'src/w.spec.js', 'src/x.spec.js']) assert.ok(edit.ran.has(f), f + ' reran');
});

test('T-A34-L [REAL] jest (CP-04 r5): a directory symlink retargeted, a script that loses its exec bit, and a commit inside an untracked clone each rerun the spec and FAIL', (t) => {
  const real = needReal(t);
  if (!real) return;
  const cases = (dir) => "const fs = require('fs');\nconst path = require('path');\nconst dir = path.join(__dirname, '..', " + dir + ");\n\n"
    + "for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {\n  test(f, () => {\n"
    + "    const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));\n    expect(c.input * 2).toBe(c.output);\n  });\n}\n";
  const good = '{"input": 2, "output": 4}\n';
  const bad = '{"input": 2, "output": 5}\n';
  const repo = repoWith(real, {
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
    'fixtures/v1/a.json': good,
    'fixtures/v2/a.json': bad,
    'scripts/hello.sh': '#!/bin/sh\necho hello\n',
    'src/link.spec.js': cases("'fixtures', 'current'"),
    'src/clone.spec.js': cases("'shared-cases'"),
    'src/cli.spec.js': "const cp = require('child_process');\nconst path = require('path');\n\ntest('cli', () => {\n"
      + "  expect(cp.execFileSync(path.join(__dirname, '..', 'scripts', 'hello.sh'), { encoding: 'utf8' })).toBe('hello\\n');\n});\n",
  });
  const link = path.join(repo.dir, 'fixtures', 'current');
  const sh = path.join(repo.dir, 'scripts', 'hello.sh');
  const clone = path.join(repo.dir, 'shared-cases');
  const g = (...a) => cp.execFileSync('git', a, { cwd: clone, env: repo.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  fs.symlinkSync('v1', link);
  fs.chmodSync(sh, 0o755);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'link and script');
  fs.mkdirSync(clone);
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 'T');
  fs.writeFileSync(path.join(clone, 'b.json'), good);
  g('add', '-A');
  g('commit', '-q', '-m', 'v1');
  const all = ['src/link.spec.js', 'src/clone.spec.js', 'src/cli.spec.js'];
  passThenReuse(t, 'T-A34-L', repo, real, all);
  fs.rmSync(link);
  fs.symlinkSync('v2', link);
  staleRerunFails(t, 'T-A34-L symlink', gateRun(repo, real), 'src/link.spec.js');
  fs.rmSync(link);
  fs.symlinkSync('v1', link);
  fs.chmodSync(sh, 0o644);
  staleRerunFails(t, 'T-A34-L exec bit', gateRun(repo, real), 'src/cli.spec.js');
  fs.chmodSync(sh, 0o755);
  fs.writeFileSync(path.join(clone, 'b.json'), bad);
  g('commit', '-q', '-am', 'v2');
  staleRerunFails(t, 'T-A34-L clone', gateRun(repo, real), 'src/clone.spec.js');
});
