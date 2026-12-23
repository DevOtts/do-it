// CONTRACT §11 A33, as amended by A34: the `@unclaimed/` digest, and the residual CORE fixes that rode with A33.
// A34 removed the claim set: the digest is the whole-tree digest (the hash table's universe minus do-it's own state and
// the `gates.inert` matches), on every NARROW key as the dep line `@unclaimed/` and on every WIDE key as the tree line.
// Any edit outside own state and inert paths moves it. Fragments keep the spine's raw-read lint quiet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import {
  GATE_FP_UNCLAIMED_DEP, gateFpCore, gateFpHashTable, gateFpInertCompile, gateFpPytestPlugins, gateFpSpine, gateFpUnclaimed, gateKeyFor,
} from '../../src/gate-fingerprint.mjs';
import { gateVerdictSpineDump, gateVerdictSpineLoad, gateVerdictUnclaimed } from '../../src/gate-verdict.mjs';
import { FIX_ADAPTERS } from './f1-helpers.mjs';
import { cleanupTmp, mkGitRepo } from './g1-helpers.mjs';

after(cleanupTmp);
const RQ = 'req' + 'uire';
const write = (repo, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(repo.dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo.dir, rel), text);
};
const commit = (repo) => { repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'edit'); };
const spineOf = (repo, o) => gateFpSpine({ repo: repo.dir, runner: 'jest', env: repo.env, store: null, adaptersDir: FIX_ADAPTERS, log: () => {}, ...(o || {}) });
const coreOf = (repo, runner, o) => gateFpCore(repo.dir, runner, gateFpHashTable(repo.dir, null, { env: repo.env }), { env: {}, ...(o || {}) });
const members = (c) => c.lines.filter((l) => l[0] === 'c').map((l) => l[1]);

const NODE = {
  'package.json': '{"name":"fx","private":true}\n',
  '.gitignore': 'node_modules/\nignored.txt\n',
  'jest.config.js': "module.exports = { testEnvironment: 'node', setupFiles: ['<rootDir>/test/setup.js'] };\n",
  'test/setup.js': 'global.X = 1;\n',
  'src/h.js': 'module.exports = 1;\n',
  'src/w.js': 'module.exports = 2;\n',
  'src/a.spec.js': `const h = ${RQ}('./h');\ntest('a', () => {});\n`,
  'src/b.spec.js': "test('b', () => {});\n",
  'src/wide.spec.js': `const w = ${RQ}('./w');\ntest('w', () => {});\n`,
  'README.md': 'one\n',
  'data/seed.dat': 'v1\n',
};
// the leg as keys.json would list it: a NARROW (h.js), b NARROW (nothing), wide.spec WIDE (w.js is its member)
const ENTRIES = [
  { file: 'src/a.spec.js', deps: ['src/h.js'] },
  { file: 'src/b.spec.js', deps: [] },
  { file: 'src/wide.spec.js', deps: ['src/w.js'], wide: true },
];

test('T-A33-01 (A34) no claim pass: every path of the universe is in the digest (CORE members, test files, NARROW and WIDE members, data, docs, untracked); ignored files are not; entries change nothing', () => {
  const repo = mkGitRepo(NODE);
  write(repo, 'scratch.txt', 'untracked\n');
  write(repo, 'ignored.txt', 'ignored\n');
  const sp = spineOf(repo);
  const u = gateFpUnclaimed(sp, ENTRIES);
  assert.ok(sp.coreMembers.includes('jest.config.js') && sp.coreMembers.includes('test/setup.js'), 'CORE members are still listed on the spine');
  const all = Object.keys(sp.table.hashes);
  assert.ok(all.includes('scratch.txt') && !all.includes('ignored.txt'), 'the universe is the tree digest\'s (untracked, not ignored)');
  assert.equal(u.unclaimed, all.length, JSON.stringify(u));
  assert.equal(u.claimed, 0);
  assert.equal(u.total, all.length);
  assert.equal(u.inert, 0);
  assert.equal(u.digest, sp.tree, 'the NARROW digest is the WIDE tree digest');
  const err = gateFpUnclaimed(sp, [{ file: 'src/a.spec.js', deps: ['src/h.js'], error: true }, ENTRIES[1], ENTRIES[2]]);
  assert.equal(err.digest, u.digest, 'the entries do not move the digest');
  assert.equal(gateFpUnclaimed(sp, []).digest, u.digest, 'a filtered leg has the same digest as the full leg');
});

