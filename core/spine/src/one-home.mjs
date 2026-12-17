import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DO_IT_LAYOUT, resolveProject } from '../../paths/do-it-paths.mjs';
import { fail } from './errors.mjs';
import { atomicWrite, readText } from './fs-atomic.mjs';
import { sha256File } from './hash.mjs';
import { listRunIds, peekRunStatus } from './state.mjs';
import { DO_IT_VERSION } from './version.mjs';

// `do-it migrate` (one-home CONTRACT 6): move every legacy per-stage folder of a project under its one .do-it/.
// Only the folders of the resolver's layout table are ever touched (an allowlist): nothing else in the project is
// read for moving, renamed or deleted. --dry-run (the default) writes nothing.

export const OH_IGNORED_BY_LAYOUT = ['.taskstate', '.build-it-reports', '.fable-it-reports', '.review-it'];
export const OH_GITIGNORE_MARK = '# do-it one-home (migrate)';
export const OH_GITIGNORE_OLD = ['.taskstate', '.plan-it/*.state.json', '.review-it', '.build-it-reports', '.fable-it-reports'];
export const OH_GITIGNORE_NEW = ['.do-it/runs/', '.do-it/*/state/', '.do-it/plan/*.state.json', '.do-it/plan/state.json', '.do-it/build/reports/', '.do-it/deploy/router.lock', '.do-it/deploy/last-run.json'];
// copies an older `doctor --migrate` (ruling D12) made inside the home; reported, never touched
export const OH_D12_COPIES = ['plan/plan-it', 'build/build-it-reports', 'build/fable-it-reports'];
export const OH_LOCKS = [{ stage: 'build', kind: 'state', file: 'RUNLOCK' }, { stage: 'deploy', kind: undefined, file: 'router.lock' }];

// [{ legacy: '.plan-it', sub: 'plan', stage, kind }] in the layout's priority order.
// Amendment A1: .fable-it-reports keeps its own sub-folder (its lessons.md/report.md collide with build-it's);
// the link left at .fable-it-reports points there, so readers still get it as a read-only folder.
export const OH_SUB_OVERRIDE = { '.fable-it-reports': 'build/reports/fable-it' };

export function ohMoves() {
  const out = [];
  for (const [stage, kinds] of Object.entries(DO_IT_LAYOUT)) {
    for (const [kind, e] of Object.entries(kinds)) {
      for (const legacy of e.legacy) out.push({ legacy, sub: OH_SUB_OVERRIDE[legacy] || e.sub, stage, kind: kind || undefined });
    }
  }
  return out;
}

// Amendment A4: sub-project .plan-it folders stay where they are (merging them into one .do-it/plan would collide).
// Listed, never moved. Dot folders (legacy archives included) and node_modules are not searched.
export const OH_NESTED_SCAN = { depth: 8, dirs: 50000 };
export function ohNestedPlans(base) {
  const out = [];
  let seen = 0;
  const queue = [[base, 0]];
  while (queue.length && seen < OH_NESTED_SCAN.dirs) {
    const [dir, depth] = queue.shift();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    entries.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (e.name === '.plan-it' && dir !== base) out.push(path.relative(base, path.join(dir, e.name)));
      if (e.name.startsWith('.') || e.name === 'node_modules' || depth >= OH_NESTED_SCAN.depth) continue;
      seen++;
      queue.push([path.join(dir, e.name), depth + 1]);
    }
  }
  return { nested: out.sort(), truncated: queue.length > 0 };
}

function ohLstat(p) {
  try { return fs.lstatSync(p); } catch { return null; }
}

// Files (and links, never followed) under dir, as paths relative to dir, sorted.
export function ohWalk(dir, rel = '', out = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return out; }
  entries.sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const e of entries) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) ohWalk(dir, r, out); else out.push(r);
  }
  return out;
}

