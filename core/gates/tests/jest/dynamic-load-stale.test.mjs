// CP-02 F-1 regression on installed jest through the real `gate run` and the real `gate decide`: a spec that loads its
// dependency through an aliased `require` must rerun when that dependency changes, never compose an old PASS (G-7).
// A static-require control spec proves the second run still reuses what it may (otherwise a FRESH run proves nothing).
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, cleanup, gitEnv, needReal, tmpDir } from '../helpers.mjs';

after(cleanup);
const BIN = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');

function repoWith(real, files) {
  const dir = tmpDir('a1-dyn-');
  const home = tmpDir('a1-dyn-home-');
  const env = gitEnv(home);
  const git = (...a) => cp.execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  const all = {
    '.gitignore': '.do-it/\nnode_modules\n',
    'package.json': JSON.stringify({ name: 'a1-dyn-fixture', private: true }) + '\n',
    'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n",
    ...files,
  };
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

test('T-A1-18 [REAL] an aliased-require dependency edit reruns the spec and the gate FAILs; A34: the static control reruns too (CP-02 F-1, G-7)', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = repoWith(real, {
    'src/v.js': 'module.exports = 1;\n',
    'src/w.js': 'module.exports = 1;\n',
    'src/alias.spec.js': "const mod = require;\ntest('aliased', () => { expect(mod('./v')).toBe(1); });\n",
    'src/static.spec.js': "test('static', () => { expect(require('./w')).toBe(1); });\n",
    // A33: claims v.js, so the aliased spec must rerun through its own key, not through the unclaimed digest
    'src/claim.spec.js': "test('claim', () => { expect(require('./v')).toBeGreaterThan(0); });\n",
  });
  const r1 = gateRun(repo, real);
  assert.equal(r1.code, 0, r1.stdout + r1.stderr);
  assert.deepEqual(finishesOf(repo, r1.out.run_id).map((r) => [r.file, r.result]).sort(), [['src/alias.spec.js', 'PASS'], ['src/claim.spec.js', 'PASS'], ['src/static.spec.js', 'PASS']]);

  fs.writeFileSync(path.join(repo.dir, 'src', 'v.js'), 'module.exports = 2;\n');
  repo.git('commit', '-q', '-am', 'edit the aliased dependency');
  const r2 = gateRun(repo, real);
  const fin = finishesOf(repo, r2.out.run_id).map((r) => [r.file, r.result]).sort();
  t.diagnostic('T-A1-18 run 2: ' + (r2.out && r2.out.line));
  // A34: any edit reruns every spec, so the static control reruns too
  assert.deepEqual(fin, [['src/alias.spec.js', 'FAIL'], ['src/claim.spec.js', 'PASS'], ['src/static.spec.js', 'PASS']], 'the aliased spec ran now and failed; every other spec reran');
  assert.notEqual(r2.code, 0);
  assert.notEqual(r2.out.outcome, 'GATE_PASS_COMPOSED');
  assert.doesNotMatch(r2.out.line, /PASS ·/);
});
