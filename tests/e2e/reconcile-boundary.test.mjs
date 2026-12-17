// Workspace boundary for scripts/reconcile.mjs: nothing outside --root is ever planned or applied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run, inside, wideRootReason } from '../../scripts/reconcile.mjs';

const g = (cwd, ...a) => cp.execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function repo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  g(dir, 'init', '-q', '-b', 'main');
  g(dir, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
  g(dir, 'branch', 'landed');
  return dir;
}
function tree() {
  const t = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rcb-')));
  const wsA = path.join(t, 'wsA'), wsB = path.join(t, 'wsB');
  const a1 = repo(path.join(wsA, 'svc1'));
  repo(path.join(wsA, 'svc2'));
  const b1 = repo(path.join(wsB, 'other'));
  return { t, wsA, wsB, a1, b1 };
}

test('RB-01 containment is by path segment and resolves symlinks', () => {
  const { t, wsA } = tree();
  fs.mkdirSync(path.join(t, 'wsA2'));
  assert.equal(inside(wsA, path.join(t, 'wsA2')), false);
  fs.symlinkSync(path.join(t, 'wsB'), path.join(wsA, 'link-to-b'));
  assert.equal(inside(wsA, path.join(wsA, 'link-to-b')), false);
  assert.equal(inside(wsA, path.join(wsA, 'svc1')), true);
});

test('RB-02 a root holding several workspaces, the home dir or / is refused', () => {
  const { t } = tree();
  assert.match(wideRootReason(t, '/nonexistent-home'), /several workspaces/);
  assert.match(wideRootReason(path.dirname(os.homedir()), os.homedir()), /home directory/);
  const r = run('scan', { root: t, stateDir: path.join(t, 'st'), home: '/nonexistent-home' });
  assert.equal(r.exit, 2);
  assert.equal(r.outcome, 'ROOT_TOO_WIDE');
  assert.equal(fs.existsSync(path.join(t, 'st')), false, 'nothing written');
});

test('RB-03 scan reports the root and repo list, only from inside the workspace', () => {
  const { wsA, a1 } = tree();
  const r = run('scan', { root: wsA, home: '/nonexistent-home' });
  assert.equal(r.exit, 0);
  assert.equal(r.workspace_root, wsA);
  assert.deepEqual(r.repos.sort(), [a1, path.join(wsA, 'svc2')].sort());
});

test('RB-04 a worktree outside the workspace is foreign: never planned, never removed', () => {
  const { wsA, wsB, a1 } = tree();
  g(a1, 'branch', 'feat');
  const wt = path.join(wsB, 'escaped-wt');
  g(a1, 'worktree', 'add', '-q', wt, 'feat');
  fs.writeFileSync(path.join(wt, 'wip.txt'), 'x');
  run('scan', { root: wsA, home: '/nonexistent-home' });
  const p = run('plan', { root: wsA });
  const row = p.dispositions.find((d) => d.branch === 'feat');
  assert.equal(row.action, 'review');
  assert.equal(row.foreign, true);
  const a = run('apply', { root: wsA, approved: true });
  assert.ok(fs.existsSync(path.join(wt, 'wip.txt')), 'foreign worktree untouched');
  assert.equal(a.rows.find((x) => x.branch === undefined || x.ref.endsWith(':feat')).result, 'SKIPPED_OUTSIDE_WORKSPACE');
});

test('RB-05 a tampered state row pointing at another workspace is skipped at apply', () => {
  const { wsA, b1 } = tree();
  run('scan', { root: wsA, home: '/nonexistent-home' });
  run('plan', { root: wsA });
  const sf = path.join(wsA, '.do-it', 'reconcile', 'state.json');
  const st = JSON.parse(fs.readFileSync(sf, 'utf8'));
  const tip = g(b1, 'rev-parse', 'landed');
  st.dispositions.push({ ref: 'other:landed', action: 'delete-landed', tip, repo_path: b1, branch: 'landed', worktree: null });
  fs.writeFileSync(sf, JSON.stringify(st));
  const a = run('apply', { root: wsA, approved: true });
  assert.equal(a.rows.find((x) => x.ref === 'other:landed').result, 'SKIPPED_OUTSIDE_WORKSPACE');
  assert.equal(g(b1, 'branch', '--list', 'landed'), 'landed', 'branch in the other workspace still exists');
});

test('RB-06 a state from an older version (no workspace_root) is refused', () => {
  const { wsA } = tree();
  const dir = path.join(wsA, '.do-it', 'reconcile');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ phase: 'scan', inventory: [], dispositions: [], approved_at: null }));
  assert.equal(run('plan', { root: wsA }).outcome, 'NO_BOUNDARY');
});

test('RB-07 a root that is itself a repo may group nested repos in several folders', () => {
  const t = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rcb-')));
  repo(t);
  repo(path.join(t, 'services', 'api'));
  repo(path.join(t, 'libs', 'core'));
  assert.equal(wideRootReason(t, '/nonexistent-home'), null);
});