function ohGit(base, args) {
  return cp.spawnSync('git', args, { cwd: base, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
}

function ohTracked(base, isGit, legacy) {
  if (!isGit) return new Set();
  const r = ohGit(base, ['ls-files', '-z', '--', legacy]);
  if (r.status !== 0) throw fail('MIGRATE_GIT', 1, { message: 'git ls-files failed: ' + (r.stderr || '').trim() });
  return new Set(r.stdout.split('\0').filter(Boolean).map((f) => f.slice(legacy.length + 1)));
}

function ohSameBytes(a, b) {
  const sa = ohLstat(a);
  const sb = ohLstat(b);
  if (!sa || !sb) return false;
  if (sa.isSymbolicLink() || sb.isSymbolicLink()) {
    return sa.isSymbolicLink() && sb.isSymbolicLink() && fs.readlinkSync(a) === fs.readlinkSync(b);
  }
  if (sa.size !== sb.size) return false;
  try { return sha256File(a) === sha256File(b); } catch { return false; }
}

function ohSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KiB';
  return (n / 1024 / 1024).toFixed(1) + ' MiB';
}

// What blocks --apply: a held lock (new or legacy location, CONTRACT 5) or a do-it run that is BUILDING.
export function ohBlockers(ctx, base) {
  const blockers = [];
  for (const l of OH_LOCKS) {
    const e = DO_IT_LAYOUT[l.stage][l.kind || ''];
    for (const d of [path.join(base, '.do-it', e.sub), ...e.legacy.map((n) => path.join(base, n))]) {
      if (ohLstat(path.join(d, l.file))) blockers.push({ kind: 'lock', path: path.relative(base, path.join(d, l.file)) });
    }
  }
  for (const id of listRunIds(ctx)) {
    if (peekRunStatus(ctx, id) === 'BUILDING') blockers.push({ kind: 'run', run_id: id, status: 'BUILDING' });
  }
  return blockers;
}

// The full plan for one project. Reads only.
export function ohPlan(ctx, base, isGit) {
  const moves = [];
  const unexpected = [];
  const conflicts = [];
  const pendingTargets = new Map();
  for (const m of ohMoves()) {
    const from = path.join(base, m.legacy);
    const st = ohLstat(from);
    if (!st) continue;
    const to = path.join(base, '.do-it', m.sub);
    if (st.isSymbolicLink()) {
      moves.push({ ...m, from: m.legacy, to: '.do-it/' + m.sub, state: 'linked', files: 0, bytes: 0, tracked: [], ignored: [], same: [] });
      continue;
    }
    if (!st.isDirectory()) { unexpected.push({ path: m.legacy, why: 'not a folder; left in place' }); continue; }
    const tracked = ohTracked(base, isGit, m.legacy);
    const files = ohWalk(from);
    let bytes = 0;
    const row = { ...m, from: m.legacy, to: '.do-it/' + m.sub, state: 'move', files: files.length, bytes: 0, tracked: [], ignored: [], same: [] };
    for (const f of files) {
      const s = ohLstat(path.join(from, f));
      bytes += s && s.isFile() ? s.size : 0;
      const dst = path.join(to, f);
      const key = m.sub + '/' + f;
      if (pendingTargets.has(key)) {
        if (!ohSameBytes(path.join(base, pendingTargets.get(key)), path.join(from, f))) conflicts.push({ file: m.legacy + '/' + f, target: '.do-it/' + key, with: pendingTargets.get(key) });
        else row.same.push(f);
        continue;
      }
      if (ohLstat(dst)) {
        if (ohSameBytes(dst, path.join(from, f))) row.same.push(f);
        else conflicts.push({ file: m.legacy + '/' + f, target: '.do-it/' + key });
        continue;
      }
      pendingTargets.set(key, m.legacy + '/' + f);
      (tracked.has(f) ? row.tracked : row.ignored).push(f);
    }
    row.bytes = bytes;
    const nested = files.filter((f) => f.split('/').slice(0, -1).includes('.do-it'));
    if (nested.length) unexpected.push({ path: m.legacy, why: 'holds a nested .do-it/ (' + nested.length + ' files); moved as ordinary content, never merged into the home' });
    if (OH_IGNORED_BY_LAYOUT.includes(m.legacy) && row.tracked.length) unexpected.push({ path: m.legacy, why: row.tracked.length + ' tracked files in a folder the layout ignores; moved with git mv' });
    moves.push(row);
  }
  for (const c of OH_D12_COPIES) {
    if (ohLstat(path.join(base, '.do-it', c))) unexpected.push({ path: '.do-it/' + c, why: 'copy left by an older doctor --migrate; left in place, delete it by hand once the move is checked' });
  }
  return { moves, unexpected, conflicts };
}

// .gitignore rewrite: old names lose their trailing slash (so the links left behind stay ignored), the old names and
// the new block are present once. Returns { text, changed, added, rewritten }.
export function ohGitignore(text, linkNames) {
  const lines = text.length ? text.replace(/\r?\n$/, '').split(/\r?\n/) : [];
  const rewritten = [];
  const olds = new Set([...OH_GITIGNORE_OLD, ...linkNames]);
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const bare = t.replace(/^\//, '').replace(/\/$/, '');
    if (t.endsWith('/') && olds.has(bare)) { rewritten.push(t); lines[i] = t.replace(/\/$/, ''); }
  }
  const present = new Set(lines.map((l) => l.trim().replace(/^\//, '')));
  const want = [...OH_GITIGNORE_OLD, ...linkNames.filter((n) => !OH_GITIGNORE_OLD.includes(n)), ...OH_GITIGNORE_NEW];
  const added = want.filter((l, i) => !present.has(l) && want.indexOf(l) === i);
  if (added.length) {
    const mark = lines.findIndex((l) => l.trim() === OH_GITIGNORE_MARK);
    if (mark === -1) {
      if (lines.length && lines[lines.length - 1].trim() !== '') lines.push('');
      lines.push(OH_GITIGNORE_MARK, ...added);
    } else {
      let end = mark + 1;
      while (end < lines.length && lines[end].trim() !== '') end++;
      lines.splice(end, 0, ...added);
    }
  }
  const out = lines.length ? lines.join('\n') + '\n' : '';
  return { text: out, changed: out !== text, added, rewritten };
}

function ohRemoveEmptyDirs(dir) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) if (e.isDirectory()) ohRemoveEmptyDirs(path.join(dir, e.name));
  try { if (!fs.readdirSync(dir).length) fs.rmdirSync(dir); } catch { /* not empty */ }
}

function ohGitMust(base, args) {
  const r = ohGit(base, args);
  if (r.status !== 0) throw fail('MIGRATE_GIT', 1, { message: 'git ' + args.join(' ') + ' failed: ' + (r.stderr || '').trim() });
}

function ohApplyMove(base, row, links) {
  const from = path.join(base, row.from);
  const to = path.join(base, row.to);
  const whole = !ohLstat(to) && !row.tracked.length && !row.same.length;
  if (whole) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
  } else {
    for (const f of row.tracked) {
      fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
      ohGitMust(base, ['mv', '--', row.from + '/' + f, row.to + '/' + f]);
    }
    for (const f of row.ignored) {
      fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
      fs.renameSync(path.join(from, f), path.join(to, f));
    }
    for (const f of row.same) {
      const tracked = ohGit(base, ['ls-files', '--error-unmatch', '--', row.from + '/' + f]).status === 0;
      if (tracked) ohGitMust(base, ['rm', '-q', '--', row.from + '/' + f]);
      else fs.rmSync(path.join(from, f), { force: true });
    }
    ohRemoveEmptyDirs(from);
  }
  if (ohLstat(from)) return { linked: false, left: ohWalk(from).length };
  if (links) {
    fs.symlinkSync(path.relative(path.dirname(from), to), from);
    return { linked: true, left: 0 };
  }
  return { linked: false, left: 0 };
}

// conclude-it's CLI entry: DO_IT_CONCLUDE_CLI (its bin/conclude-it.mjs, which a host adapter may locate and export),
// else an executable `conclude-it` on PATH. A DO_IT_CONCLUDE_CLI that names a missing file is reported, never
// silently replaced by another copy. argv: ledger convert --root R [--dry-run]
export function ohConcludeCli(env) {
  const named = env.DO_IT_CONCLUDE_CLI;
  if (named) {
    if (!fs.existsSync(named)) return { missing: named };
    return /\.[cm]?js$/.test(named) ? { file: process.execPath, pre: [named], shown: named } : { file: named, pre: [], shown: named };
  }
  for (const dir of String(env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir, 'conclude-it');
    try {
      fs.accessSync(p, fs.constants.X_OK);
      if (fs.statSync(p).isFile()) return { file: p, pre: [], shown: p };
    } catch { /* not here */ }
  }
  return null;
}

function ohLedgerStep(base, dry, wanted, env) {
  const hist = path.join(base, '.agents', 'history');
  const needs = fs.existsSync(path.join(hist, 'INDEX.md')) && !fs.readdirSync(hist).includes('index.md');
  const cmd = 'node <conclude-it plugin>/bin/conclude-it.mjs ledger convert --root ' + base;
  if (!needs) return { state: 'none', note: 'no INDEX.md to convert' };
  if (!wanted) return { state: 'pending', run: cmd };
  // a dry run never starts another tool: "writes nothing" must not depend on that tool honouring a flag
  if (dry) return { state: 'pending', run: cmd, note: 'dry run: not started' };
  const cli = ohConcludeCli(env);
  if (!cli) return { state: 'pending', run: cmd, note: 'conclude-it not found: set DO_IT_CONCLUDE_CLI to its bin/conclude-it.mjs, or put conclude-it on PATH' };
  if (cli.missing) return { state: 'pending', run: cmd, note: 'DO_IT_CONCLUDE_CLI names a missing file: ' + cli.missing };
  const r = cp.spawnSync(cli.file, [...cli.pre, 'ledger', 'convert', '--root', base], { encoding: 'utf8', env });
  return { state: r.status === 0 ? 'converted' : 'failed', exit: r.status, output: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-20) };
}

