// CONTRACT §11 A34 on installed vitest through the real `gate run` and `gate decide`: one whole-tree digest on every key.
// - T-A34-B1 (CP-04 r4 B1): a module reads `config/default.json` through an installed convention-reading package, and a
//   second test imports the same file; the config edit must rerun the reader.
// - T-A34-B1a (r4 B1a): `lib/package.json` `main` switched; a package-metadata test imports that package.json.
// - T-A34-B1b (r4 B1b): in one commit the claimer stops importing the config and the config is edited (A33 claimed it
//   from the claimer's old closure sidecar).
// - T-A34-I1 (r4 I1): a git-ignored `.env.test.local` (vite's local override) is edited, created and deleted; each
//   reruns the test, and the store holds no value of it.
// - T-A34-C: the reuse contract, NARROW and WIDE, `.do-it/` not ignored. The first run's rows are reused by the second
//   (no post-run re-key).
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, gitEnv } from '../helpers.mjs';
import { cleanup, needReal, tmpDir, write } from './helpers.mjs';

after(cleanup);
const BUNDLE = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');

function gateRun(repo) {
  const r = cp.spawnSync(process.execPath, [BUNDLE, 'gate', 'run', '--scope', 'edit', '--runner', 'vitest', '--json'], {
    cwd: repo.dir, env: { ...gitEnv(repo.home), FIXTURE_VITE_CACHE: repo.cache }, encoding: 'utf8', timeout: 300000,
  });
  let out = null;
  try { out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch { out = null; }
  assert.ok(out, 'gate run printed its JSON line: ' + (r.stdout || '').slice(-600) + (r.stderr || '').slice(-1200));
  const f = path.join(repo.dir, '.git', 'do-it', 'gate-results', 'results.jsonl');
  const finishes = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((x) => x.type === 'finish' && x.run_id === out.run_id);
  const res = { code: r.status, out, finishes, ran: new Set(finishes.map((x) => x.file)), stdout: r.stdout || '', stderr: r.stderr || '' };
  gateRun.last = res;
  return res;
}

const resultOf = (run, f) => (run.finishes.find((x) => x.file === f) || {}).result;

// A repo from scratch (not the 8-file fixture): o.nm links the runner's node_modules entries into a real directory and
// adds the stand-in packages; o.ignore is the .gitignore.
function vtRepo(real, files, o) {
  const dir = tmpDir('a34-vt-');
  const home = tmpDir('a34-vt-home-');
  const env = gitEnv(home);
  const git = (...a) => cp.execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  const all = {
    '.gitignore': (o && o.ignore) || 'node_modules\n',
    'package.json': JSON.stringify({ name: 'a34-fixture', private: true, type: 'module' }) + '\n',
    'vitest.config.ts': "import { defineConfig } from 'vitest/config';\n"
      + "export default defineConfig({ cacheDir: process.env.FIXTURE_VITE_CACHE, test: { environment: 'node', include: ['**/*.test.ts'], exclude: ['node_modules/**'] } });\n",
    ...files,
  };
  for (const [rel, text] of Object.entries(all)) write({ dir }, rel, text);
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  if (o && o.nm) {
    const nm = path.join(dir, 'node_modules');
    fs.mkdirSync(nm);
    for (const e of fs.readdirSync(real.nodeModules)) fs.symlinkSync(path.join(real.nodeModules, e), path.join(nm, e));
    for (const [pkg, pf] of Object.entries(o.nm)) for (const [rel, text] of Object.entries(pf)) write({ dir: path.join(nm, pkg) }, rel, text);
  } else {
    fs.symlinkSync(real.nodeModules, path.join(dir, 'node_modules'));
  }
  return { dir, home, env, git, cache: tmpDir('a34-vt-cache-') };
}

function commitEdit(repo, files) {
  for (const [rel, text] of Object.entries(files)) write(repo, rel, text);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'edit');
}

