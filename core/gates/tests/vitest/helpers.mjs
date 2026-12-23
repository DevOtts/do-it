// Test helpers of epic A3 (vitest reporter): fixture repository, run directory and manifest for the vitest runner, the
// DO_IT_REAL_VITEST locator, a select-then-run driver and an in-process module-graph stand-in. Pilot data comes only from
// env (X3); nothing here names a consumer.
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gateFpManifestBuild, gateFpManifestWrite, gateFpRunDir, gateFpSpine } from '../../../spine/src/gate-fingerprint.mjs';
import { gateProcStart } from '../../../spine/src/gate-signals.mjs';
import { gateVerdictSpineComponents, gateVerdictSpineDump } from '../../../spine/src/gate-verdict.mjs';
import {
  ADAPTERS, DECIDE_COUNT, FAKE_DECIDE_CMD, REPO_ROOT, appendRow, cleanup as baseCleanup, gitEnv, newRunId, nowIso, readJson, sha256Of, storeRows, tmpDir, trackDir, waitFor,
} from '../helpers.mjs';

export { appendRow, nowIso, readJson, sha256Of, storeRows, tmpDir, trackDir, waitFor, newRunId, gitEnv, REPO_ROOT, ADAPTERS };
export const HERE = path.dirname(new URL(import.meta.url).pathname);
export const VT_ADAPTER = path.join(ADAPTERS, 'vitest');
export const REPORTER = path.join(VT_ADAPTER, 'reporter.mjs');
export const SELECT = path.join(VT_ADAPTER, 'select.mjs');
export const COMMON = path.join(VT_ADAPTER, 'common.mjs');
export const CLOSURE = path.join(VT_ADAPTER, 'closure.mjs');
export const FIXTURE = path.join(HERE, '..', 'fixtures', 'vitest-8');
export const REAL_DECIDE_BUNDLE = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');
export const TESTS = Array.from({ length: 8 }, (_, i) => 'test/t' + (i + 1) + '.test.ts');
export const NEVER = 'test/t8.test.ts';
export const expectedClosures = () => readJson(path.join(FIXTURE, 'expected-closures.json'));

// == children and cleanup ==
const groups = new Set();
export function cleanup() {
  for (const pid of groups) { try { process.kill(-pid, 'SIGKILL'); } catch { /* gone */ } }
  groups.clear();
  baseCleanup();
}

// == the real runner (A11) ==
// DO_IT_REAL_VITEST is a vitest binary (node_modules/.bin/vitest) or a directory holding node_modules. => {bin, nodeModules} | null.
export function realVitest() {
  const v = process.env.DO_IT_REAL_VITEST;
  if (!v) return null;
  try {
    let bin = v;
    if (fs.statSync(v).isDirectory()) bin = path.join(v, 'node_modules', '.bin', 'vitest');
    const real = fs.realpathSync(bin);
    const i = real.lastIndexOf(path.sep + 'node_modules' + path.sep);
    if (i < 0) return null;
    return { bin: real, nodeModules: real.slice(0, i) + path.sep + 'node_modules' };
  } catch {
    return null;
  }
}

// A [REAL] case without its runner reports IMPLEMENTED-NOT-VERIFIED and skips: never a pass (CONTRACT §7).
export function needReal(t) {
  const r = realVitest();
  if (r) return r;
  const msg = 'IMPLEMENTED-NOT-VERIFIED: DO_IT_REAL_VITEST is unset or its target is missing';
  process.stdout.write(msg + '\n');
  t.skip(msg);
  return null;
}

// == repositories ==
// o: {real} links the real runner's node_modules (read-only for us: vite's cache is redirected by the fixture config).
export function mkVtRepo(o) {
  const dir = tmpDir('a3-repo-');
  const home = tmpDir('a3-home-');
  const env = gitEnv(home);
  const git = (...args) => cp.execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  fs.cpSync(FIXTURE, dir, { recursive: true });
  if (o && o.real) fs.symlinkSync(o.real.nodeModules, path.join(dir, 'node_modules'));
  fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules\n.vite-cache\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
  const store = path.join(tmpDir('a3-store-'), 'gate-results');
  const cache = tmpDir('a3-vitecache-');
  return { dir, home, env, git, store, cache };
}

