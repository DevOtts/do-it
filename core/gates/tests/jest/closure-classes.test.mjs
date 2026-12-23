import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, test } from 'node:test';
import { CLOSURE, FILTER, FAKE_DECIDE_CMD, cleanup, fakeResolver, minimalManifest, mkRepo, tmpDir } from '../helpers.mjs';

after(cleanup);
const require = createRequire(import.meta.url);
const closure = require(CLOSURE);
const filter = require(FILTER);

const REPO = {
  'tmpl.spec.js': "const name = 'x';\nrequire(`./dyn/${name}`);\ntest('t', () => {});\n",
  'wide1.spec.js': "const fs = require('fs');\nfs.readFileSync(__filename);\ntest('t', () => {});\n",
  'member.spec.js': "require('./execmod');\ntest('t', () => {});\n",
  'execmod.js': "module.exports = () => require('child_process').execSync('true');\n",
  'plain.spec.js': "require('./plainmod');\ntest('t', () => {});\n",
  'plainmod.js': "module.exports = 1;\n",
  'boom.spec.js': "require('./plainmod');\ntest('t', () => {});\n",
};

test('T-A1-06 closure classes: template require, readFileSync and a member with execSync are WIDE; a plain spec NARROW; a throwing resolver is unknown and still runs (G-1)', async () => {
  const repo = mkRepo(REPO);
  const dir = tmpDir('a1-run-');
  const manifest = minimalManifest(dir);
  const paths = ['tmpl.spec.js', 'wide1.spec.js', 'member.spec.js', 'plain.spec.js'].map((f) => path.join(repo.dir, f));
  const keys = closure.buildKeys({ paths, repo: fs.realpathSync(repo.dir), manifest, resolver: fakeResolver(false), config: {}, argv: [], version: '29.7.0' });
  assert.deepEqual(keys.files.map((f) => f.class), ['WIDE', 'WIDE', 'WIDE', 'NARROW']);
  assert.ok(keys.files.every((f) => !f.unknown));
  assert.equal(keys.files[0].unresolved, 1, 'the template require counts as unresolved');
  assert.deepEqual(keys.files[3].deps.map((d) => d.path), ['plain.spec.js', 'plainmod.js']);

  // the throwing resolver: unknown, and the filter keeps the file even when decide omitted it
  const boom = path.join(repo.dir, 'boom.spec.js');
  const k2 = closure.buildKeys({ paths: [boom], repo: fs.realpathSync(repo.dir), manifest, resolver: fakeResolver(true), config: {}, argv: [], version: '29.7.0' });
  assert.equal(k2.files[0].unknown, true);
  assert.equal(k2.files[0].class, 'WIDE');
  assert.equal(k2.errors.length, 1);
  const emptyList = path.join(dir, 'empty-list.json');
  fs.writeFileSync(emptyList, JSON.stringify({ files: [] }));
  const env = {
    ...process.env, DO_IT_GATE_MANIFEST: path.join(dir, 'manifest.json'), DO_IT_GATE_DECIDE: FAKE_DECIDE_CMD,
    FAKE_DECIDE_MODE: 'fixed', FAKE_DECIDE_RUNLIST: emptyList,
  };
  const out = await filter.filterPaths([boom, path.join(repo.dir, 'plain.spec.js')], {
    env, cwd: repo.dir, context: { resolver: fakeResolver(true), config: {}, version: '29.7.0' }, log: () => {},
  });
  assert.deepEqual(out.filtered.map((x) => path.basename(x.test)), ['boom.spec.js', 'plain.spec.js'], 'unknown files run (both are unknown under a throwing resolver)');
  const ok = await filter.filterPaths([boom, path.join(repo.dir, 'plain.spec.js')], {
    env, cwd: repo.dir, context: { resolver: { ...fakeResolver(false), resolveModule: (f, s) => (/boom/.test(f) ? fakeResolver(true).resolveModule(f, s) : fakeResolver(false).resolveModule(f, s)) }, config: {}, version: '29.7.0' }, log: () => {},
  });
  assert.deepEqual(ok.filtered.map((x) => path.basename(x.test)), ['boom.spec.js'], 'only the unknown file is added to an empty run list');
});