// run 1 passes `specs`; the next run on the same tree (the first run's rows: no closure existed at its decide) runs nothing
function passThenReuse(t, id, repo, specs) {
  const r1 = gateRun(repo);
  assert.equal(r1.code, 0, r1.stdout.slice(-800) + r1.stderr.slice(-1500));
  for (const f of specs) assert.equal(resultOf(r1, f), 'PASS', id + ': run 1 passed ' + f);
  const r2 = gateRun(repo);
  t.diagnostic(id + ' no-edit run: ' + r2.out.line);
  assert.equal(r2.out.outcome, 'GATE_PASS_COMPOSED', 'an unchanged tree reuses every file: ' + r2.out.line);
  assert.match(r2.out.line, / 0 ran now/);
}

function staleRerunFails(t, id, run, spec) {
  t.diagnostic(id + ' after the edit: ' + run.out.line);
  assert.ok(run.ran.has(spec), spec + ' was not run (a stale PASS was reused): ' + run.out.line);
  assert.equal(resultOf(run, spec), 'FAIL');
  assert.notEqual(run.code, 0);
  assert.notEqual(run.out.outcome, 'GATE_PASS_COMPOSED');
  assert.equal(run.out.reused, 0, 'any change reruns every file: ' + run.out.line);
}

const CONFIG_LITE = {
  'package.json': JSON.stringify({ name: 'config-lite', version: '1.0.0', main: 'index.js' }),
  'index.js': "const fs = require('fs');\nconst path = require('path');\nconst dir = process.env.NODE_CONFIG_DIR || path.join(process.cwd(), 'config');\n"
    + "const data = {};\nfor (const n of ['default', process.env.NODE_ENV || 'development']) {\n  const f = path.join(dir, n + '.json');\n"
    + "  if (fs.existsSync(f)) Object.assign(data, JSON.parse(fs.readFileSync(f, 'utf8')));\n}\nmodule.exports = { get: (k) => data[k] };\n",
};
const cfg = (g) => JSON.stringify({ greeting: g, retries: 3 }, null, 2) + '\n';
const B1_FILES = {
  'config/default.json': cfg('hello'),
  'src/greet.ts': "import config from 'config-lite';\n\nexport function greet(name: string) {\n  return config.get('greeting') + ', ' + name;\n}\n",
  'test/greet.test.ts': "import { expect, test } from 'vitest';\nimport { greet } from '../src/greet';\n\ntest('greets', () => {\n  expect(greet('Ada')).toBe('hello, Ada');\n});\n",
  'test/config.test.ts': "import { expect, test } from 'vitest';\nimport defaults from '../config/default.json';\n\ntest('default config has the required keys', () => {\n  expect(Object.keys(defaults).sort()).toEqual(['greeting', 'retries']);\n});\n",
  'test/other.test.ts': "import { expect, test } from 'vitest';\n\ntest('other', () => { expect(1 + 1).toBe(2); });\n",
};
const B1_SPECS = ['test/greet.test.ts', 'test/config.test.ts', 'test/other.test.ts'];

test('T-A34-B1 [REAL] vitest (CP-04 r4 B1): config read by an installed package by convention, the same file imported by another test; the config edit reruns the reader and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = vtRepo(real, B1_FILES, { nm: { 'config-lite': CONFIG_LITE } });
  passThenReuse(t, 'T-A34-B1', repo, B1_SPECS);
  commitEdit(repo, { 'config/default.json': cfg('hi') });
  staleRerunFails(t, 'T-A34-B1', gateRun(repo), 'test/greet.test.ts');
});

