import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fail } from './errors.mjs';
import { appendEvent, eventsPath } from './events.mjs';
import { adoptsUnattributed, findRow, finishLineUpsert, readFinishLine, writeFinishLine } from './finish-line.mjs';
import { BULK_READ_CAP, STATE_READ_CAP, atomicWriteJson, readJsonIfExists, readJsonRegular, readRegularFile, readText } from './fs-atomic.mjs';
import { gateQueueShellArgv } from './gate-queue.mjs';
import { gateRunBundlePath } from './gate-run.mjs';
import { packAppend, packPath } from './pack.mjs';
import { cmdPark } from './park.mjs';
import { gatesStage, loadSettings } from './settings.mjs';
import { loadState, runDir, selectRunId, writeState } from './state.mjs';

// The train gate (resumable test gates, epic S2; PRD-5 PD7-PD13; CONTRACT §2.6, §8 M4, §9 G-9, G-10, G-14).
// M4: TRAIN_OPEN -> TRAIN_INCOMPLETE | TRAIN_SKIPPED | TRAIN_GATING -> TRAIN_PASSED | TRAIN_FAILED -> (retry) | ESCALATED.
// The state is derived from gate-train.json, the board row and the event log; no new state field is stored.

export const GATE_TRAIN_WAKE_S = 1800;
export const GATE_TRAIN_ROW = 'gate-train';
export const GATE_TRAIN_SKIP_LINE = '[skip] on_train_complete: no gate declared';
const gateTrainLocks = ['package-lock.json', 'poetry.lock'];
const gateTrainVerdictRe = /^\[(COMPOSED|FRESH|FAIL) train: /;
const gateTrainSigNo = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };

export function gateTrainFile(ctx, runId) {
  return path.join(runDir(ctx, runId), 'gate-train.json');
}

export function gateTrainEvidence(runId) {
  return 'runs/' + runId + '/gate-train.json';
}