test('T-A33-02 (A34) the digest moves on every edit: a NARROW member, a CORE member, a test file, README, data, a WIDE file\'s member, an untracked file', () => {
  const repo = mkGitRepo(NODE);
  assert.match(gateFpUnclaimed(spineOf(repo), ENTRIES).digest, /^[0-9a-f]{64}$/);
  for (const [rel, text] of [['src/h.js', 'module.exports = 3;\n'], ['test/setup.js', 'global.X = 2;\n'], ['src/b.spec.js', "test('b2', () => {});\n"],
    ['README.md', 'two\n'], ['data/seed.dat', 'v2\n'], ['src/w.js', 'module.exports = 9;\n']]) {
    const before = gateFpUnclaimed(spineOf(repo), ENTRIES).digest;
    write(repo, rel, text);
    commit(repo);
    assert.notEqual(gateFpUnclaimed(spineOf(repo), ENTRIES).digest, before, rel + ' moves the digest');
  }
  const before = gateFpUnclaimed(spineOf(repo), ENTRIES).digest;
  write(repo, 'new-untracked.txt', 'x\n');
  assert.notEqual(gateFpUnclaimed(spineOf(repo), ENTRIES).digest, before, 'an untracked, not ignored file joins the digest');
});

test('T-A33-03 gates.inert: a matching path leaves the digest; a bad or match-everything glob is ignored with a line (never narrows by accident)', () => {
  const repo = mkGitRepo(NODE);
  const logs = [];
  const sp = spineOf(repo, { inert: ['**/*.md', '[bad', '**', '*', '**/*'], log: (m) => logs.push(m) });
  const u0 = gateFpUnclaimed(sp, ENTRIES, { log: (m) => logs.push(m) });
  assert.equal(u0.inert, 1);
  assert.deepEqual(u0.ignored.map((x) => x[0]).sort(), ['*', '**', '**/*', '[bad'].sort());
  assert.ok(logs.some((l) => l.includes('gates.inert pattern ignored (matches every path): **')));
  assert.ok(logs.some((l) => l.includes('gates.inert pattern ignored (invalid): [bad')));
  write(repo, 'README.md', 'two\n');
  commit(repo);
  assert.equal(gateFpUnclaimed(spineOf(repo, { inert: ['**/*.md'] }), ENTRIES).digest, u0.digest, 'an inert README edit keeps the digest');
  write(repo, 'data/seed.dat', 'v2\n');
  commit(repo);
  assert.notEqual(gateFpUnclaimed(spineOf(repo, { inert: ['**/*.md'] }), ENTRIES).digest, u0.digest, 'a non-inert edit still moves it');
  const c = gateFpInertCompile(['docs/**', '*.md']);
  assert.equal(c.match('docs/a/b.txt'), 'docs/**');
  assert.equal(c.match('x/y/README.md'), '*.md', 'a glob without a slash matches the basename (the NEVER-set rule)');
  assert.equal(c.match('src/a.js'), null);
});