export function write(repo, rel, content) {
  const f = path.join(repo.dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
}

// == run directory and manifest (the vitest runner) ==
export function mkManifest(repo, o) {
  const opts = o || {};
  const runId = opts.runId || newRunId();
  const spine = gateFpSpine({
    repo: repo.dir, runner: 'vitest', env: repo.env, store: { backend: 'local', dir: repo.store }, adaptersDir: ADAPTERS,
    reuse: { always_run: opts.alwaysRun || [], never_reuse: [], env: opts.envNames || [], env_files: [], core: [] },
    argv: opts.argv || [], log: () => {},
  });
  if (spine.reason) throw new Error('spine unavailable: ' + spine.reason);
  const runDir = gateFpRunDir(runId);
  fs.mkdirSync(runDir, { recursive: true });
  trackDir(runDir);
  const manifest = gateFpManifestBuild(spine, { run_id: runId, scope: 'push', leg: 'unit', clean: !!opts.clean, argv: opts.argv || [], store_dir: repo.store });
  gateFpManifestWrite(runDir, manifest);
  fs.writeFileSync(path.join(runDir, 'spine.json'), JSON.stringify({
    schema: 'do-it-gate-spine-run/1', owner: { pid: process.pid, pid_start: null }, run_id: runId, phase: 'main',
    scope: 'push', leg: 'unit', clean: !!opts.clean, resume: !!opts.resume, runner: 'vitest',
    runner_version: null, argv: opts.argv || [], store_dir: repo.store, repo: spine.repo, solo: [], spine: gateVerdictSpineDump(spine),
  }));
  return { runId, runDir, manifest, spine, manifestFile: path.join(runDir, 'manifest.json'), components: gateVerdictSpineComponents(spine) };
}

// decide: the real `do-it gate decide` through the call counter, except for the stand-in's failure-injection modes.
export function decideEntry(env) {
  if (env && env.FAKE_DECIDE_MODE) return { cmd: FAKE_DECIDE_CMD, real: '' };
  return { cmd: JSON.stringify([process.execPath, DECIDE_COUNT]), real: JSON.stringify([process.execPath, REAL_DECIDE_BUNDLE, 'gate', 'decide']) };
}

export const NEVER_GLOBS = [NEVER];

function runEnv(repo, m, opts, callsFile) {
  const dec = decideEntry(opts.env);
  return {
    ...gitEnv(repo.home),
    DO_IT_GATE_MANIFEST: m.manifestFile, DO_IT_GATE_DECIDE: dec.cmd, A1_DECIDE_ENTRY: dec.real, FAKE_DECIDE_COUNT_FILE: callsFile,
    FIXTURE_VITE_CACHE: repo.cache, ...(opts.planted ? { FIXTURE_PLANTED: '1' } : {}), ...(opts.resume ? { FAKE_DECIDE_RESUME: '1' } : {}),
    ...(opts.env || {}),
  };
}

// Runs `select.mjs` the way `gate run` would. => {code, stdout, stderr, list}
export function runSelect(repo, m, o) {
  const opts = o || {};
  const callsFile = path.join(m.runDir, 'decide-calls');
  const args = [SELECT, '--cwd', repo.dir, ...(opts.filesFrom ? ['--files-from', opts.filesFrom] : []), '--', ...(opts.args || [])];
  const r = cp.spawnSync(process.execPath, args, { cwd: repo.dir, env: runEnv(repo, m, opts, callsFile), encoding: 'utf8', timeout: 180000 });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, list: r.stdout.split('\n').filter(Boolean) };
}