test('T-A34-B1b [REAL] vitest (CP-04 r4 B1b): in one commit the importing test drops its import and the config is edited; the reader reruns and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = vtRepo(real, B1_FILES, { nm: { 'config-lite': CONFIG_LITE } });
  passThenReuse(t, 'T-A34-B1b', repo, B1_SPECS);
  commitEdit(repo, {
    'config/default.json': cfg('hi'),
    'test/config.test.ts': "import { expect, test } from 'vitest';\n\ntest('config dir exists', () => { expect(1).toBe(1); });\n",
  });
  staleRerunFails(t, 'T-A34-B1b', gateRun(repo), 'test/greet.test.ts');
});

test('T-A34-B1a [REAL] vitest (CP-04 r4 B1a): lib/package.json `main` switches to another file, a metadata test imports that package.json; the resolving test reruns and the gate FAILs', (t) => {
  const real = needReal(t);
  if (!real) return;
  const pkg = (main) => JSON.stringify({ name: '@fx/lib', version: '0.1.0', type: 'module', main }, null, 2) + '\n';
  const repo = vtRepo(real, {
    'lib/package.json': pkg('./v1.js'),
    'lib/v1.js': 'export const answer = () => 42;\n',
    'lib/v2.js': 'export const answer = () => 43;\n',
    'app/answer.test.ts': "import { expect, test } from 'vitest';\nimport { answer } from '../lib';\n\ntest('answer', () => { expect(answer()).toBe(42); });\n",
    'app/other.test.ts': "import { expect, test } from 'vitest';\n\ntest('other', () => { expect(1 + 1).toBe(2); });\n",
    'lib/meta.test.ts': "import { expect, test } from 'vitest';\nimport meta from './package.json';\n\ntest('package metadata', () => {\n  expect(meta.name).toBe('@fx/lib');\n});\n",
  });
  passThenReuse(t, 'T-A34-B1a', repo, ['app/answer.test.ts', 'app/other.test.ts', 'lib/meta.test.ts']);
  commitEdit(repo, { 'lib/package.json': pkg('./v2.js') });
  staleRerunFails(t, 'T-A34-B1a', gateRun(repo), 'app/answer.test.ts');
});

test('T-A34-I1 [REAL] vitest (CP-04 r4 I1): a git-ignored .env.test.local edited, deleted and created again; each change reruns the test, and no value reaches the store', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = vtRepo(real, {
    '.env.test': 'VITE_API_URL=https://api.example.invalid\n',
    'src/api.ts': 'export const base = () => import.meta.env.VITE_API_URL as string;\n',
    // toMatch prints the received value in the failure text, so the store check below tests the redaction
    'test/api.test.ts': "import { expect, test } from 'vitest';\nimport { base } from '../src/api';\n\ntest('uses https', () => { expect(base()).toMatch(/^https:\\/\\//); });\n",
  }, { ignore: 'node_modules\n*.local\n' });
  const local = path.join(repo.dir, '.env.test.local');
  fs.writeFileSync(local, 'VITE_API_URL=https://staging.example.invalid\n');
  assert.equal(repo.git('status', '--porcelain').trim(), '', 'the local env file is ignored');
  passThenReuse(t, 'T-A34-I1', repo, ['test/api.test.ts']);
  fs.writeFileSync(local, 'VITE_API_URL=http://a34-secret-host.invalid:3000\n');
  staleRerunFails(t, 'T-A34-I1 edit', gateRun(repo), 'test/api.test.ts');
  // deleted: .env.test applies again (https): the key moves, the test reruns and passes
  fs.rmSync(local);
  const gone = gateRun(repo);
  t.diagnostic('T-A34-I1 deleted: ' + gone.out.line);
  assert.equal(resultOf(gone, 'test/api.test.ts'), 'PASS', 'the delete reruns the test: ' + gone.out.line);
  // created again with the failing value
  fs.writeFileSync(local, 'VITE_API_URL=http://a34-secret-host.invalid:3000\n');
  staleRerunFails(t, 'T-A34-I1 created', gateRun(repo), 'test/api.test.ts');
  // digests only: no byte of the value under the store. The FAIL row's failure text quotes the received value (toMatch),
  // so it must show the redaction marker in its place
  const store = path.join(repo.dir, '.git', 'do-it');
  const failures = path.join(store, 'gate-results', 'failures');
  const texts = fs.existsSync(failures) ? fs.readdirSync(failures).map((n) => fs.readFileSync(path.join(failures, n), 'utf8')) : [];
  assert.ok(texts.some((x) => x.includes('[env:VITE_API_URL]')), 'the stored failure text carries the redaction marker: ' + JSON.stringify(texts.map((x) => x.slice(0, 300))));
  const hits = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (fs.readFileSync(p).includes('a34-secret-host')) hits.push(p); } };
  walk(store);
  assert.deepEqual(hits, [], 'the env value is not stored');
});

