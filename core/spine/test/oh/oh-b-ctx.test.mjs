// one-home Step B: the spine computes its home with core/paths/do-it-paths.mjs (no behaviour change without
// DO_IT_PROJECT_DIR; with it, a command run inside a nested repo resolves the project's home).
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { gitInfo, makeCtx } from '../../src/ctx.mjs';
import { mkRepo, real, tmp } from '../helpers.mjs';

test('T-OH-B01 without DO_IT_PROJECT_DIR the home equals the D7 rule (repo, worktree, plain dir, DO_IT_HOME)', () => {
  const repo = mkRepo({ commit: true });
  const wt = path.join(tmp('dit-oh-wt-'), 'wt');
  cp.execFileSync('git', ['worktree', 'add', '-q', '-b', 'wt', wt], { cwd: repo.dir, env: repo.env });
  const plain = tmp('dit-oh-plain-');
  for (const cwd of [repo.dir, wt, plain]) {
    const ctx = makeCtx({ cwd, env: repo.env });
    const g = gitInfo(cwd, repo.env);
    assert.equal(ctx.root, g ? g.main : cwd);
    assert.equal(ctx.home, path.join(g ? g.main : cwd, '.do-it'));
    assert.equal(ctx.repo, g ? g.top : cwd);
    assert.equal(ctx.projectRepo, ctx.repo, 'no project variable: init writes .gitignore where it always did');
    assert.deepEqual(ctx.git, g);
  }
  const h = tmp('dit-oh-h-');
  const ctx = makeCtx({ cwd: wt, env: { ...repo.env, DO_IT_HOME: h } });
  assert.equal(ctx.home, h);
  assert.equal(ctx.root, h);
});

test('T-OH-B02 [REAL] DO_IT_PROJECT_DIR anchors the home from a sub-folder or a folder outside git; another repo keeps its own (A5)', () => {
  const outer = mkRepo({ commit: true });
  const sub = path.join(outer.dir, 'sub', 'deep');
  fs.mkdirSync(sub, { recursive: true });
  const outside = tmp('dit-oh-out-');
  const inner = path.join(outer.dir, 'svc');
  fs.mkdirSync(inner);
  cp.execFileSync('git', ['init', '-q', '-b', 'main', inner]);
  const env = { ...outer.env, DO_IT_PROJECT_DIR: outer.dir };
  for (const cwd of [sub, outside]) {
    const ctx = makeCtx({ cwd, env });
    assert.equal(ctx.home, path.join(outer.dir, '.do-it'), cwd);
    assert.equal(ctx.cwd, cwd);
  }
  const own = makeCtx({ cwd: inner, env });
  assert.equal(own.home, path.join(inner, '.do-it'), 'A5: a nested repo keeps its own home');
  const r = real(outer, ['init'], { DO_IT_PROJECT_DIR: outer.dir }, outside);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.home, path.join(outer.dir, '.do-it'));
  assert.ok(fs.existsSync(path.join(outer.dir, '.do-it', 'settings.json')));
  assert.match(fs.readFileSync(path.join(outer.dir, '.gitignore'), 'utf8'), /^\.do-it\/runs\/$/m, 'the ignore lines go with the home');
  assert.ok(!fs.existsSync(path.join(outside, '.gitignore')) && !fs.existsSync(path.join(outside, '.do-it')));
  const n = real(outer, ['init'], { DO_IT_PROJECT_DIR: outer.dir }, inner);
  assert.equal(n.out.home, path.join(inner, '.do-it'));
});
