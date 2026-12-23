// CONTRACT §11 A34: one whole-tree digest on every key, ignored `.env*` files keyed by default (I1), and submodule
// checkouts keyed by HEAD and dirty state (I2). Units on the real spine (gateFpSpine over real git repositories).
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { gateFpIgnoredEnvFiles, gateFpInertCompile, gateFpManifestBuild, gateFpSpine, gateFpTreeDigest, gateKeyFor } from '../../src/gate-fingerprint.mjs';
import { gateVerdictSpineDump, gateVerdictSpineLoad } from '../../src/gate-verdict.mjs';
import { FIX_ADAPTERS } from './f1-helpers.mjs';
import { cleanupTmp, mkGitRepo, tmpDir, tmpStore } from './g1-helpers.mjs';

after(cleanupTmp);
const write = (dir, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};
const spineOf = (repo, o) => gateFpSpine({ repo: repo.dir, runner: 'jest', env: repo.env, store: null, adaptersDir: FIX_ADAPTERS, log: () => {}, ...(o || {}) });
const BASE = { 'package.json': '{"name":"fx","private":true}\n', '.gitignore': 'node_modules/\n*.local\n.env\nbuild/\n', 'src/a.spec.js': "test('a', () => {});\n", 'docs/n.md': 'one\n' };

test('T-A34-01 the WIDE tree digest leaves out own state and inert paths, and equals the NARROW digest', () => {
  const repo = mkGitRepo(BASE);
  const t0 = spineOf(repo, { inert: ['docs/**'] }).tree;
  write(repo.dir, '.do-it/state/x.json', '1\n');
  write(repo.dir, 'src/.worktrees/w/y.js', '1\n');
  write(repo.dir, 'docs/n.md', 'two\n');
  assert.equal(spineOf(repo, { inert: ['docs/**'] }).tree, t0, 'own-state writes and an inert edit keep the tree digest');
  assert.notEqual(spineOf(repo).tree, t0, 'without the inert declaration the docs edit moves it');
  write(repo.dir, 'src/b.js', '1\n');
  assert.notEqual(spineOf(repo, { inert: ['docs/**'] }).tree, t0, 'an ordinary untracked file moves it');
  const sp = spineOf(repo, { inert: ['docs/**'] });
  const d = gateFpTreeDigest(sp.table, { inert: ['docs/**'] });
  assert.equal(d.digest, sp.tree);
  assert.equal(d.inert, 1);
  const wide = gateKeyFor(sp, { file: 'src/a.spec.js', deps: [], wide: true });
  assert.ok(wide.lines.includes('tree\t' + sp.tree), wide.lines.join('\n'));
});