test('T-A34-C [REAL] vitest: NARROW and WIDE: the first run is reused by the second, an un-ignored .do-it/ write and an inert edit keep full reuse, a normal edit reruns all, a FAILed test always reruns', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = vtRepo(real, {
    'src/h.ts': 'export const h = 1;\n',
    'test/a.test.ts': "import { expect, test } from 'vitest';\nimport { h } from '../src/h';\n\ntest('a', () => { expect(h).toBe(1); });\n",
    'data/w.txt': 'w\n',
    'test/w.test.ts': "import fs from 'node:fs';\nimport path from 'node:path';\nimport { expect, test } from 'vitest';\n\nconst n = ['w', 'txt'].join('.');\n"
      + "test('w', () => { expect(fs.readFileSync(path.join(__dirname, '..', 'data', n), 'utf8')).toBe('w\\n'); });\n",
    'test/x.test.ts': "import { expect, test } from 'vitest';\n\ntest('x', () => { expect(1).toBe(2); });\n",
    'README.md': 'one\n',
    'docs/notes.md': 'one\n',
    '.do-it/settings.json': JSON.stringify({ version: 1, gates: { inert: ['docs/**'] } }) + '\n',
  });
  const r1 = gateRun(repo);
  assert.equal(resultOf(r1, 'test/a.test.ts'), 'PASS', r1.out.line + r1.stderr.slice(-1500));
  assert.equal(resultOf(r1, 'test/w.test.ts'), 'PASS');
  assert.equal(resultOf(r1, 'test/x.test.ts'), 'FAIL');
  assert.equal(r1.finishes.find((x) => x.file === 'test/w.test.ts').components.class, 'WIDE', 'w is WIDE');
  assert.equal(r1.finishes.find((x) => x.file === 'test/a.test.ts').components.class, 'NARROW', 'a is NARROW');
  const fullReuse = (id, run) => {
    t.diagnostic(id + ': ' + run.out.line);
    assert.deepEqual([...run.ran].sort(), ['test/x.test.ts'], id + ': only the FAILed test runs: ' + run.out.line);
    assert.equal(resultOf(run, 'test/x.test.ts'), 'FAIL');
    assert.equal(run.out.reused, 2, run.out.line);
  };
  fullReuse('first run reused', gateRun(repo));
  write(repo, '.do-it/state/counter.json', '{"n":1}\n');
  write(repo, 'src/.do-it/x.json', '{}\n');
  assert.match(repo.git('status', '--porcelain', '--untracked-files=all'), /\.do-it\/state\/counter\.json/, '.do-it/ is not ignored here');
  fullReuse('.do-it write', gateRun(repo));
  commitEdit(repo, { 'docs/notes.md': 'two\n' });
  fullReuse('inert edit', gateRun(repo));
  commitEdit(repo, { 'README.md': 'two\n' });
  const edit = gateRun(repo);
  t.diagnostic('normal edit: ' + edit.out.line);
  assert.equal(edit.out.reused, 0, 'a normal edit reruns every test: ' + edit.out.line);
  for (const f of ['test/a.test.ts', 'test/w.test.ts', 'test/x.test.ts']) assert.ok(edit.ran.has(f), f + ' reran');
});

