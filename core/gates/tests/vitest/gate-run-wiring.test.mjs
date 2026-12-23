// `gate run --runner vitest` wiring of the descriptor `select` entry (do-it 1.3.0): run_start, select with the runner's
// own arguments, its lines as file filters, no runner when every file is reused, fail toward running on a select failure.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, gitEnv, tmpDir } from '../helpers.mjs';
import { cleanup, mkVtRepo, needReal, write } from './helpers.mjs';

after(cleanup);
const BUNDLE = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');

function gateRun(repo, env, extra) {
  return cp.spawnSync(process.execPath, [BUNDLE, 'gate', 'run', '--scope', 'edit', '--runner', 'vitest', ...(extra || [])], {
    cwd: repo.dir, env: { ...gitEnv(repo.home), FIXTURE_VITE_CACHE: repo.cache, ...(env || {}) }, encoding: 'utf8', timeout: 300000,
  });
}
const lineOf = (r) => r.stdout.split('\n').find((l) => /^\[(FRESH|COMPOSED|FAIL)/.test(l)) || '';

test('T-WIRE-vitest [REAL] gate run --runner vitest: FRESH, then COMPOSED with every file reused (exit 0), then an edit reruns every file (A34)', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const first = gateRun(repo);
  assert.equal(first.status, 0, first.stdout + first.stderr.slice(-800));
  assert.match(lineOf(first), /^\[FRESH edit: 8\/8 files PASS/);
  const second = gateRun(repo);
  assert.equal(second.status, 0, second.stdout + second.stderr.slice(-800));
  // every file reused (the WIDE file too: the tree is unchanged): no runner started, exit 0, the line says 8 reused / 0 ran now
  assert.match(lineOf(second), /^\[COMPOSED edit: 8\/8 files PASS · 8 reused from 1 run .*· 0 ran now/, lineOf(second));
  const again = gateRun(repo, null, ['--json']);
  const aj = JSON.parse(again.stdout.slice(again.stdout.indexOf('{')));
  assert.equal(aj.all_reused, true);
  assert.equal(aj.tainted, false);
  assert.equal(aj.runner_exit, 0);
  assert.ok(!/runner report missing/.test(second.stdout + second.stderr));
  write(repo, 'src/m3.ts', fs.readFileSync(path.join(repo.dir, 'src/m3.ts'), 'utf8') + '// edited\n');
  const third = gateRun(repo, null, ['--json']);
  assert.equal(third.status, 0, third.stdout + third.stderr.slice(-800));
  const j = JSON.parse(third.stdout.slice(third.stdout.indexOf('{')));
  // A34 (was: 3 ran, 5 reused): the edit moves the whole-tree digest on every key, NARROW and WIDE
  assert.equal(j.ran_now, 8, JSON.stringify({ ran: j.ran_now, reused: j.reused }));
  assert.equal(j.reused, 0);
  assert.equal(j.all_reused, false);
  console.log('T-WIRE-vitest ' + lineOf(second));
});

// == stand-in runner: a selection helper that exits 1, prints nothing, or prints a list ==
function stubAdapters(selectBody) {
  const root = tmpDir('wire-adapters-');
  const dir = path.join(root, 'stub');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'run.mjs'), "import fs from 'node:fs';\nfs.writeFileSync(process.env.STUB_ARGV, JSON.stringify(process.argv.slice(2)));\n");
  fs.writeFileSync(path.join(dir, 'select.mjs'), "import fs from 'node:fs';\nfs.writeFileSync(process.env.STUB_SELECT_ARGV, JSON.stringify(process.argv.slice(2)));\n" + selectBody + '\n');
  fs.writeFileSync(path.join(dir, 'adapter.json'), JSON.stringify({
    runner: 'stub', version: 1, files: ['run.mjs', 'select.mjs'], command: ['{node}', '{adapter}/run.mjs'], inject: ['--inject'], solo: [], select: ['{node}', '{adapter}/select.mjs'],
  }));
  return root;
}

function stubRun(selectBody, extra) {
  const adapters = stubAdapters(selectBody);
  const dir = tmpDir('wire-repo-');
  const home = tmpDir('wire-home-');
  const env = gitEnv(home);
  cp.execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  const argvFile = path.join(tmpDir('wire-out-'), 'argv.json');
  const selFile = path.join(path.dirname(argvFile), 'select-argv.json');
  const r = cp.spawnSync(process.execPath, [BUNDLE, 'gate', 'run', '--scope', 'edit', '--runner', 'stub', ...(extra || []), '--', '--flag', 'x'], {
    cwd: dir, env: { ...env, DO_IT_GATE_ADAPTERS: adapters, STUB_ARGV: argvFile, STUB_SELECT_ARGV: selFile }, encoding: 'utf8', timeout: 120000,
  });
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  return { r, runner: read(argvFile), select: read(selFile) };
}

test('T-WIRE-select exit 1 (select failed): the runner starts with NO filters, so every file runs', () => {
  const out = stubRun('process.exit(1);');
  assert.ok(out.runner, 'the runner started: ' + out.r.stderr.slice(-400));
  assert.deepEqual(out.runner.filter((x) => x.endsWith('.test.js')), []);
  assert.deepEqual(out.runner, ['--flag', 'x', '--inject']);
  assert.deepEqual(out.select.slice(-3), ['--', '--flag', 'x'], 'select gets the runner args after --');
});

test('T-WIRE-select prints files: they become the runner file filters; empty output starts no runner and expects no runner report', () => {
  const listed = stubRun("process.stdout.write('t/a.test.js\\nt/b.test.js\\n');");
  assert.deepEqual(listed.runner, ['--flag', 'x', '--inject', 't/a.test.js', 't/b.test.js']);
  const empty = stubRun('');
  assert.equal(empty.runner, null, 'no runner starts when select prints nothing');
  assert.ok(!/runner report missing/.test(empty.r.stdout + empty.r.stderr), empty.r.stdout);
});