function ohAge(ms) {
  const m = Math.round(ms / 60000);
  return m < 120 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days';
}

// `migrate --list-blockers`: what stops --apply, with enough detail to decide whether it is stale. Reads only.
export function ohListBlockers(base, runHome, blockers) {
  const now = Date.now();
  const lines = [];
  for (const b of blockers) {
    if (b.kind === 'lock') {
      const p = path.join(base, b.path);
      const st = ohLstat(p);
      let head = '';
      try { head = readText(p, 4096).replace(/\s+/g, ' ').trim().slice(0, 160); } catch { /* unreadable or not a file */ }
      lines.push('lock ' + b.path + ' (modified ' + (st ? ohAge(now - st.mtimeMs) + ' ago' : '?') + ')' + (head ? ': ' + head : ''));
    } else {
      let s = {};
      try { s = JSON.parse(readText(path.join(runHome, 'runs', b.run_id, 'state.json'))); } catch { /* unreadable */ }
      const upd = Date.parse(s.updated_at || s.created_at || '');
      lines.push('run ' + b.run_id + ' BUILDING' + (Number.isNaN(upd) ? '' : ', last update ' + ohAge(now - upd) + ' ago') + (s.request ? ': ' + String(s.request).replace(/\s+/g, ' ').slice(0, 100) : ''));
    }
  }
  if (!lines.length) lines.push('nothing blocks migrate --apply');
  return { outcome: 'MIGRATE_BLOCKERS', exit: blockers.length ? 2 : 0, root: base, home: path.join(base, '.do-it'), lines, blockers: blockers.length };
}