test('T-A34-02 (I1) git-ignored `.env*` files are keyed by HMAC by default; ignored directories and node_modules are not walked; own state is left out', () => {
  const repo = mkGitRepo(BASE);
  write(repo.dir, '.env', 'A=1\n');
  write(repo.dir, '.env.test.local', 'B=https://a34-unit-value.invalid\n');
  write(repo.dir, 'apps/web/.env.local', 'C=1\n');
  write(repo.dir, 'node_modules/pkg/.env', 'D=1\n');
  write(repo.dir, 'build/.env', 'E=1\n');
  write(repo.dir, '.do-it/.env.local', 'F=1\n');
  write(repo.dir, 'notes.local', 'not an env file\n');
  // an untracked, not ignored directory (a new app folder): its ignored env file is listed, not collapsed
  write(repo.dir, 'newapp/a.js', '1\n');
  write(repo.dir, 'newapp/.env.local', 'H=1\n');
  assert.deepEqual(gateFpIgnoredEnvFiles(repo.dir, repo.env), ['.env', '.env.test.local', 'apps/web/.env.local', 'newapp/.env.local']);
  fs.rmSync(path.join(repo.dir, 'newapp'), { recursive: true, force: true });
  // one store, so one HMAC salt across the builds below (store: null draws a fresh salt per build)
  const store = tmpStore();
  const spineS = () => spineOf(repo, { store });
  const sp = spineS();
  const envLines = sp.lines.filter((l) => l[0] === 'env').map((l) => l[1]);
  assert.deepEqual(envLines.sort(), ['file:.env', 'file:.env.test.local', 'file:apps/web/.env.local']);
  assert.equal(Object.prototype.hasOwnProperty.call(sp.table.hashes, '.env.test.local'), false, 'never plain-hashed into the table');
  const m = gateFpManifestBuild(sp, { run_id: 'g-20260101T000000Z-aaaa' });
  assert.deepEqual([...m.env_files].sort(), ['.env', '.env.test.local', 'apps/web/.env.local'], 'named for redaction');
  assert.equal(JSON.stringify(m).includes('a34-unit-value'), false, 'no value in the manifest');
  const key = (s) => gateKeyFor(s, { file: 'src/a.spec.js', deps: [] }).key;
  const k0 = key(sp);
  assert.match(k0, /^[0-9a-f]{64}$/);
  assert.equal(key(spineS()), k0, 'control: an unchanged tree gives the same key');
  write(repo.dir, '.env.test.local', 'B=http://other\n');
  const k1 = key(spineS());
  assert.notEqual(k1, k0, 'an edit moves every key');
  fs.rmSync(path.join(repo.dir, '.env.test.local'));
  const k2 = key(spineS());
  assert.notEqual(k2, k1, 'a delete moves it');
  write(repo.dir, '.env.dev.local', 'G=1\n');
  assert.notEqual(key(spineS()), k2, 'a new file moves it');
});