// CP-02 F-1: every loading form the scan cannot resolve to a static repo path fails toward WIDE (PRD-3 D10, G-7), and an
// async or sync fs read is a §4.6 WIDE trigger (A17). The static forms stay NARROW and keep their dependency.
const V = "module.exports = 1;\n";
const FORMS = [
  // [file, source, class, dependency the closure must hold (NARROW rows only)]
  // the six forms CP-02 round 1 found NARROW
  ['m1-require-actual-var.spec.js', "const p = './v';\ntest('t', () => { expect(jest.requireActual(p)).toBe(1); });\n", 'WIDE'],
  ['m2-require-call.spec.js', "test('t', () => { expect(require.call(null, './v')).toBe(1); });\n", 'WIDE'],
  ['m3-fs-promises.spec.js', "test('t', async () => { await require('fs').promises.readFile(__dirname + '/v.js'); });\n", 'WIDE'],
  ['m4-create-require.spec.js', "const { createRequire } = require('node:module');\ntest('t', () => { expect(createRequire(__filename)('./v')).toBe(1); });\n", 'WIDE'],
  ['m5-aliased-require.spec.js', "const mod = require;\ntest('t', () => { expect(mod('./v')).toBe(1); });\n", 'WIDE'],
  ['m6-eval-require.spec.js', "test('t', () => { expect(eval('require')('./v')).toBe(1); });\n", 'WIDE'],
  // the further forms named in the fix brief
  ['x1-require-apply.spec.js', "test('t', () => { expect(require.apply(null, ['./v'])).toBe(1); });\n", 'WIDE'],
  ['x2-jest-mock-var.spec.js', "const p = './v';\njest.mock(p);\ntest('t', () => {});\n", 'WIDE'],
  ['x3-require-mock-var.spec.js', "const p = './v';\ntest('t', () => { jest.requireMock(p); });\n", 'WIDE'],
  ['x4-import-var.spec.js', "const p = './v.js';\ntest('t', async () => { await import(p); });\n", 'WIDE'],
  ['x5-fs-promises-import.spec.js', "import { readFile } from 'fs/promises';\ntest('t', async () => { await readFile(__dirname + '/v.js'); });\n", 'WIDE'],
  ['x6-fs-readfile-cb.spec.js', "const fs = require('fs');\ntest('t', (done) => { fs.readFile(__dirname + '/v.js', done); });\n", 'WIDE'],
  ['x7-optional-call.spec.js', "test('t', () => { expect(require?.('./v')).toBe(1); });\n", 'WIDE'],
  ['x8-bracket-require.spec.js', "test('t', () => { expect(module['require']('./v')).toBe(1); });\n", 'WIDE'],
  ['x9-main-require.spec.js', "test('t', () => { expect(require.main.require('./v')).toBe(1); });\n", 'WIDE'],
  ['x10-destructured-jest.spec.js', "const { requireActual } = jest;\ntest('t', () => { expect(requireActual('./v')).toBe(1); });\n", 'WIDE'],
  ['x11-new-function.spec.js', "test('t', () => { expect(new Function('r', 'return r')(1)).toBe(1); });\n", 'WIDE'],
  ['x12-open-read-sync.spec.js', "const { openSync, readSync } = require('node:fs');\ntest('t', () => { readSync(openSync(__dirname + '/v.js', 'r'), Buffer.alloc(1)); });\n", 'WIDE'],
  ['x13-transitive.spec.js', "require('./hop');\ntest('t', () => {});\n", 'WIDE'],
  ['x14-jest-bracket.spec.js', "test('t', () => { expect(jest['requireActual']('./v')).toBe(1); });\n", 'WIDE'],
  ['x15-backtick-fs.spec.js', "const f = require(`fs`).promises;\ntest('t', async () => { const h = await f.open(__dirname + '/v.js'); await h.close(); });\n", 'WIDE'],
  ['x16-read-stream-param.spec.js', "const rd = (io, p) => io.createReadStream(p);\ntest('t', () => { expect(typeof rd).toBe('function'); });\n", 'WIDE'],
  ['x17-backtick-vm.spec.js', "const vm = require(`vm`);\ntest('t', () => { expect(vm.runInNewContext('1')).toBe(1); });\n", 'WIDE'],
  // the eight forms CP-02 round 1 found caught: static literals stay NARROW with the dependency, the rest WIDE
  ['c1-require-literal.spec.js', "test('t', () => { expect(require('./v')).toBe(1); });\n", 'NARROW', 'v.js'],
  ['c2-import-static.spec.js', "import v from './v';\ntest('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
  ['c3-import-literal.spec.js', "test('t', async () => { await import('./v'); });\n", 'NARROW', 'v.js'],
  ['c4-jest-mock-literal.spec.js', "jest.mock('./v', () => ({}));\ntest('t', () => {});\n", 'NARROW', 'v.js'],
  ['c5-require-actual-literal.spec.js', "test('t', () => { expect(jest.requireActual('./v')).toBe(1); });\n", 'NARROW', 'v.js'],
  ['c6-module-require.spec.js', "test('t', () => { expect(module.require('./v')).toBe(1); });\n", 'NARROW', 'v.js'],
  ['c7-read-file-sync.spec.js', "const fs = require('fs');\ntest('t', () => { fs.readFileSync(__dirname + '/v.js'); });\n", 'WIDE'],
  ['c8-exec-sync.spec.js', "const cp = require('child_process');\ntest('t', () => { cp.execSync('true'); });\n", 'WIDE'],
  ['c9-require-var.spec.js', "const p = './v';\ntest('t', () => { expect(require(p)).toBe(1); });\n", 'WIDE'],
  // static-safe neighbours that must not over-fire
  ['n1-require-resolve.spec.js', "test('t', () => { expect(typeof require.resolve('./v')).toBe('string'); });\n", 'NARROW', 'v.js'],
  ['n2-lint-comment.spec.js', "// eslint-disable-next-line @typescript-eslint/no-require-imports\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
  ['n3-jest-members.spec.js', "jest.mock('./v');\nconst f = jest.fn();\njest.spyOn(console, 'log');\ntest('t', () => { expect(f).not.toHaveBeenCalled(); });\n", 'NARROW', 'v.js'],
  ['n4-main-guard.spec.js', "const k = 'module';\nif (require.main === module) { console.log(k); }\ntest('t', () => {});\n", 'NARROW'],
];

test('T-A1-06b closure classes: every dynamic-loading form and every fs read is WIDE; static literals stay NARROW with their dependency (CP-02 F-1, D10, A17)', () => {
  const files = { 'v.js': V, 'hop.js': "const r = require;\nmodule.exports = r('./v');\n" };
  for (const [f, src] of FORMS) files[f] = src;
  const repo = mkRepo(files);
  const dir = tmpDir('a1-run-');
  const manifest = minimalManifest(dir);
  const paths = FORMS.map(([f]) => path.join(repo.dir, f));
  const keys = closure.buildKeys({ paths, repo: fs.realpathSync(repo.dir), manifest, resolver: fakeResolver(false), config: {}, argv: [], version: '29.7.0' });
  const got = keys.files.map((x) => [x.file, x.class]);
  const want = FORMS.map(([f, , cls]) => [f, cls]);
  assert.deepEqual(got, want);
  assert.ok(keys.files.every((x) => !x.unknown), JSON.stringify(keys.errors));
  for (const [f, , cls, dep] of FORMS) {
    if (cls !== 'NARROW') continue;
    const row = keys.files.find((x) => x.file === f);
    assert.deepEqual(row.deps.map((d) => d.path), dep ? [f, dep] : [f], f + ' keeps exactly its static dependency');
  }
});

// A22 precision: the §4.6 `glob` token is not a substring of `global…` and `git ` needs a word start. On the pilot jest leg
// every spec importing the jest globals package, and every file carrying an eslint `global-require` comment, was WIDE.
// The real glob forms and every other §4.6 token stay WIDE (fail-closed direction: only the false continuation is cut).
const PRECISION = [
  ['p1-jest-globals.spec.js', "import { describe, expect, it } from '@jest/globals';\nimport v from './v';\nit('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
  ['p2-global-require-lint.spec.js', "// eslint-disable-next-line global-" + "require\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
  ['p3-global-this.spec.js', "globalThis.flag = true;\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
  ['p4-global-setup-key.spec.js', "const cfg = { globalSetup: 'x', globals: {} };\nconst v = require('./v');\ntest('t', () => { expect(cfg && v).toBe(1); });\n", 'NARROW', 'v.js'],
  ['p5-digit-comment.spec.js', "// a 6-digit code\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
  ['p6-global-node.spec.js', "global.flag = true;\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
  // CP-04: the A22 prose and `//`-line exemptions are withdrawn, so these three are WIDE again (comments are not stripped)
  ['p7-require-verb-comment.spec.js', "// these routes require admin\n/** Ask the probe and require a REAL answer. */\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'WIDE'],
  ['p8-require-verb-string.spec.js', "const msg = 'callers require\tan id';\nconst v = require('./v');\ntest('t', () => { expect(msg && v).toBe(1); });\n", 'WIDE'],
  ['p9-line-comments.spec.js', "// Lazy require: the context imports this module.\n  // see import(name, opts) and jest.mock(p) below\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'WIDE'],
  ['r7-interpolated-template-line.spec.js', "const p = './v';\nconst s = `\n// ${require(p)}\n`;\ntest('t', () => { expect(s).toBeTruthy(); });\n", 'WIDE'],
  ['r8-block-comment-ends-mid-line.spec.js', "/*\n// note */ const r = require;\ntest('t', () => { expect(r).toBeTruthy(); });\n", 'WIDE'],
  ['r9-trailing-comment-after-code.spec.js', "const r = require; // Lazy require: x\ntest('t', () => { expect(r).toBeTruthy(); });\n", 'WIDE'],
  ['r10-template-closes-on-comment-line.spec.js', "const s = `\n//`; const r = require;\ntest('t', () => { expect(s && r).toBeTruthy(); });\n", 'WIDE'],
  ['r11-continued-string-line.spec.js', "const s = 'a\\\n// '; const r = require;\ntest('t', () => { expect(s && r).toBeTruthy(); });\n", 'WIDE'],
  ['r12-jsx-child-line.spec.js', "const p = './v';\nconst el = (\n  <p>\n  // {require(p)}\n  </p>\n);\ntest('t', () => { expect(el).toBeTruthy(); });\n", 'WIDE'],
  ['r1-require-as-cast.spec.js', "test('t', () => { expect((require as any)('./v')).toBe(1); });\n", 'WIDE'],
  ['r2-require-instanceof.spec.js', "test('t', () => { expect(require instanceof Function).toBe(true); });\n", 'WIDE'],
  ['r3-require-in.spec.js', "test('t', () => { expect(require in globalThis).toBe(false); });\n", 'WIDE'],
  ['r4-require-newline-asi.spec.js', "const r = require\nfoo();\ntest('t', () => { expect(r).toBeTruthy(); });\n", 'WIDE'],
  ['r5-require-tagged-template.spec.js', "test('t', () => { expect(require`./v`).toBe(1); });\n", 'WIDE'],
  ['r6-require-satisfies.spec.js', "const r = require satisfies unknown;\ntest('t', () => { expect(r).toBeTruthy(); });\n", 'WIDE'],
  ['w1-glob-package.spec.js', "const glob = require('glob');\ntest('t', () => { expect(glob).toBeTruthy(); });\n", 'WIDE'],
  ['w2-fast-glob.spec.js', "import fg from 'fast-glob';\ntest('t', () => { expect(fg).toBeTruthy(); });\n", 'WIDE'],
  ['w3-globby.spec.js', "import { globby } from 'globby';\ntest('t', () => { expect(globby).toBeTruthy(); });\n", 'WIDE'],
  ['w4-tinyglobby.spec.js', "import { glob as g } from 'tinyglobby';\ntest('t', () => { expect(g).toBeTruthy(); });\n", 'WIDE'],
  ['w5-glob-sync.spec.js', "const files = (o) => o.globSync('*.js');\ntest('t', () => { expect(typeof files).toBe('function'); });\n", 'WIDE'],
  ['w6-meta-glob.spec.js', "const mods = (m) => m.glob('./*.js');\ntest('t', () => { expect(typeof mods).toBe('function'); });\n", 'WIDE'],
  ['w7-git-command.spec.js', "const cmd = `git status`;\ntest('t', () => { expect(cmd).toBeTruthy(); });\n", 'WIDE'],
  ['w8-lstat.spec.js', "const st = (o, p) => o.lstatSync(p);\ntest('t', () => { expect(typeof st).toBe('function'); });\n", 'WIDE'],
];

test('T-A1-06c closure classes (A22 precision, CP-04 revert): `@jest/globals`, `global-require`, `globalThis`, `globalSetup`, `global.` and `digit ` are not WIDE by themselves; the verb `require` in prose and in whole `//` comment lines is WIDE again (A22 exemptions withdrawn); a `//` line holding `${`, `*/`, a backtick or `{`, one after a backslash-ended line, and a trailing comment after code still count; `require` as a value (cast, instanceof, in, ASI, tagged template, satisfies) stays WIDE; the glob package, fast-glob, globby, tinyglobby, globSync, `.glob(`, a git command and lstatSync stay WIDE', () => {
  const files = { 'v.js': V };
  for (const [f, src] of PRECISION) files[f] = src;
  const repo = mkRepo(files);
  const dir = tmpDir('a1-run-');
  const manifest = minimalManifest(dir);
  const paths = PRECISION.map(([f]) => path.join(repo.dir, f));
  const keys = closure.buildKeys({ paths, repo: fs.realpathSync(repo.dir), manifest, resolver: fakeResolver(false), config: {}, argv: [], version: '29.7.0' });
  assert.deepEqual(keys.files.map((x) => [x.file, x.class]), PRECISION.map(([f, , cls]) => [f, cls]));
  for (const [f, , cls, dep] of PRECISION) {
    if (cls !== 'NARROW') continue;
    assert.deepEqual(keys.files.find((x) => x.file === f).deps.map((d) => d.path), [f, dep], f + ' keeps exactly its static dependency');
  }
});

// CP-04 (A22 withdrawn, A29): the forms that hid a load from the scan. F1 to F6 are the comment-exemption bypasses (the raw
// line terminators LS, PS and a lone CR; LS inside a string; JSX text and a JSX attribute string whose physical line starts
// with `//`); G1 to G3 reach the loader without a `require` token. The static neighbours stay NARROW.
const LSC = String.fromCharCode(0x2028);
const PSC = String.fromCharCode(0x2029);
const CP04 = [
  ['f1-ls-comment.spec.js', `const name = './v';\n// note${LSC}const m = require(name);\ntest('t', () => { expect(m).toBe(1); });\n`, 'WIDE'],
  ['f2-ps-comment.spec.js', `const name = './v';\n// note${PSC}const m = require(name);\ntest('t', () => { expect(m).toBe(1); });\n`, 'WIDE'],
  ['f3-cr-comment.spec.js', "const name = './v';\n// note\rconst m = require(name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['f4-ls-in-string.spec.js', `const name = './v';\nconst s = 'a${LSC}// b'; const m = require(name);\ntest('t', () => { expect(s && m).toBe(1); });\n`, 'WIDE'],
  ['f5-jsx-text.spec.js', "const name = './v';\nconst el = <p>\n  // TODO copy </p>; const m = require(name);\ntest('t', () => { expect(el && m).toBe(1); });\n", 'WIDE'],
  ['f6-jsx-attr.spec.js', "const name = './v';\nconst el = <a title=\"x\n// y\" />; const m = require(name);\ntest('t', () => { expect(el && m).toBe(1); });\n", 'WIDE'],
  ['g1-identifier-escape.spec.js', "const name = './v';\nconst m = \\u0072equire(name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g1b-codepoint-escape.spec.js', "const name = './v';\nconst m = \\u{72}equire(name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g2-arguments-index.spec.js', "const name = './v';\nconst m = arguments[2](name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g2b-arguments-destructured.spec.js', "const name = './v';\nconst [, , r] = arguments;\ntest('t', () => { expect(r(name)).toBe(1); });\n", 'WIDE'],
  ['g3-module-computed.spec.js', "const name = './v';\nconst m = module['req' + 'uire'](name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g3b-module-hex-key.spec.js', "const name = './v';\nconst m = module['\\x72equire'](name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g3c-global-computed.spec.js', "const k = 'ev' + 'al';\ntest('t', () => { expect(globalThis[k]('1')).toBe(1); });\n", 'WIDE'],
  ['g3d-process-optional-bracket.spec.js', "test('t', () => { expect(process?.['main' + 'Module']).toBeUndefined(); });\n", 'WIDE'],
  ['g3f-ts-cast-bracket.spec.js', "const name = './v';\nconst m = (module as any)['req' + 'uire'](name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g3g-non-null-bracket.spec.js', "const name = './v';\nconst m = module!['req' + 'uire'](name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g3h-paren-bracket.spec.js', "const name = './v';\nconst m = (module)['req' + 'uire'](name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g3i-comment-bracket.spec.js', "const name = './v';\nconst m = module /* c */ ['req' + 'uire'](name);\ntest('t', () => { expect(m).toBe(1); });\n", 'WIDE'],
  ['g3j-destructured-module.spec.js', "const name = './v';\nconst { ['req' + 'uire']: r } = module;\ntest('t', () => { expect(r(name)).toBe(1); });\n", 'WIDE'],
  ['g3k-aliased-global.spec.js', "const g = globalThis;\ntest('t', () => { expect(g['ev' + 'al']('1')).toBe(1); });\n", 'WIDE'],
  ['g3e-module-constructor.spec.js', "test('t', () => { expect(module.constructor).toBeTruthy(); });\n", 'WIDE'],
  ['n5-global-dot.spec.js', "globalThis.flag = 1;\nprocess.env.X = '1';\nconst { env } = process;\n(globalThis as any).y = env;\nif (require.main === module) { module.exports = {}; }\nconst v = require('./v');\ntest('t', () => { expect(v).toBe(1); });\n", 'NARROW', 'v.js'],
];

test('T-A1-06d closure classes (CP-04, A29): the LS/PS/CR line ends, LS in a string, JSX text and attribute lines (F1 to F6), an identifier escape, `arguments`, a computed member of module/globalThis/process (also through a TS cast, `!`, parentheses or a block comment) and module/globalThis aliased or destructured (G1 to G3) are WIDE; `globalThis.x`, `process.env`, `module.exports`, `const { env } = process` and the `require.main === module` guard stay NARROW', () => {
  const files = { 'v.js': V };
  for (const [f, src] of CP04) files[f] = src;
  const repo = mkRepo(files);
  const dir = tmpDir('a1-run-');
  const manifest = minimalManifest(dir);
  const paths = CP04.map(([f]) => path.join(repo.dir, f));
  const keys = closure.buildKeys({ paths, repo: fs.realpathSync(repo.dir), manifest, resolver: fakeResolver(false), config: {}, argv: [], version: '29.7.0' });
  assert.deepEqual(keys.files.map((x) => [x.file, x.class]), CP04.map(([f, , cls]) => [f, cls]));
  for (const [f, , cls, dep] of CP04) {
    if (cls !== 'NARROW') continue;
    assert.deepEqual(keys.files.find((x) => x.file === f).deps.map((d) => d.path), [f, dep], f + ' keeps exactly its static dependency');
  }
  // each G form is WIDE through the dynamic scan alone (not the §4.6 list): the escape, arguments and the bracket
  for (const [f, src] of CP04.filter(([f]) => /^g/.test(f))) assert.ok(closure.dynamicLoads(src) > 0, f);
});
