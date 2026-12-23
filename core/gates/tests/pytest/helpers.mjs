// Test helpers of epic A2 (pytest plugin): fixture repository, run directory and manifest for the pytest runner, the
// DO_IT_REAL_PYTHON locator, a pytest/xdist driver and the plugin-core driver. Pilot data comes only from env (X3).
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gateFpManifestBuild, gateFpManifestWrite, gateFpRunDir, gateFpSpine } from '../../../spine/src/gate-fingerprint.mjs';
import { gateProcStart } from '../../../spine/src/gate-signals.mjs';
import { gateVerdictSpineComponents, gateVerdictSpineDump } from '../../../spine/src/gate-verdict.mjs';
import {
  ADAPTERS, DECIDE_COUNT, FAKE_DECIDE_CMD, REPO_ROOT, appendRow, cleanup as baseCleanup, gitEnv, newRunId, nowIso, readJson, storeRows, tmpDir, trackDir, waitFor,
} from '../helpers.mjs';

export { appendRow, nowIso, readJson, storeRows, tmpDir, trackDir, waitFor, newRunId };
export const HERE = path.dirname(new URL(import.meta.url).pathname);
export const PY_ADAPTER = path.join(ADAPTERS, 'pytest');
export const PLUGIN = path.join(PY_ADAPTER, 'do_it_gate.py');
export const DRIVER = path.join(HERE, 'py-driver.py');
export const FIXTURE = path.join(HERE, '..', 'fixtures', 'pytest-xdist');
export const REAL_DECIDE_BUNDLE = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');
export { REPO_ROOT, ADAPTERS };

// == children and cleanup ==
const groups = new Set();
export function cleanup() {
  for (const pid of groups) { try { process.kill(-pid, 'SIGKILL'); } catch { /* gone */ } }
  groups.clear();
  baseCleanup();
}

// == the real runner (A11) ==
export function realPython() {
  const v = process.env.DO_IT_REAL_PYTHON;
  if (!v) return null;
  try {
    return fs.statSync(v).isFile() || fs.statSync(v).isSymbolicLink() ? v : null;
  } catch {
    return null;
  }
}

// A [REAL] case without its runner reports IMPLEMENTED-NOT-VERIFIED and skips: never a pass (CONTRACT §7).
export function needReal(t) {
  const r = realPython();
  if (r) return { python: r };
  const msg = 'IMPLEMENTED-NOT-VERIFIED: DO_IT_REAL_PYTHON is unset or its target is missing';
  process.stdout.write(msg + '\n');
  t.skip(msg);
  return null;
}

// The interpreter of the stdlib-only cases: the real one when set, else python3 on PATH.
export function stdPython() {
  return realPython() || 'python3';
}