test('T-A34-03 (I2) a submodule is keyed by its HEAD and dirty content; a state that cannot be read allows no reuse', () => {
  const sub = tmpDir('a34-sub-');
  const repo = mkGitRepo(BASE);
  const g = (cwd, ...a) => cp.execFileSync('git', a, { cwd, env: repo.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g(sub, 'init', '-q', '-b', 'main');
  g(sub, 'config', 'user.email', 't@example.com');
  g(sub, 'config', 'user.name', 'T');
  write(sub, 'one.json', '1\n');
  g(sub, 'add', '-A');
  g(sub, 'commit', '-q', '-m', 'v1');
  write(sub, 'one.json', '2\n');
  g(sub, 'commit', '-q', '-am', 'v2');
  g(sub, 'checkout', '-q', 'HEAD~1');
  g(repo.dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'vendor/cases');
  g(repo.dir, 'commit', '-q', '-m', 'add');
  const inner = path.join(repo.dir, 'vendor', 'cases');
  const h = () => { const s = spineOf(repo); assert.equal(s.reason, null); return s.table.hashes['vendor/cases']; };
  const h0 = h();
  assert.equal(h(), h0, 'stable on an unchanged checkout');
  g(inner, 'checkout', '-q', 'main');
  const h1 = h();
  assert.notEqual(h1, h0, 'a checked-out HEAD the gitlink does not name moves it');
  write(inner, 'one.json', '3\n');
  const h2 = h();
  assert.notEqual(h2, h1, 'a dirty edit moves it');
  write(inner, 'one.json', '4\n');
  assert.notEqual(h(), h2, 'a second dirty edit (same `git status`) moves it again');
  write(inner, 'new.json', '5\n');
  const h3 = h();
  write(inner, 'new.json', '6\n');
  assert.notEqual(h(), h3, 'an untracked file inside is content-hashed');
  // unreadable: the submodule's .git points nowhere
  fs.rmSync(path.join(inner, '.git'), { recursive: true, force: true });
  fs.writeFileSync(path.join(inner, '.git'), 'gitdir: ' + path.join(tmpDir('a34-none-'), 'missing') + '\n');
  const bad = spineOf(repo);
  // git itself fails on the superproject here (fingerprint-error) or the submodule probe does (submodule-unknown)
  assert.ok(['submodule-unknown', 'fingerprint-error'].includes(bad.reason), String(bad.reason));
  assert.equal(gateKeyFor(bad, { file: 'src/a.spec.js', deps: [] }).key, null, 'no key: every file runs');
  // files in the directory but no repository of its own: the probe cannot tell what is checked out
  fs.rmSync(path.join(inner, '.git'));
  const bare = spineOf(repo);
  assert.equal(bare.reason, 'submodule-unknown');
  assert.equal(gateKeyFor(bare, { file: 'src/a.spec.js', deps: [] }).key, null, 'no key: every file runs');
  // not initialised (empty directory) is a state of its own, not unknown
  fs.rmSync(inner, { recursive: true, force: true });
  fs.mkdirSync(inner);
  const empty = spineOf(repo);
  assert.equal(empty.reason, null);
  assert.notEqual(empty.table.hashes['vendor/cases'], h0);
});

test('T-A34-04 (CP-04 r5) type, exec bit, symlink text and an untracked clone are in the digest; an unchanged tree keeps it', () => {
  const repo = mkGitRepo({ ...BASE, 'fx/v1/a.json': '1\n', 'fx/v2/a.json': '2\n', 'bin/run.sh': '#!/bin/sh\n' });
  const g = (cwd, ...a) => cp.execFileSync('git', a, { cwd, env: repo.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const at = (rel) => path.join(repo.dir, rel);
  const relink = (rel, to) => { fs.rmSync(at(rel), { force: true }); fs.symlinkSync(to, at(rel)); };
  fs.chmodSync(at('bin/run.sh'), 0o755);
  relink('fx/current', 'v1');
  relink('fx/gone', 'missing-1');
  g(repo.dir, 'add', '-A');
  g(repo.dir, 'commit', '-q', '-m', 'links');
  let last = spineOf(repo).tree;
  assert.equal(spineOf(repo).tree, last, 'control: an unchanged tree keeps the digest');
  const moved = (what) => {
    const now = spineOf(repo).tree;
    assert.notEqual(now, last, what + ' moves the digest');
    last = now;
    assert.equal(spineOf(repo).tree, last, what + ': the new state is stable');
  };
  relink('fx/current', 'v2');
  moved('a tracked directory symlink retargeted');
  relink('fx/gone', 'missing-2');
  moved('a dangling symlink retargeted');
  fs.chmodSync(at('bin/run.sh'), 0o644);
  moved('a tracked exec bit');
  relink('fx/new', 'v1');
  moved('a new untracked directory symlink');
  relink('fx/new', 'v2');
  moved('an untracked directory symlink retargeted');
  write(repo.dir, 'bin/new.sh', '#!/bin/sh\n');
  moved('a new untracked file');
  fs.chmodSync(at('bin/new.sh'), 0o755);
  moved('an untracked exec bit');
  fs.mkdirSync(at('shared'));
  g(at('shared'), 'init', '-q', '-b', 'main');
  g(at('shared'), 'config', 'user.email', 't@example.com');
  g(at('shared'), 'config', 'user.name', 'T');
  write(repo.dir, 'shared/one.json', '1\n');
  g(at('shared'), 'add', '-A');
  g(at('shared'), 'commit', '-q', '-m', 'v1');
  moved('an untracked clone');
  write(repo.dir, 'shared/one.json', '2\n');
  moved('an edit inside the clone');
  g(at('shared'), 'commit', '-q', '-am', 'v2');
  moved('a commit inside the clone');
  const sp = spineOf(repo);
  assert.equal(sp.reason, null);
  // decide recomputes the digest from the run directory's dump, so the dump must carry the same facts
  const { digest } = gateFpTreeDigest(gateVerdictSpineLoad(JSON.parse(JSON.stringify(gateVerdictSpineDump(sp)))).table, {});
  assert.equal(digest, sp.tree, 'the dumped spine gives the same digest');
});

test('T-A34-05 (CP-04 r5) an inert glob that matches every file with an extension is refused', () => {
  for (const bad of ['*.*', '**/*.*', '**', '**/*', '*']) {
    assert.deepEqual(gateFpInertCompile([bad], { log: () => {} }).patterns, [], bad + ' is refused');
  }
  assert.deepEqual(gateFpInertCompile(['*.md', 'docs/**', '.github/**'], { log: () => {} }).patterns, ['*.md', 'docs/**', '.github/**']);
});