test('T-A33-04 gateKeyFor: a NARROW key carries `@unclaimed/ {digest}`; without a digest the tree digest stands in (A34: the same value); a WIDE key has the tree line instead', () => {
  const repo = mkGitRepo(NODE);
  const sp = spineOf(repo);
  const u = gateFpUnclaimed(sp, ENTRIES);
  const k = gateKeyFor(sp, { file: 'src/a.spec.js', deps: ['src/h.js'], unclaimed: u.digest });
  assert.equal(k.class, 'NARROW');
  assert.ok(k.lines.includes(['dep', GATE_FP_UNCLAIMED_DEP, u.digest].join('\t')), k.lines.join('\n'));
  const kTree = gateKeyFor(sp, { file: 'src/a.spec.js', deps: ['src/h.js'] });
  assert.ok(kTree.lines.includes(['dep', GATE_FP_UNCLAIMED_DEP, sp.tree].join('\t')), 'no digest: the tree digest (fail closed)');
  assert.equal(kTree.key, k.key, 'A34: the digest is the tree digest, so the stand-in gives the same key');
  const kw = gateKeyFor(sp, { file: 'src/wide.spec.js', deps: ['src/w.js'], wide: true, unclaimed: u.digest });
  assert.equal(kw.class, 'WIDE');
  assert.equal(kw.lines.some((l) => l.startsWith('dep\t' + GATE_FP_UNCLAIMED_DEP)), false, 'WIDE keys carry the tree, not the digest');
  // the decide path: spine.json round trip keeps the inert globs and gives the same digest
  const loaded = gateVerdictSpineLoad(JSON.parse(JSON.stringify(gateVerdictSpineDump(sp))));
  assert.deepEqual(loaded.coreMembers, sp.coreMembers);
  const keys = { files: ENTRIES.map((e) => ({ file: e.file, deps: e.deps, unresolved: 0, cls: e.wide ? 'WIDE' : 'NARROW' })), errors: new Map() };
  assert.equal(gateVerdictUnclaimed(loaded, keys).digest, u.digest);
  // A34: core_members no longer matter to the digest (an old spine.json gives the same one)
  const old = gateVerdictSpineDump(sp);
  delete old.core_members;
  const uOld = gateVerdictUnclaimed(gateVerdictSpineLoad(old), keys);
  assert.equal(uOld.digest, u.digest);
});

test('T-A33-05 (R3-C) pytest `-p NAME` in addopts, PYTEST_ADDOPTS or argv walks a repo plugin as CORE; `-p no:x` and installed names are skipped', () => {
  assert.deepEqual(gateFpPytestPlugins(['-m "not integration" -p plug_r3 -p no:cacheprovider -pxdist.plugin', '["-p", "tomlplug"]', '-p do_it_gate']),
    ['plug_r3', 'xdist.plugin', 'tomlplug', 'do_it_gate']);
  const base = { 'tests/test_a.py': 'def test_a(answer):\n    pass\n', 'helper_r3.py': 'V = 1\n' };
  const ini = mkGitRepo({ ...base, 'pytest.ini': '[pytest]\naddopts = -m "not integration"\n    -p plug_r3\n', 'plug_r3.py': `import pytest\nimport helper_r3\n\n@pytest.fixture\ndef answer():\n    return 42\n` });
  const m1 = members(coreOf(ini, 'pytest'));
  assert.ok(m1.includes('plug_r3.py'), 'the addopts plugin is a CORE member: ' + m1.join(','));
  assert.ok(m1.includes('helper_r3.py'), 'and its imports are walked');
  const toml = mkGitRepo({ ...base, 'pyproject.toml': '[tool.pytest.ini_options]\naddopts = ["-p", "plug_t"]\n', 'plug_t.py': 'X = 1\n' });
  assert.ok(members(coreOf(toml, 'pytest')).includes('plug_t.py'), 'the toml list form');
  const argv = mkGitRepo({ ...base, 'pytest.ini': '[pytest]\n', 'plug_a.py': 'X = 1\n', 'plug_e.py': 'X = 1\n' });
  const m3 = members(coreOf(argv, 'pytest', { argv: ['-m', 'pytest', '-p', 'plug_a', '-p', 'no:plug_x'], env: { PYTEST_ADDOPTS: '-p plug_e' } }));
  assert.ok(m3.includes('plug_a.py') && m3.includes('plug_e.py'), 'argv and PYTEST_ADDOPTS: ' + m3.join(','));
  const c4 = coreOf(mkGitRepo({ ...base, 'pytest.ini': '[pytest]\naddopts = -p not_in_repo -p no:plug_r3\n', 'plug_r3.py': 'X = 1\n' }), 'pytest');
  assert.equal(members(c4).includes('plug_r3.py'), false, '`-p no:` is not a load');
  assert.equal(c4.wideAll, false, 'an installed plugin name never widens');
});