function gateTrainGit(ctx, args, cwd) {
  const r = cp.spawnSync('git', args, { cwd: cwd || ctx.repo, env: ctx.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
  return { ok: !r.error && r.status === 0, status: r.error ? null : r.status, out: String(r.stdout || '').trim(), err: String(r.stderr || '').trim() };
}

// The target: refs/remotes/origin/{branch} when it exists, else the local branch (PD8).
export function gateTrainTarget(ctx, flags) {
  if (!ctx.git) throw fail('TRAIN_NO_REPO', 1, { message: 'gate train needs a git repository' });
  let branch = typeof flags.branch === 'string' && flags.branch ? flags.branch : null;
  if (!branch) {
    const h = gateTrainGit(ctx, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
    if (h.ok && h.out.startsWith('origin/')) branch = h.out.slice('origin/'.length);
  }
  if (!branch) branch = 'main';
  if (!/^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(branch) || branch.includes('..')) throw fail('USAGE', 1, { message: 'not a usable branch name: ' + JSON.stringify(branch) });
  for (const ref of ['refs/remotes/origin/' + branch, 'refs/heads/' + branch]) {
    const c = gateTrainGit(ctx, ['rev-parse', '--verify', '-q', ref + '^{commit}']);
    if (!c.ok) continue;
    const t = gateTrainGit(ctx, ['rev-parse', '--verify', '-q', ref + '^{tree}']);
    if (!t.ok) continue;
    return { branch, ref, sha: c.out, tree: t.out };
  }
  throw fail('TRAIN_NO_BRANCH', 1, { branch, message: 'neither origin/' + branch + ' nor the local branch ' + branch + ' exists' });
}

// With no gate declared the step must still close as a visible skip (PRD-5 G-13: a project with no gates block behaves
// as before), so a branch or repository that cannot be resolved is not an error there: the record takes the current
// branch and its HEAD tree, or null outside git. A declared gate keeps the strict target above.
export function gateTrainSkipTarget(ctx, flags) {
  try {
    return gateTrainTarget(ctx, flags);
  } catch (e) {
    if (!e || (e.outcome !== 'TRAIN_NO_BRANCH' && e.outcome !== 'TRAIN_NO_REPO')) throw e;
  }
  const c = ctx.git ? gateTrainGit(ctx, ['rev-parse', '--verify', '-q', 'HEAD^{commit}']) : { ok: false };
  const t = c.ok ? gateTrainGit(ctx, ['rev-parse', '--verify', '-q', 'HEAD^{tree}']) : { ok: false };
  if (!c.ok || !t.ok) return { branch: null, ref: null, sha: null, tree: null };
  const b = gateTrainGit(ctx, ['symbolic-ref', '--short', '-q', 'HEAD']);
  return { branch: b.ok && b.out ? b.out : null, ref: 'HEAD', sha: c.out, tree: t.out };
}

// Newest result per slice that carries a non-null head_sha (by file time, ties by name).
export function gateTrainHeads(ctx, runId) {
  const dir = path.join(runDir(ctx, runId), 'results');
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { names = []; }
  const seen = new Map();
  for (const name of names) {
    let doc;
    let st;
    try {
      st = fs.statSync(path.join(dir, name));
      doc = readJsonRegular(path.join(dir, name), STATE_READ_CAP);
    } catch { continue; }
    if (!doc || typeof doc !== 'object' || typeof doc.slice_id !== 'string') continue;
    const has = typeof doc.head_sha === 'string' && doc.head_sha !== '';
    const rec = { name, mtime: st.mtimeMs, head: has ? doc.head_sha : null };
    const cur = seen.get(doc.slice_id) || [];
    cur.push(rec);
    seen.set(doc.slice_id, cur);
  }
  const heads = new Map();
  for (const [id, list] of seen) {
    const withHead = list.filter((r) => r.head !== null).sort((a, b) => (b.mtime - a.mtime) || (a.name < b.name ? 1 : -1));
    heads.set(id, withHead.length ? withHead[0].head : null);
  }
  return heads;
}

// The owner's `train-closed` answer counts only from a reply (never a default or a recommendation) (G-14).
export function gateTrainClosedByOwner(ctx, runId) {
  let pack = null;
  let doc = null;
  try { pack = readJsonIfExists(packPath(ctx, runId)); doc = readJsonIfExists(path.join(runDir(ctx, runId), 'answers.json')); } catch { return false; }
  if (!pack || !Array.isArray(pack.questions) || !doc || !Array.isArray(doc.answers)) return false;
  const asked = new Set(pack.questions.filter((q) => q.kind === 'train-closed' && q.status !== 'withdrawn').map((q) => q.n));
  return doc.answers.some((a) => asked.has(a.n) && a.source === 'reply' && String(a.answer).trim().toLowerCase() === 'closed');
}

// R12/G-14: a slice is merged only when its newest head_sha is an ancestor of the target ref. Slice DONE is never read
// as merged; a git failure counts as not merged.
export function gateTrainDetect(ctx, runId, state, target) {
  const heads = gateTrainHeads(ctx, runId);
  const slices = [];
  for (const s of state.slices || []) {
    const head = heads.has(s.id) ? heads.get(s.id) : null;
    if (!head) { slices.push({ slice_id: s.id, merged: false, head_sha: null, reason: 'no head_sha recorded' }); continue; }
    let merged = false;
    if (/^[0-9a-fA-F]{7,64}$/.test(head)) {
      const r = cp.spawnSync('git', ['merge-base', '--is-ancestor', head, target.ref], { cwd: ctx.repo, env: ctx.env, stdio: 'ignore', timeout: 60000 });
      merged = !r.error && r.status === 0;
    }
    slices.push({ slice_id: s.id, merged, head_sha: head, reason: merged ? null : 'head_sha not on ' + target.branch });
  }
  const incomplete = slices.filter((s) => !s.merged);
  const closed = incomplete.length > 0 && gateTrainClosedByOwner(ctx, runId);
  return { slices, incomplete, closed, complete: incomplete.length === 0 || closed };
}

function gateTrainLockDiffs(ctx, sha) {
  const diffs = [];
  for (const lock of gateTrainLocks) {
    const t = cp.spawnSync('git', ['show', sha + ':' + lock], { cwd: ctx.repo, env: ctx.env, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 });
    const targetHas = !t.error && t.status === 0;
    let mine = null;
    try { mine = readRegularFile(path.join(ctx.repo, lock), BULK_READ_CAP); } catch { mine = null; }
    if (!targetHas && mine === null) continue;
    if (targetHas !== (mine !== null) || !t.stdout.equals(mine)) diffs.push(lock);
  }
  return diffs;
}

function gateTrainWtRoot(ctx) {
  const c = gateTrainGit(ctx, ['rev-parse', '--git-common-dir']);
  if (!c.ok) throw fail('TRAIN_NO_REPO', 1, { message: 'cannot resolve the git common dir' });
  return path.join(path.resolve(ctx.repo, c.out), 'do-it', 'gate-wt');
}

function gateTrainAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// A scratch worktree whose owner died (SIGKILL) is residue; remove it before a new one is added.
function gateTrainSweep(ctx, root) {
  let names = [];
  try { names = fs.readdirSync(root); } catch { return; }
  for (const n of names) {
    const m = /-(\d+)$/.exec(n);
    if (!m || gateTrainAlive(Number(m[1]))) continue;
    gateTrainRemove(ctx, path.join(root, n));
  }
  gateTrainGit(ctx, ['worktree', 'prune']);
}

export function gateTrainRemove(ctx, wt) {
  try { fs.unlinkSync(path.join(wt, 'node_modules')); } catch { /* absent or a real directory: git removes it below */ }
  gateTrainGit(ctx, ['worktree', 'remove', '--force', wt]);
  try { fs.rmSync(wt, { recursive: true, force: true }); } catch { /* reported by the worktree list */ }
  gateTrainGit(ctx, ['worktree', 'prune']);
}

function gateTrainPrepare(ctx, wt, envFiles) {
  for (const rel of envFiles) {
    if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) continue;
    const src = path.join(ctx.repo, rel);
    let st;
    try { st = fs.lstatSync(src); } catch { continue; }
    if (!st.isFile()) continue;
    try {
      fs.mkdirSync(path.dirname(path.join(wt, rel)), { recursive: true });
      fs.copyFileSync(src, path.join(wt, rel));
    } catch { /* an env file that cannot be copied is simply absent in the scratch tree */ }
  }
  const nm = path.join(ctx.repo, 'node_modules');
  try {
    if (fs.statSync(nm).isDirectory() && !fs.existsSync(path.join(wt, 'node_modules'))) fs.symlinkSync(nm, path.join(wt, 'node_modules'), 'dir');
  } catch { /* no dependencies to link */ }
}

function gateTrainClip(text, n) {
  return text.length > n ? text.slice(text.length - n) : text;
}

// One re-invocation of the own entry as `gate queue ... -- sh -c command`, cwd the scratch worktree. Resolves
// { code, signal, signalled, out, err, spawn_error }. A signal to this process is forwarded to the queue, which
// ends its gate's process group (G-11); the caller then removes the worktree.
function gateTrainQueue(ctx, o) {
  return new Promise((resolve) => {
    const argv = [process.execPath, gateRunBundlePath(), 'gate', 'queue', '--json', '--label', o.label];
    if (o.peakMb !== null && o.peakMb !== undefined) argv.push('--peak-mb', String(o.peakMb));
    argv.push('--', ...gateQueueShellArgv(o.command));
    let out = '';
    let err = '';
    let signalled = null;
    let killer = null;
    const handlers = [];
    const done = (r) => {
      for (const [sig, h] of handlers) process.removeListener(sig, h);
      if (killer) clearTimeout(killer);
      resolve({ signalled, out, err, ...r });
    };
    let child;
    try {
      child = cp.spawn(argv[0], argv.slice(1), { cwd: o.cwd, env: ctx.env, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { done({ code: null, signal: null, spawn_error: String(e && e.code ? e.code : e) }); return; }
    child.stdout.on('data', (d) => { out = gateTrainClip(out + d, 4 * 1024 * 1024); process.stderr.write(d); });
    child.stderr.on('data', (d) => { err = gateTrainClip(err + d, 1024 * 1024); process.stderr.write(d); });
    child.on('error', (e) => done({ code: null, signal: null, spawn_error: String(e && e.code ? e.code : e) }));
    child.on('close', (code, signal) => done({ code, signal }));
    for (const sig of Object.keys(gateTrainSigNo)) {
      const h = () => {
        if (!signalled) signalled = sig;
        try { child.kill(sig); } catch { /* already gone */ }
        if (!killer) { killer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 30000); killer.unref(); }
      };
      process.on(sig, h);
      handlers.push([sig, h]);
    }
  });
}

// The verdict line: the last output line that starts a train verdict (CONTRACT §4.3); a line is synthesized when the
// command printed none, and it is never a bare OK (G-4).
export function gateTrainVerdict(stdout, exit) {
  const lines = String(stdout || '').split('\n').map((l) => l.replace(/\r$/, ''));
  let found = null;
  for (const l of lines) if (gateTrainVerdictRe.test(l)) found = l;
  if (exit === 0) {
    return { line: found && !found.startsWith('[FAIL ') ? found : '[FRESH train: command exit 0 · reuse unavailable: no adapter]', synthesized: !(found && !found.startsWith('[FAIL ')) };
  }
  if (found && found.startsWith('[FAIL ')) return { line: found, synthesized: false };
  return { line: '[FAIL train: command exit ' + exit + ']', synthesized: true };
}

export function gateTrainSourceRuns(line) {
  const ids = [];
  for (const m of String(line).matchAll(/\brun=([A-Za-z0-9._-]+)/g)) if (!ids.includes(m[1])) ids.push(m[1]);
  return ids;
}

export function gateTrainClass(line) {
  const l = String(line || '');
  if (/^\[(COMPOSED|FRESH) train: /.test(l)) return 'pass';
  if (l.startsWith('[skip] on_train_complete:')) return 'skip';
  if (/^\[FAIL train: /.test(l)) return 'fail';
  return 'unknown';
}

function gateTrainBoard(ctx, state, runId, runPatch, stepPatch) {
  const fl = readFinishLine(ctx);
  const adopt = adoptsUnattributed(state);
  finishLineUpsert(fl, GATE_TRAIN_ROW + ':' + runId, { kind: 'package', ...runPatch }, runId, adopt);
  finishLineUpsert(fl, GATE_TRAIN_ROW, { kind: 'wave', ...stepPatch }, runId, adopt);
  writeFinishLine(ctx, fl);
}

function gateTrainEvent(ctx, state, runId, event, verdict, detail) {
  appendEvent(ctx, runId, { event, stage: state.stage, host: state.host, verdict, detail });
}

export function gateTrainFailedRounds(ctx, runId) {
  let text = '';
  try { text = readText(eventsPath(ctx, runId), BULK_READ_CAP); } catch { return 0; }
  let n = 0;
  for (const l of text.split('\n')) {
    if (!l) continue;
    try { if (JSON.parse(l).event === 'gate_train_failed') n++; } catch { /* a damaged line counts for nothing */ }
  }
  return n;
}

function gateTrainWrite(ctx, runId, target, line, now) {
  const rec = { tree_sha: target.tree, branch: target.branch, verdict_line: line, source_runs: gateTrainSourceRuns(line), at: now };
  atomicWriteJson(gateTrainFile(ctx, runId), rec);
  return rec;
}

function gateTrainDone(ctx, state, runId) {
  const evidence = gateTrainEvidence(runId);
  gateTrainBoard(ctx, state, runId, { state: 'DONE', evidence, reason: null, owner_question: null }, { state: 'DONE', evidence, reason: null, owner_question: null });
}

export async function gateTrainCmd(ctx, args) {
  const f = args.flags;
  const runId = selectRunId(ctx, f);
  const state = loadState(ctx, runId);
  if (f['check-tree'] !== undefined) return gateTrainCheckTree(ctx, args, runId, state);
  if (state.status === 'DONE' || state.status === 'ESCALATED') {
    throw fail('TRANSITION_REFUSED', 1, { from: state.status, run_id: runId, message: 'run ' + runId + ' is ' + state.status + '; the train gate does not run on a finished run' });
  }
  const values = loadSettings(ctx, args.sets).values;
  const stage = gatesStage(values, 'on_train_complete');
  const target = stage.declared ? gateTrainTarget(ctx, f) : gateTrainSkipTarget(ctx, f);
  // no gate declared: nothing waits on merged ancestry (PRD-5 G-13 "behaves as today"), the step closes as a skip
  const det = stage.declared ? gateTrainDetect(ctx, runId, state, target) : { slices: [], incomplete: [], closed: false, complete: true };
  if (!det.complete) {
    const say = det.incomplete.map((s) => 'slice ' + s.slice_id + ': ' + s.reason);
    return {
      outcome: 'TRAIN_INCOMPLETE', exit: 3, run_id: runId, branch: target.branch, incomplete: det.incomplete.map((s) => ({ slice_id: s.slice_id, reason: s.reason, head_sha: s.head_sha })),
      slices: det.slices.length, say: ['TRAIN_INCOMPLETE: ' + det.incomplete.length + ' of ' + det.slices.length + ' slices not merged on ' + target.branch, ...say],
    };
  }
  const now = ctx.now();
  if (!stage.declared) {
    gateTrainWrite(ctx, runId, target, GATE_TRAIN_SKIP_LINE, now);
    gateTrainDone(ctx, state, runId);
    gateTrainEvent(ctx, state, runId, 'gate_train_skipped', 'TRAIN_SKIPPED', { tree_sha: target.tree, branch: target.branch });
    return { outcome: 'TRAIN_SKIPPED', exit: 0, run_id: runId, branch: target.branch, tree_sha: target.tree, verdict_line: GATE_TRAIN_SKIP_LINE, closed_by_owner: det.closed, say: [GATE_TRAIN_SKIP_LINE] };
  }
  const diffs = gateTrainLockDiffs(ctx, target.sha).filter(() => fs.existsSync(path.join(ctx.repo, 'node_modules')) || fs.existsSync(path.join(ctx.repo, '.venv')));
  if (diffs.length) {
    return {
      outcome: 'TRAIN_BLOCKED', exit: 1, run_id: runId, branch: target.branch, lockfiles: diffs,
      message: 'the lockfile differs between ' + target.branch + ' and this checkout (' + diffs.join(', ') + '): the linked dependencies would not match the gated tree; update this checkout, then run again',
    };
  }
  return gateTrainRun(ctx, args, { runId, state, target, command: stage.command, det, values });
}

async function gateTrainRun(ctx, args, o) {
  const { runId, state, target, values } = o;
  const root = gateTrainWtRoot(ctx);
  gateTrainSweep(ctx, root);
  const wt = path.join(root, target.sha.slice(0, 12) + '-' + process.pid);
  fs.mkdirSync(root, { recursive: true });
  const add = gateTrainGit(ctx, ['worktree', 'add', '--detach', wt, target.sha]);
  if (!add.ok) throw fail('TRAIN_WORKTREE_FAILED', 1, { message: 'git worktree add failed: ' + add.err.split('\n')[0] });
  gateTrainEvent(ctx, state, runId, 'gate_train_gating', 'TRAIN_GATING', { tree_sha: target.tree, branch: target.branch, worktree: wt });
  let q;
  try {
    gateTrainPrepare(ctx, wt, Array.isArray(values.gates.reuse && values.gates.reuse.env_files) ? values.gates.reuse.env_files : []);
    q = await gateTrainQueue(ctx, { cwd: wt, label: 'train:' + runId, peakMb: values.gates.peak_mb, command: o.command });
  } finally {
    gateTrainRemove(ctx, wt);
  }
  const lines = q.out.split('\n').filter(Boolean);
  let qres = null;
  try { const last = JSON.parse(lines[lines.length - 1]); if (last && typeof last === 'object' && typeof last.outcome === 'string') qres = last; } catch { qres = null; }
  const body = qres ? lines.slice(0, -1).join('\n') : q.out;
  if (q.signalled) {
    return { outcome: 'GATE_INTERRUPTED', exit: 128 + gateTrainSigNo[q.signalled], run_id: runId, signal: q.signalled, message: 'train gate interrupted by ' + q.signalled + '; the scratch worktree is removed' };
  }
  if (q.spawn_error) throw fail('TRAIN_QUEUE_FAILED', 1, { message: 'cannot start the gate queue: ' + q.spawn_error });
  if ((qres && qres.outcome === 'GATE_WAIT_TIMEOUT') || (q.code === 3 && /\[WAIT-TIMEOUT\]/.test(q.err))) {
    const resetAt = new Date(Date.parse(ctx.now()) + GATE_TRAIN_WAKE_S * 1000).toISOString();
    const parked = cmdPark(ctx, { flags: { run: runId, reason: 'gate_queue_wait_timeout', 'reset-at': resetAt }, positionals: [], sets: [] });
    const waited = /\[WAIT-TIMEOUT\][^\n]*/.exec(q.err);
    return {
      outcome: 'GATE_WAIT_TIMEOUT', exit: 3, run_id: runId, status: parked.status, reason: 'gate_queue_wait_timeout', reset_at: resetAt, wake: parked.wake, wake_id: parked.wake_id,
      say: [(waited ? waited[0] : '[WAIT-TIMEOUT] gate-queue') + ' · the train gate parked the run and will resume it', ...(parked.say || [])],
    };
  }
  if (qres && qres.outcome === 'GATE_QUEUE_REJECTED') {
    return { outcome: 'GATE_QUEUE_REJECTED', exit: 1, run_id: runId, message: 'the gate queue rejected the train gate: its peak is above the budget' };
  }
  if (qres && qres.outcome === 'QUEUE_SETTINGS_INVALID') {
    return { outcome: 'QUEUE_SETTINGS_INVALID', exit: 1, run_id: runId, message: qres.message || 'queue settings invalid' };
  }
  const exit = q.code === null ? 1 : q.code;
  const verdict = gateTrainVerdict(body, exit);
  const now = ctx.now();
  const rec = gateTrainWrite(ctx, runId, target, verdict.line, now);
  if (exit === 0) {
    gateTrainDone(ctx, state, runId);
    gateTrainEvent(ctx, state, runId, 'gate_train_passed', 'TRAIN_PASSED', { tree_sha: target.tree, branch: target.branch, source_runs: rec.source_runs });
    return { outcome: 'TRAIN_PASSED', exit: 0, run_id: runId, branch: target.branch, tree_sha: target.tree, verdict_line: verdict.line, source_runs: rec.source_runs, say: [verdict.line] };
  }
  gateTrainEvent(ctx, state, runId, 'gate_train_failed', 'TRAIN_FAILED', { tree_sha: target.tree, branch: target.branch, exit, verdict_line: verdict.line });
  const rounds = gateTrainFailedRounds(ctx, runId);
  const cap = values.review.max_rounds;
  if (rounds < cap) {
    gateTrainBoard(ctx, state, runId, { state: 'BLOCKED', reason: verdict.line, evidence: null, owner_question: null }, { state: 'OPEN', evidence: null, reason: null });
    return { outcome: 'TRAIN_FAILED', exit: 1, run_id: runId, branch: target.branch, tree_sha: target.tree, verdict_line: verdict.line, rounds, cap, say: [verdict.line] };
  }
  const text = 'The train gate (gate-train) failed ' + rounds + ' rounds for run ' + runId + ' (' + verdict.line + '). Fix the failures and run `do-it gate train` again, or stop the run?';
  const added = packAppend(ctx, runId, [{ kind: 'review-cap', source: 'gate-train', text, options: ['retry after fix', 'stop run'], recommendation: 'retry after fix', default: null, reversible: true }]);
  gateTrainBoard(ctx, state, runId, { state: 'PARKED', owner_question: text, reason: null, evidence: null }, { state: 'OPEN', evidence: null, reason: null });
  const from = state.status;
  state.status = 'ESCALATED';
  state.status_reason = { status: 'ESCALATED', reason: 'gate-train failed ' + rounds + ' rounds (review.max_rounds ' + cap + ')', stage: state.stage, at: ctx.now() };
  writeState(ctx, state);
  gateTrainEvent(ctx, state, runId, 'gate_train_escalated', 'ESCALATED', { from, rounds, cap, ...(added.length ? { question: added[0].n } : {}) });
  return {
    outcome: 'ESCALATED', exit: 2, run_id: runId, status: 'ESCALATED', branch: target.branch, tree_sha: target.tree, verdict_line: verdict.line, rounds, cap,
    ...(added.length ? { pack_question: added[0].n } : {}), say: [verdict.line, 'ESCALATED: ' + text],
  };
}

// --check-tree SHA (PD13, A7, A13): exit 0 only when the file, the board row and the branch tip agree on one gated
// tree that passed (or was skipped). SHA may name a tree or a commit.
export function gateTrainCheckTree(ctx, args, runId, state) {
  const f = args.flags;
  if (typeof f['check-tree'] !== 'string' || !f['check-tree']) throw fail('USAGE', 1, { message: '--check-tree needs the SHA of the tree about to ship' });
  const file = gateTrainFile(ctx, runId);
  let rec = null;
  try { rec = readJsonIfExists(file); } catch { rec = null; }
  // the branch the train recorded is the default target (a skip off `main` records the current branch)
  const recBranch = rec && typeof rec === 'object' && typeof rec.branch === 'string' && rec.branch ? rec.branch : null;
  const target = gateTrainTarget(ctx, typeof f.branch === 'string' && f.branch ? f : { ...f, branch: recBranch || undefined });
  const asked = gateTrainGit(ctx, ['rev-parse', '--verify', '-q', f['check-tree'] + '^{tree}']);
  const askedTree = asked.ok ? asked.out : f['check-tree'];
  const row = findRow(readFinishLine(ctx), GATE_TRAIN_ROW + ':' + runId, runId, adoptsUnattributed(state));
  const base = { run_id: runId, branch: target.branch, asked_tree: askedTree, tip_tree: target.tree };
  if (!rec || typeof rec !== 'object' || !row) {
    return { outcome: 'TRAIN_NOT_PASSED', exit: 1, ...base, message: 'no train verdict recorded for run ' + runId + ': run `do-it gate train` first' };
  }
  const cls = gateTrainClass(rec.verdict_line);
  const goodRow = row.state === 'DONE' && row.evidence === gateTrainEvidence(runId);
  const badRow = row.state === 'BLOCKED' || row.state === 'PARKED';
  if (cls === 'unknown' || (cls === 'fail' ? !badRow : !goodRow)) {
    return { outcome: 'TRAIN_RECORD_MISMATCH', exit: 1, ...base, file_verdict: rec.verdict_line, row_state: row.state, message: 'gate-train.json and the board row ' + GATE_TRAIN_ROW + ':' + runId + ' disagree: the record is not trusted' };
  }
  if (cls === 'skip') {
    // CP-03 F-2: a skip is only honest while no train gate is declared; a record that says skip while settings now declare one is not trusted
    let declared = false;
    try { declared = gatesStage(loadSettings(ctx, args.sets).values, 'on_train_complete').declared; } catch { declared = false; }
    if (declared) {
      return { outcome: 'TRAIN_RECORD_MISMATCH', exit: 1, ...base, file_verdict: rec.verdict_line, row_state: row.state, message: 'the record is a skip but settings declare the train gate gates.on_train_complete: the skip is not trusted, run `do-it gate train` again' };
    }
  }
  if (cls === 'fail') {
    return { outcome: 'TRAIN_NOT_PASSED', exit: 1, ...base, verdict_line: rec.verdict_line, message: 'the last train gate for run ' + runId + ' failed' };
  }
  if (rec.tree_sha !== askedTree || rec.tree_sha !== target.tree) {
    return { outcome: 'TRAIN_TREE_MISMATCH', exit: 1, ...base, recorded_tree: rec.tree_sha, message: 'the gated tree ' + rec.tree_sha + ' is not the tree being shipped (' + askedTree + ') or the branch tip (' + target.tree + '): run `do-it gate train` again' };
  }
  return { outcome: cls === 'skip' ? 'TRAIN_SKIPPED' : 'TRAIN_PASSED', exit: 0, ...base, checked: true, tree_sha: rec.tree_sha, verdict_line: rec.verdict_line, source_runs: rec.source_runs, say: [rec.verdict_line] };
}