// The plugin core under a stdlib-only interpreter (-I): one JSON request in, one JSON answer out.
export function pyDriver(req, o) {
  const adapter = (o && o.adapterDir) || PY_ADAPTER;
  const r = cp.spawnSync(stdPython(), ['-I', DRIVER, adapter], { input: JSON.stringify(req), encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error('py-driver ' + req.op + ' failed: ' + r.stderr);
  return { ...JSON.parse(r.stdout), stderr: r.stderr };
}

// == repositories ==
export function mkPyRepo(o) {
  const dir = tmpDir('a2-repo-');
  const home = tmpDir('a2-home-');
  const env = gitEnv(home);
  const git = (...args) => cp.execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  fs.cpSync((o && o.fixture) || FIXTURE, dir, { recursive: true, filter: (s) => !s.includes('__pycache__') });
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
  const store = path.join(tmpDir('a2-store-'), 'gate-results');
  const state = tmpDir('a2-state-');
  return { dir, home, env, git, store, state };
}

export function write(repo, rel, content) {
  const f = path.join(repo.dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
}

// == run ids, run directory, manifest (the pytest runner) ==
export function mkManifest(repo, o) {
  const opts = o || {};
  const runId = opts.runId || newRunId();
  const python = realPython() || 'python3';
  const spine = gateFpSpine({
    repo: repo.dir, runner: 'pytest', env: repo.env, python, store: { backend: 'local', dir: repo.store }, adaptersDir: opts.adaptersDir || ADAPTERS,
    reuse: { always_run: opts.alwaysRun || [], never_reuse: [], env: opts.envNames || [], env_files: [], core: [] },
    argv: opts.argv || [], log: () => {},
  });
  if (spine.reason) throw new Error('spine unavailable: ' + spine.reason);
  const runDir = gateFpRunDir(runId);
  fs.mkdirSync(runDir, { recursive: true });
  trackDir(runDir);
  const manifest = gateFpManifestBuild(spine, { run_id: runId, scope: 'push', leg: 'unit', clean: !!opts.clean, argv: opts.argv || [], store_dir: repo.store });
  manifest.runner = 'pytest';
  gateFpManifestWrite(runDir, manifest);
  fs.writeFileSync(path.join(runDir, 'spine.json'), JSON.stringify({
    schema: 'do-it-gate-spine-run/1', owner: { pid: process.pid, pid_start: null }, run_id: runId, phase: 'main',
    scope: 'push', leg: 'unit', clean: !!opts.clean, resume: !!opts.resume, runner: 'pytest',
    runner_version: null, argv: opts.argv || [], store_dir: repo.store, repo: spine.repo, solo: [], spine: gateVerdictSpineDump(spine),
  }));
  return { runId, runDir, manifest, spine, manifestFile: path.join(runDir, 'manifest.json'), components: gateVerdictSpineComponents(spine) };
}

// decide: the real `do-it gate decide` through the call counter, except for the stand-in's failure-injection modes.
export function decideEntry(env) {
  if (env && env.FAKE_DECIDE_MODE) return { cmd: FAKE_DECIDE_CMD, real: '' };
  return { cmd: JSON.stringify([process.execPath, DECIDE_COUNT]), real: JSON.stringify([process.execPath, REAL_DECIDE_BUNDLE, 'gate', 'decide']) };
}

export const PLANTED_ENV = { FIXTURE_PLANTED: '1' };

// o: {real, paths, args, n, dist, planted, resume, clean, env, runId, killWhen(ctx), alwaysRun, adapterDir, manifestOption, timeoutMs, noManifest}
// => {code, signal, killed, stdout, stderr, runId, runDir, report, keys, runList, decision, selected, decideCalls, rows, finishes, starts}
export async function runPytest(repo, o) {
  const opts = o || {};
  const alwaysRun = opts.alwaysRun === undefined ? ['tests/test_guard.py'] : opts.alwaysRun;
  const m = mkManifest(repo, { runId: opts.runId, clean: opts.clean, resume: opts.resume, alwaysRun, argv: opts.args || [] });
  const callsFile = path.join(m.runDir, 'decide-calls');
  const n = opts.n === undefined ? 3 : opts.n;
  const argv = [
    '-m', 'pytest', '-p', 'do_it_gate', '-p', 'no:cacheprovider', '-q',
    ...(n ? ['-n', String(n), '--dist', opts.dist || 'load'] : []),
    ...(opts.manifestOption ? ['--do-it-manifest', m.manifestFile] : []),
    ...(opts.paths || []), ...(opts.args || []),
  ];
  const dec = decideEntry(opts.env);
  const env = {
    ...gitEnv(repo.home),
    PYTHONPATH: opts.adapterDir || PY_ADAPTER, PYTHONDONTWRITEBYTECODE: '1',
    ...(opts.noManifest || opts.manifestOption ? {} : { DO_IT_GATE_MANIFEST: m.manifestFile }),
    DO_IT_GATE_DECIDE: dec.cmd, A1_DECIDE_ENTRY: dec.real, FAKE_DECIDE_COUNT_FILE: callsFile,
    FIXTURE_STATE_DIR: repo.state, ...(opts.planted ? PLANTED_ENV : {}), ...(opts.resume ? { FAKE_DECIDE_RESUME: '1' } : {}),
    ...(opts.env || {}),
  };
  const child = cp.spawn(opts.real.python, argv, { cwd: repo.dir, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  groups.add(child.pid);
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
  appendRow(repo, {
    schema: 'do-it-gate-result/1', type: 'run_start', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit',
    pid: child.pid, pid_start: gateProcStart(child.pid), clean: !!opts.clean, components: m.components,
  });
  const ctx = { ...m, repo, child, rows: () => storeRows(repo).filter((r) => r.run_id === m.runId) };
  let killed = false;
  const guard = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* done */ } }, opts.timeoutMs || 240000);
  if (opts.killWhen) {
    await waitFor(() => opts.killWhen(ctx), opts.timeoutMs || 240000, 'kill condition');
    killed = true;
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* done */ }
  }
  const { code, signal } = await exited;
  clearTimeout(guard);
  // a SIGKILLed process group leaves nothing behind; a clean exit leaves nothing either, but sweep the group anyway
  try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
  groups.delete(child.pid);
  const report = readJson(path.join(m.runDir, 'runner-report.json'));
  if (!killed) {
    appendRow(repo, {
      schema: 'do-it-gate-result/1', type: 'run_end', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit',
      tainted: !!(report && report.tainted), reason: report && report.reason ? report.reason : null,
      verdict: code === 0 ? 'GATE_PASS_FRESH' : 'GATE_FAIL',
    });
  }
  let calls = 0;
  try { calls = fs.readFileSync(callsFile, 'utf8').split('\n').filter(Boolean).length; } catch { calls = 0; }
  const rows = ctx.rows();
  return {
    code, signal, killed, stdout, stderr, runId: m.runId, runDir: m.runDir, report, manifest: m.manifest,
    keys: readJson(path.join(m.runDir, 'keys.json')), runList: readJson(path.join(m.runDir, 'run-list.json')),
    decision: readJson(path.join(m.runDir, 'decision.json')), selected: readJson(path.join(m.runDir, 'selected.json')), decideCalls: calls, rows,
    finishes: rows.filter((r) => r.type === 'finish'), starts: rows.filter((r) => r.type === 'start'),
  };
}

export function runListFiles(res) {
  const l = res.runList;
  const list = Array.isArray(l) ? l : l && l.files ? l.files : [];
  return list.map((e) => (typeof e === 'string' ? e : e.file)).sort();
}

export const finishFiles = (res) => res.finishes.map((r) => r.file).sort();
export const TESTS = ['tests/test_guard.py', ...Array.from({ length: 12 }, (_, i) => 'tests/test_t' + String(i + 1).padStart(2, '0') + '.py')];
export const NON_GUARD = TESTS.slice(1);