// o: {real, planted, resume, clean, env, runId, killWhen(ctx), alwaysRun, timeoutMs, args, selectOnly, filesFrom, runEnd}
// A run owner process stands in for the runner pid of run_start and is killed when the run is over (a dead owner is what
// makes the rows of a killed run reusable under --resume).
// => {code, signal, killed, stdout, stderr, runId, runDir, report, keys, runList, decision, selected, decideCalls, rows, finishes, starts, list, selectRes}
export async function runVitest(repo, o) {
  const opts = o || {};
  const alwaysRun = opts.alwaysRun === undefined ? NEVER_GLOBS : opts.alwaysRun;
  const args = opts.args || [];
  const m = mkManifest(repo, { runId: opts.runId, clean: opts.clean, resume: opts.resume, alwaysRun, argv: args });
  const callsFile = path.join(m.runDir, 'decide-calls');
  const owner = cp.spawn(process.execPath, ['-e', 'setTimeout(function(){}, 600000)'], { stdio: 'ignore', detached: true });
  groups.add(owner.pid);
  appendRow(repo, {
    schema: 'do-it-gate-result/1', type: 'run_start', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit',
    pid: owner.pid, pid_start: gateProcStart(owner.pid), clean: !!opts.clean, components: m.components,
  });
  const ctx = { ...m, repo, rows: () => storeRows(repo).filter((r) => r.run_id === m.runId) };
  const selectRes = runSelect(repo, m, { ...opts, args });
  const list = selectRes.code === 0 ? selectRes.list : null;
  let code = 0;
  let signal = null;
  let killed = false;
  let stdout = '';
  let stderr = '';
  if (opts.selectOnly || (list && list.length === 0)) {
    // select only, or every file reused: no runner starts (an empty list would mean "no filter")
  } else {
    const argv = [opts.real.bin, 'run', '--reporter=' + REPORTER, '--passWithNoTests', ...args, ...(list || [])];
    const child = cp.spawn(process.execPath, argv, { cwd: repo.dir, env: runEnv(repo, m, opts, callsFile), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    groups.add(child.pid);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    const exited = new Promise((resolve) => child.on('close', (c, s) => resolve({ code: c, signal: s })));
    const guard = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* done */ } }, opts.timeoutMs || 240000);
    if (opts.killWhen) {
      await waitFor(() => opts.killWhen(ctx), opts.timeoutMs || 240000, 'kill condition');
      killed = true;
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* done */ }
    }
    const r = await exited;
    code = r.code;
    signal = r.signal;
    clearTimeout(guard);
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
    groups.delete(child.pid);
  }
  // reap the owner before the next select: a zombie still answers kill(pid, 0), and decide would see a live run
  const ownerGone = new Promise((resolve) => { owner.once('exit', resolve); });
  try { process.kill(-owner.pid, 'SIGKILL'); } catch { /* gone */ }
  await ownerGone;
  groups.delete(owner.pid);
  const report = readJson(path.join(m.runDir, 'runner-report.json'));
  // the rows the reporter itself wrote
  const rows = ctx.rows();
  if (!killed) {
    // the harness composes run_end from the runner report the way `gate run` does; opts.runEnd overrides it (controls)
    appendRow(repo, {
      schema: 'do-it-gate-result/1', type: 'run_end', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit',
      tainted: !!(report && report.tainted), reason: report && report.reason ? report.reason : null,
      verdict: code === 0 ? 'GATE_PASS_FRESH' : 'GATE_FAIL', ...(opts.runEnd || {}),
    });
  }
  let calls = 0;
  try { calls = fs.readFileSync(callsFile, 'utf8').split('\n').filter(Boolean).length; } catch { calls = 0; }
  return {
    code, signal, killed, stdout, stderr, runId: m.runId, runDir: m.runDir, report, manifest: m.manifest, list, selectRes,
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

// == in-process stand-ins (no vitest process) ==
// A TestModule with the surface the reporter reads. cases: [{state, mode}]; graph: Map id -> [imported ids].
export function fakeModule(o) {
  const cases = (o.cases || []).map((c, i) => ({
    fullName: 'case ' + i, options: { mode: c.mode || 'run' }, result: () => ({ state: c.state, errors: c.errors }), diagnostic: () => ({ retryCount: c.retry || 0, flaky: !!c.flaky }),
  }));
  return {
    moduleId: o.moduleId, relativeModuleId: o.rel || path.basename(o.moduleId),
    state: () => o.state, errors: () => o.errors || [],
    diagnostic: () => ({ duration: o.duration === undefined ? 12 : o.duration }),
    children: { allTests: function* (st) { for (const c of cases) if (!st || c.result().state === st) yield c; } },
    viteEnvironment: o.graph ? { moduleGraph: fakeGraph(o.graph) } : undefined,
  };
}

export function fakeGraph(edges) {
  const nodes = new Map();
  const node = (id) => {
    if (!nodes.has(id)) nodes.set(id, { id, file: id, importedModules: new Set() });
    return nodes.get(id);
  };
  for (const [id, deps] of edges instanceof Map ? edges : Object.entries(edges)) {
    const n = node(id);
    for (const d of deps) n.importedModules.add(node(d));
  }
  return { getModuleById: (id) => nodes.get(id) };
}

// A module graph for a fixture test file from expected-closures.json (a flat graph: the test imports every member).
export function graphFor(repo, rel) {
  const exp = expectedClosures().closures[rel];
  const abs = (r) => path.join(repo.dir, r);
  return { [abs(rel)]: exp.map(abs) };
}

// The closure sidecars of a repo's store: [{file, sidecar}].
export function walkSidecars(repo) {
  const dir = path.join(repo.store, 'closures');
  let names = [];
  try { names = fs.readdirSync(dir); } catch { names = []; }
  return names.filter((n) => n.endsWith('.json')).map((n) => ({ name: n, sidecar: readJson(path.join(dir, n)) }));
}

// Seeds an all-PASS store without a vitest process: the reporter driven in-process, one fake module per listed file
// (a flat graph from expected-closures.json), then run_end. => {runId, runDir}
export async function seedAllPass(repo, files, o) {
  const opts = o || {};
  const m = mkManifest(repo, { alwaysRun: opts.alwaysRun === undefined ? NEVER_GLOBS : opts.alwaysRun });
  appendRow(repo, {
    schema: 'do-it-gate-result/1', type: 'run_start', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit',
    pid: process.pid, pid_start: null, clean: false, components: m.components,
  });
  // select before the run, as the real flow does: the reporter keys its rows with decide's claim digest
  const filesFrom = path.join(m.runDir, 'seed-files.json');
  fs.writeFileSync(filesFrom, JSON.stringify(files || TESTS));
  const sel = runSelect(repo, m, { filesFrom });
  if (sel.code !== 0) throw new Error('seed select failed: ' + sel.stderr);
  const { default: Reporter } = await import(REPORTER + '?seed=' + m.runId);
  const rep = new Reporter({ env: { ...process.env, DO_IT_GATE_MANIFEST: m.manifestFile }, cwd: repo.dir });
  rep.onInit({ config: { root: repo.dir } });
  const mods = [];
  for (const f of files || TESTS) {
    const mod = fakeModule({ moduleId: path.join(repo.dir, f), state: 'passed', cases: [{ state: 'passed' }], graph: graphFor(repo, f) });
    rep.onTestModuleStart(mod);
    rep.onTestModuleEnd(mod);
    mods.push(mod);
  }
  rep.onTestRunEnd(mods, [], 'passed');
  appendRow(repo, { schema: 'do-it-gate-result/1', type: 'run_end', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit', tainted: false, reason: null, verdict: 'GATE_PASS_FRESH' });
  return { runId: m.runId, runDir: m.runDir };
}

// A fresh run (manifest + run_start) for select-only calls without a runner. => the mkManifest result.
export function startRun(repo, o) {
  const opts = o || {};
  const m = mkManifest(repo, { alwaysRun: opts.alwaysRun === undefined ? NEVER_GLOBS : opts.alwaysRun, resume: opts.resume });
  appendRow(repo, {
    schema: 'do-it-gate-result/1', type: 'run_start', run_id: m.runId, at: nowIso(), scope: 'push', leg: 'unit',
    pid: process.pid, pid_start: null, clean: false, components: m.components,
  });
  return m;
}

// Drives the reporter in-process over fake modules [{rel, state, errors, cases}] (each file written into the repo, flat empty
// graph) under a fresh run. => {rows (finish rows by file), report}
export async function driveModules(repo, specs) {
  const m = startRun(repo, { alwaysRun: [] });
  const { default: Reporter } = await import(REPORTER);
  const rep = new Reporter({ env: { ...process.env, DO_IT_GATE_MANIFEST: m.manifestFile }, cwd: repo.dir });
  rep.onInit({ config: { root: repo.dir } });
  const mods = [];
  for (const sp of specs) {
    write(repo, sp.rel, '// synthetic ' + sp.rel + '\n');
    const abs = path.join(repo.dir, sp.rel);
    const mod = fakeModule({ moduleId: abs, state: sp.state, errors: sp.errors, cases: sp.cases, graph: { [abs]: [] } });
    rep.onTestModuleStart(mod);
    rep.onTestModuleEnd(mod);
    mods.push(mod);
  }
  rep.onTestRunEnd(mods, [], 'passed');
  const rows = storeRows(repo).filter((r) => r.run_id === m.runId && r.type === 'finish');
  return { rows: Object.fromEntries(rows.map((r) => [r.file, r])), report: readJson(path.join(m.runDir, 'runner-report.json')) };
}