export function cmdOneHomeMigrate(ctx, args) {
  const f = args.flags;
  if (f.apply && f['dry-run']) throw fail('USAGE', 1, { message: 'migrate takes --dry-run or --apply, not both' });
  const dry = !f.apply;
  const links = !f['no-links'];
  // Only --root is an explicit choice. Without it the resolver picks the project (DO_IT_PROJECT_DIR, then cwd) under
  // amendment A5, so a migrate started inside another repository never moves the session project's folders.
  const explicit = typeof f.root === 'string';
  const start = explicit ? path.resolve(ctx.cwd, f.root) : ctx.cwd;
  if (!fs.existsSync(start)) throw fail('USAGE', 1, { message: 'migrate --root: no such folder ' + start });
  const info = explicit ? resolveProject({ cwd: start, project: start, env: ctx.env }) : resolveProject({ cwd: start, env: ctx.env });
  const base = info.git ? info.git.main : info.project;
  const isGit = !!info.git;
  const plan = ohPlan(ctx, base, isGit);
  // runs live in the project's home (or DO_IT_HOME when set), whatever folder migrate was started from
  const runHome = ctx.env.DO_IT_HOME ? ctx.home : path.join(base, '.do-it');
  const blockers = ohBlockers({ ...ctx, home: runHome }, base);
  if (f['list-blockers']) return ohListBlockers(base, runHome, blockers);
  const todo = plan.moves.filter((m) => m.state === 'move');
  const linkNames = plan.moves.map((m) => m.legacy);
  let ignoreText = '';
  try { ignoreText = readText(path.join(base, '.gitignore')); } catch { /* absent */ }
  const gi = isGit ? ohGitignore(ignoreText, linkNames) : { changed: false, added: [], rewritten: [] };

  const lines = [(dry ? 'DRY RUN (nothing written) ' : '') + 'do-it migrate ' + DO_IT_VERSION + ' in ' + base + (isGit ? '' : ' (not a git repo)')];
  if (ctx.env.DO_IT_HOME) lines.push('note: DO_IT_HOME is set; migrate still moves into ' + path.join(base, '.do-it'));
  for (const m of plan.moves) {
    if (m.state === 'linked') { lines.push(m.from + ' -> ' + m.to + ' (already migrated: link)'); continue; }
    const kinds = [m.tracked.length ? m.tracked.length + ' tracked' : null, m.ignored.length ? m.ignored.length + ' untracked/ignored' : null, m.same.length ? m.same.length + ' already at target' : null].filter(Boolean).join(', ');
    lines.push(m.from + ' -> ' + m.to + ' (' + (kinds || 'empty') + '; ' + m.files + ' files, ' + ohSize(m.bytes) + ')');
  }
  if (!plan.moves.length) lines.push('no legacy folders found');
  for (const u of plan.unexpected) lines.push('unexpected: ' + u.path + ': ' + u.why);
  const nested = ohNestedPlans(base);
  for (const n of nested.nested) lines.push('nested — left in place: ' + n);
  if (nested.truncated) lines.push('note: nested plan folder search stopped early (large tree); more may exist');
  for (const c of plan.conflicts) lines.push('CONFLICT: ' + c.file + ' differs from ' + (c.with || c.target));
  for (const b of blockers) lines.push('BLOCKED: ' + (b.kind === 'lock' ? 'lock held at ' + b.path : 'run ' + b.run_id + ' is BUILDING'));
  if (gi.rewritten.length) lines.push('.gitignore: drop trailing slash on ' + gi.rewritten.join(', '));
  if (gi.added.length) lines.push('.gitignore: add ' + gi.added.join(', '));
  const ledger = ohLedgerStep(base, dry, !!f.ledger && !plan.conflicts.length && !blockers.length, ctx.env);
  if (ledger.state === 'pending') lines.push('ledger: run `' + ledger.run + '`' + (ledger.note ? ' (' + ledger.note + ')' : ''));
  else if (ledger.state !== 'none') lines.push('ledger: ' + ledger.state + (ledger.state === 'failed' ? ' (exit ' + ledger.exit + ')' : ''));
  if (ledger.state === 'failed') for (const l of ledger.output || []) lines.push('ledger: ' + l);

  const summary = { root: base, git: isGit, dry_run: dry, moves: todo.length, files: todo.reduce((n, m) => n + m.files, 0), bytes: todo.reduce((n, m) => n + m.bytes, 0), unexpected: plan.unexpected.length, nested_plans: nested.nested.length, conflicts: plan.conflicts.length, blockers: blockers.length, ledger: ledger.state };
  const detail = f.json ? { plan: plan.moves.map((m) => ({ from: m.from, to: m.to, state: m.state, files: m.files, bytes: m.bytes, tracked: m.tracked.length, ignored: m.ignored.length, same: m.same.length })), unexpected: plan.unexpected, conflicts: plan.conflicts, blocked_by: blockers, nested_plans: nested.nested, gitignore: { add: gi.added, rewrite: gi.rewritten } } : {};
  if (dry) {
    const would = plan.conflicts.length || blockers.length ? 'apply would refuse (exit 2)' : (todo.length || gi.changed ? 'apply would move ' + todo.length + ' folders' : 'nothing to do');
    lines.push(would);
    return { outcome: 'MIGRATE_PLAN', exit: 0, root: base, home: path.join(base, '.do-it'), lines, summary, ...detail };
  }
  if (plan.conflicts.length || blockers.length) {
    return { outcome: 'MIGRATE_REFUSED', exit: 2, root: base, home: path.join(base, '.do-it'), lines: [...lines, 'refused: nothing moved'], summary, ...detail };
  }
  if (!todo.length && !gi.changed) return { outcome: 'MIGRATE_NOOP', exit: 0, root: base, home: path.join(base, '.do-it'), lines: [...lines, 'nothing to do'], summary, ...detail };
  const done = [];
  for (const m of todo) {
    const r = ohApplyMove(base, m, links);
    done.push({ from: m.from, to: m.to, files: m.files, bytes: m.bytes, tracked: m.tracked.length, ignored: m.ignored.length, same: m.same.length, linked: r.linked, left: r.left });
    if (r.left) lines.push('warning: ' + m.from + ' still holds ' + r.left + ' entries; no link left');
  }
  if (gi.changed) atomicWrite(path.join(base, '.gitignore'), gi.text);
  const recFile = path.join(base, '.do-it', 'migrate.json');
  let rec = { schema: 'do-it-migrate/1', runs: [] };
  try { const old = JSON.parse(readText(recFile)); if (old && Array.isArray(old.runs)) rec = old; } catch { /* first migration */ }
  rec.runs.push({ at: ctx.now(), by: 'do-it/' + DO_IT_VERSION, root: base, links, moved: done, gitignore: { added: gi.added, rewritten: gi.rewritten }, unexpected: plan.unexpected, ledger: ledger.state });
  atomicWrite(recFile, JSON.stringify(rec, null, 2) + '\n');
  lines.push('moved ' + done.length + ' folders; record ' + path.relative(base, recFile));
  if (done.some((d) => d.tracked)) lines.push('tracked files were moved with git mv and are staged: review and commit them');
  return { outcome: 'MIGRATED', exit: 0, root: base, home: path.join(base, '.do-it'), lines, summary, record: recFile, ...detail };
}
