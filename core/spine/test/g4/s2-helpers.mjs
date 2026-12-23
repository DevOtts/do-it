// Shared helpers for the S2 cases (train, nightly, push, schedule): a throwaway git repository with planned slices,
// a fixture gate command whose behaviour is switched by a file, a signals fixture (the real queue, sandboxed HOME)
// and a wake recorder. Every spawned process is the built bundle (or a mutated copy of it) in a child process.
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCtx } from '../../src/ctx.mjs';
import { loadState, writeState } from '../../src/state.mjs';
import { BIN, baseEnv, mkRepo, tmp } from '../helpers.mjs';

export const G4 = path.dirname(fileURLToPath(import.meta.url));
export const TRAIN_CMD = path.join(G4, 'fixtures', 'train-cmd.mjs');
export const NORMAL = { pressure: 'normal', total_mb: 10000, avail_mb: 9000, swap_used_mb: 0, swapout_mb_per_s: 0 };
export const WARN = { ...NORMAL, pressure: 'warn' };
export const PASS_LINE = '[FRESH train: 12/12 files · reused 0 from 0 runs · ran 12 · run=g-20261106T100000Z-ab12]';
export const FAIL_LINE = '[FAIL train: 3 failed · run=g-20261106T110000Z-cd34]';

export function git(repo, args, opts) {
  return cp.execFileSync('git', args, { cwd: (opts && opts.cwd) || repo.dir, env: repo.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function commitFile(repo, name, content, msg) {
  fs.writeFileSync(path.join(repo.dir, name), content);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', msg || ('edit ' + name)]);
  return git(repo, ['rev-parse', 'HEAD']);
}

export function writeJsonFile(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

export function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function setSignals(repo, v) {
  const f = path.join(repo.aux, 'signals.json');
  fs.writeFileSync(f + '.tmp', JSON.stringify(v));
  fs.renameSync(f + '.tmp', f);
}

// opts: { slices: n (3) , gate: command | null | 'fixture' ('fixture'), settings: {...extra settings}, global: {...global settings} }
export function trainRepo(t, opts) {
  const o = opts || {};
  const repo = mkRepo({ commit: true });
  repo.aux = tmp('dit-s2-aux-');
  repo.fx = path.join(repo.aux, 'fx');
  fs.mkdirSync(repo.fx, { recursive: true });
  repo.heads = [];
  fs.writeFileSync(path.join(repo.dir, '.gitignore'), '.do-it/\nnode_modules/\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'ignore']);
  const n = o.slices === undefined ? 3 : o.slices;
  for (let i = 1; i <= n; i++) repo.heads.push(commitFile(repo, 'f' + i + '.txt', 'slice ' + i + '\n', 'slice ' + i));
  git(repo, ['update-ref', 'refs/remotes/origin/main', 'main']);
  repo.env = { ...repo.env, DO_IT_GATE_SIGNALS: path.join(repo.aux, 'signals.json'), TRAIN_FX: repo.fx };
  setSignals(repo, o.signals || NORMAL);
  const gate = o.gate === undefined || o.gate === 'fixture' ? 'node ' + JSON.stringify(TRAIN_CMD) + ' ' + JSON.stringify(repo.fx) : o.gate;
  const settings = { gates: { on_train_complete: gate, ...((o.settings && o.settings.gates) || {}) }, ...Object.fromEntries(Object.entries(o.settings || {}).filter(([k]) => k !== 'gates')) };
  writeJsonFile(path.join(repo.dir, '.do-it', 'settings.json'), settings);
  if (o.global) writeJsonFile(path.join(repo.home, '.do-it', 'settings.json'), o.global);
  const started = real(repo, ['start', '--preset', 'feature', '--request', 'ship the train']);
  if (started.code !== 0) throw new Error('start failed: ' + started.stdout + started.stderr);
  repo.runId = started.out.run_id;
  setMode(repo, 'pass');
  if (t) t.after(() => cleanup(repo));
  return repo;
}

export function cleanup(repo) {
  for (const d of [repo.dir, repo.home, repo.aux]) fs.rmSync(d, { recursive: true, force: true });
}

export function setMode(repo, mode) {
  fs.writeFileSync(path.join(repo.fx, 'mode'), mode);
}

export function ranRecords(repo) {
  const f = path.join(repo.fx, 'ran.jsonl');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}

// Edits the run's state the way the conductor would (state.json plus its sidecar), in process.
export function editState(repo, fn) {
  const ctx = makeCtx({ cwd: repo.dir, env: repo.env });
  const state = loadState(ctx, repo.runId);
  fn(state);
  writeState(ctx, state);
  return state;
}

export function planSlices(repo, specs) {
  editState(repo, (s) => {
    s.status = 'BUILDING';
    s.slices = specs.map((x) => ({ id: x.id, status: x.status || 'DONE', lane: null, tier: null, wave: null, attempts: 0, escalations: 0 }));
  });
  specs.forEach((x, i) => {
    const results = x.results === undefined ? [{ head_sha: x.head }] : x.results;
    results.forEach((r, j) => {
      const doc = { schema: 'it-result/1', stage: 'build-it', run_id: repo.runId, slice_id: x.id, status: 'ok', exit_code: 0, ...r };
      writeJsonFile(path.join(runDir(repo), 'results', 'rec-' + x.id + '-' + j + '.json'), doc);
    });
  });
}

export function runDir(repo) {
  return path.join(repo.doIt, 'runs', repo.runId);
}

function parseLast(stdout) {
  const lines = String(stdout || '').trim().split('\n').filter(Boolean);
  try { return JSON.parse(lines[lines.length - 1]); } catch { return null; }
}

export function runBin(bin, repo, argv, extraEnv, cwd) {
  const r = cp.spawnSync(process.execPath, [bin, ...argv, '--json'], {
    cwd: cwd || repo.dir, env: { ...repo.env, ...(extraEnv || {}) }, encoding: 'utf8', timeout: 240000,
  });
  return { code: r.status, out: parseLast(r.stdout), stdout: r.stdout, stderr: r.stderr };
}

export function real(repo, argv, extraEnv, cwd) {
  return runBin(BIN, repo, argv, extraEnv, cwd);
}

export function train(repo, extra, extraEnv) {
  return real(repo, ['gate', 'train', '--run', repo.runId, ...(extra || [])], extraEnv);
}

export function board(repo) {
  const f = path.join(repo.doIt, 'finish-line.json');
  return fs.existsSync(f) ? readJsonFile(f).rows : [];
}

export function row(repo, id) {
  return board(repo).find((r) => r.id === id && r.run_id === repo.runId) || null;
}

export function events(repo) {
  const f = path.join(runDir(repo), 'events.jsonl');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}

export function trainFile(repo) {
  const f = path.join(runDir(repo), 'gate-train.json');
  return fs.existsSync(f) ? readJsonFile(f) : null;
}

export function worktrees(repo) {
  return git(repo, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree '));
}

export function gitCommonDir(repo) {
  return fs.realpathSync(path.resolve(repo.dir, git(repo, ['rev-parse', '--git-common-dir'])));
}

export function tipTree(repo) {
  return git(repo, ['rev-parse', 'refs/remotes/origin/main^{tree}']);
}

export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

export async function waitFor(pred, ms, what) {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > ms) throw new Error('timed out after ' + ms + ' ms waiting for ' + what);
    await new Promise((r) => setTimeout(r, 50));
  }
}

// A wake hook that records each call and prints a wake id.
export function wakeHook(repo) {
  const file = path.join(repo.aux, 'wake-hook.sh');
  const log = path.join(repo.aux, 'wake-calls.log');
  fs.writeFileSync(file, '#!/bin/sh\necho "$1" >> ' + JSON.stringify(log) + '\necho wake-1\n', { mode: 0o755 });
  return { file, log, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : []) };
}

export { BIN, baseEnv, tmp };