test('T-A33-06 (R3-E1) a JSON jest config that names dotenv makes the `.env*` files members (jest.config.json, package.json `jest`)', () => {
  const spec = { 'src/a.spec.js': "test('a', () => {});\n", '.env': 'A=1\n', 'sub/.env.x': 'B=1\n' };
  const j = mkGitRepo({ ...spec, 'package.json': '{"name":"fx"}\n', 'jest.config.json': '{"setupFiles": ["dotenv/config"]}\n' });
  assert.ok(members(coreOf(j, 'jest')).includes('.env'));
  const p = mkGitRepo({ ...spec, 'package.json': '{"name":"fx","jest":{"setupFiles":["dotenv/config"]}}\n' });
  assert.ok(members(coreOf(p, 'jest')).includes('.env'));
  const n = mkGitRepo({ ...spec, 'package.json': '{"name":"fx","devDependencies":{"dotenv":"16"},"jest":{"testEnvironment":"node"}}\n' });
  assert.equal(members(coreOf(n, 'jest')).includes('.env'), false, 'dotenv outside the jest key loads nothing');
});

test('T-A33-07 (R3-E3) `<rootDir>/…` in a spread or re-exported base config resolves to the repository root and is walked as CORE', () => {
  const spread = mkGitRepo({
    'package.json': '{"name":"fx"}\n',
    'jest.base.js': "module.exports = { setupFiles: ['<rootDir>/test/setup.js'] };\n",
    'jest.config.js': `const base = ${RQ}('./jest.base');\nmodule.exports = { ...base, testEnvironment: 'node' };\n`,
    'test/setup.js': `${RQ}('./setup-helper');\n`,
    'test/setup-helper.js': 'global.Y = 1;\n',
    'src/a.spec.js': "test('a', () => {});\n",
  });
  const m = members(coreOf(spread, 'jest'));
  assert.ok(m.includes('jest.base.js') && m.includes('test/setup.js') && m.includes('test/setup-helper.js'), m.join(','));
  const reexp = mkGitRepo({
    'package.json': '{"name":"fx"}\n',
    'config/jest.base.js': "module.exports = { rootDir: '..', setupFiles: ['<rootDir>/test/setup.js'] };\n",
    'jest.config.js': `module.exports = ${RQ}('./config/jest.base');\n`,
    'test/setup.js': 'global.Y = 1;\n',
    'src/a.spec.js': "test('a', () => {});\n",
  });
  assert.ok(members(coreOf(reexp, 'jest')).includes('test/setup.js'));
});

test('T-A33-08 (R3-B, R3-D/E2) DOTENV_CONFIG_PATH names a member when dotenv is loaded; a vitest leg claims the root `.env*` files', () => {
  const r = mkGitRepo({
    'package.json': '{"name":"fx"}\n',
    'jest.config.js': "module.exports = { setupFiles: ['dotenv/config'] };\n",
    'config/test.env': 'A=1\n',
    'src/a.spec.js': "test('a', () => {});\n",
  });
  assert.ok(members(coreOf(r, 'jest', { env: { DOTENV_CONFIG_PATH: 'config/test.env' } })).includes('config/test.env'));
  assert.equal(members(coreOf(r, 'jest')).includes('config/test.env'), false);
  const v = mkGitRepo({
    'package.json': '{"name":"fx"}\n',
    'vitest.config.ts': "export default { test: {} };\n",
    '.env.test': 'VITE_A=1\n',
    'test/a.test.ts': "import { test } from 'vitest';\ntest('a', () => {});\n",
  });
  assert.ok(members(coreOf(v, 'vitest')).includes('.env.test'));
});

test('T-A33-13 do-it\'s own state (`.do-it/`, `.worktrees/` at any depth) is outside the universe; look-alike names are not', () => {
  const repo = mkGitRepo(NODE);
  const dig = () => gateFpUnclaimed(spineOf(repo), ENTRIES);
  const u0 = dig();
  for (const rel of ['.do-it/state/stop-refusals.json', 'pkg/sub/.do-it/x.json', '.worktrees/w1/notes.txt', 'pkg/.worktrees/w2/a.js']) {
    write(repo, rel, 'one\n');
    assert.equal(dig().digest, u0.digest, 'an untracked write under ' + rel);
    write(repo, rel, 'two\n');
    commit(repo);
    assert.equal(dig().digest, u0.digest, 'a tracked edit of ' + rel);
  }
  assert.equal(dig().unclaimed, u0.unclaimed);
  for (const rel of ['.do-it-notes.md', 'x.do-it/y.json', 'pkg2/.do-it', 'pkg/my.worktrees/z.txt', 'worktrees/z.txt']) {
    const before = dig().digest;
    write(repo, rel, 'x\n');
    assert.notEqual(dig().digest, before, rel + ' is an ordinary file');
  }
});
