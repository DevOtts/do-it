// CP-04 fail-open regressions on installed jest through the real `gate run` and the real `gate decide` (CONTRACT §11 A22
// as amended after CP-04, A29). Each spec hides a load of its own dependency from the closure scan: a line terminator the
// old `//`-line drop did not know (LS, PS, lone CR, LS inside a string), a JSX text or attribute line that starts with
// `//` (ts-jest), an identifier escape, `arguments[…]`, or a computed member on `module`. Run 1 passes; every hidden
// dependency is then edited to fail; run 2 must run each such spec now and report FAIL, never compose the old PASS.
// A static-require control spec proves run 2 still reuses what it may (otherwise a FRESH run proves nothing).
// One repo per transform, two `gate run`s each, shared by the cases (one test per case, so each case is tallied alone).
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, cleanup, gitEnv, needReal, tmpDir } from '../helpers.mjs';

after(cleanup);
const BIN = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');
const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);
const CR = '\r';
const BS = '\\';
const RQ = 'req' + 'uire';

function repoWith(real, files) {
  const dir = tmpDir('cp04-jest-');
  const home = tmpDir('cp04-jest-home-');
  const env = gitEnv(home);
  const git = (...a) => cp.execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.autocrlf', 'false');
  const all = {
    '.gitignore': '.do-it/\nnode_modules\n',
    'package.json': JSON.stringify({ name: 'cp04-fixture', private: true }) + '\n',
    ...files,
  };
  for (const [rel, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  fs.symlinkSync(real.nodeModules, path.join(dir, 'node_modules'));
  return { dir, env, git, store: path.join(dir, '.git', 'do-it', 'gate-results', 'results.jsonl') };
}

function gateRun(repo, real) {
  const r = cp.spawnSync(process.execPath, [BIN, 'gate', 'run', '--scope', 'push', '--runner', 'jest', '--json', '--', real.bin, '--ci', '--runInBand'], {
    cwd: repo.dir, env: repo.env, encoding: 'utf8', timeout: 300000,
  });
  const lines = (r.stdout || '').trim().split('\n').filter(Boolean);
  let out = null;
  try { out = JSON.parse(lines[lines.length - 1]); } catch { out = null; }
  return { code: r.status, out, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function finishesOf(repo, runId) {
  return fs.readFileSync(repo.store, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === runId);
}

// spec body: `pre` + the hiding line + an assertion on `m`. The dependency `src/<id>.js` exports 1, edited to 2.
const js = (id, hide) => `const name = './${id}';\n${hide}\ntest('${id}', () => { expect(m).toBe(1); });\n`;
const JS_CASES = {
  F1: { why: 'LS ends a line comment in JS', src: js('f1', `// note${LS}const m = ${RQ}(name);`), raw: LS },
  F2: { why: 'PS ends a line comment in JS', src: js('f2', `// note${PS}const m = ${RQ}(name);`), raw: PS },
  F3: { why: 'a lone CR ends a line comment in JS', src: js('f3', `// note${CR}const m = ${RQ}(name);`), raw: CR },
  F4: { why: 'LS is legal inside a string, so a fake line starts with //', src: js('f4', `const s = 'a${LS}// b'; const m = ${RQ}(name);`), raw: LS },
  G1: { why: 'an identifier escape spells the loader', src: js('g1', `const m = ${BS}u0072equire(name);`), raw: BS + 'u0072' },
  G2: { why: "the module wrapper's arguments[2] is the loader", src: js('g2', 'const m = arguments[2](name);'), raw: 'arguments[' },
  G3: { why: 'a computed member of module reaches the loader', src: js('g3', "const m = module['req' + 'uire'](name);"), raw: "module['" },
};
const TSX_JEST_CONFIG = "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.tsx', '<rootDir>/src/**/*.spec.ts'],\n"
  + "  moduleFileExtensions: ['tsx', 'ts', 'js', 'json'],\n"
  + "  transform: { '^.+\\\\.tsx?$': ['ts-jest', { diagnostics: false, tsconfig: { jsx: 'react', jsxFactory: 'h', module: 'commonjs', target: 'es2019' } }] } };\n";
const tsx = (id, body) => `const h = (..._a: any[]) => null;\nconst name = './${id}';\n${body}\ntest('${id}', () => { expect(el).toBe(null); expect(m).toBe(1); });\n`;
const TSX_CASES = {
  F5: { why: 'JSX text closes with a tag on a line that starts with //', src: tsx('f5', `const el = <p>\n  // TODO copy </p>; const m = ${RQ}(name);`), raw: '  // TODO copy </p>' },
  F6: { why: 'a JSX attribute string spans lines; its second line starts with //', src: tsx('f6', `const el = <a title="x\n// y" />; const m = ${RQ}(name);`), raw: '// y" />' },
};

function scenario(real, cases, o) {
  const files = { 'src/w.js': 'module.exports = 1;\n', ...(o.files || {}) };
  for (const [id, c] of Object.entries(cases)) {
    const low = id.toLowerCase();
    files[`src/${low}.js`] = 'module.exports = 1;\n';
    files[`src/${low}.spec.${o.ext}`] = c.src;
  }
  files[`src/static.spec.${o.ext === 'tsx' ? 'ts' : 'js'}`] = `test('static', () => { expect(${RQ}('./w')).toBe(1); });\n`;
  // A33: a spec that names every hidden dependency statically claims them. Under A34 (no claim set) the edit moves the
  // whole-tree digest on every key, so every spec reruns, the control included; the case can no longer tell the
  // evasive spec's own fix from the digest (disclosed in the A34 report).
  files[`src/claim.spec.${o.ext === 'tsx' ? 'ts' : 'js'}`] = Object.keys(cases).map((id) => `const ${id.toLowerCase()} = ${RQ}('./${id.toLowerCase()}');\n`).join('')
    + `test('claim', () => { expect([${Object.keys(cases).map((id) => id.toLowerCase()).join(', ')}].length).toBeGreaterThan(0); });\n`;
  const repo = repoWith(real, files);
  for (const [id, c] of Object.entries(cases)) {
    const bytes = fs.readFileSync(path.join(repo.dir, 'src', `${id.toLowerCase()}.spec.${o.ext}`), 'utf8');
    assert.ok(bytes.includes(c.raw), id + ': the fixture holds the exact form');
    if (/^F/.test(id)) assert.ok(!bytes.includes(BS + 'u'), id + ': no backslash-u escape (it would turn WIDE for another reason)');
  }
  const r1 = gateRun(repo, real);
  const f1 = r1.out ? finishesOf(repo, r1.out.run_id) : [];
  for (const id of Object.keys(cases)) fs.writeFileSync(path.join(repo.dir, 'src', `${id.toLowerCase()}.js`), 'module.exports = 2;\n');
  repo.git('commit', '-q', '-am', 'edit every hidden dependency');
  const r2 = gateRun(repo, real);
  const f2 = r2.out ? finishesOf(repo, r2.out.run_id) : [];
  return { r1, f1, r2, f2, n: Object.keys(cases).length + 2 };
}

const memo = new Map();
function once(key, fn) {
  if (!memo.has(key)) memo.set(key, fn());
  return memo.get(key);
}

function checkCase(t, s, id, ext) {
  const file = `src/${id.toLowerCase()}.spec.${ext}`;
  assert.equal(s.r1.code, 0, s.r1.stdout + s.r1.stderr.slice(-1500));
  assert.equal(s.f1.length, s.n, 'run 1 ran every file');
  assert.ok(s.f1.every((r) => r.result === 'PASS'), JSON.stringify(s.f1.map((r) => [r.file, r.result])));
  const row = s.f2.find((r) => r.file === file);
  t.diagnostic(id + ' run 2: ' + (s.r2.out && s.r2.out.line));
  assert.ok(row, id + ' was not run in run 2 (a stale PASS was reused): ' + (s.r2.out && s.r2.out.line));
  assert.equal(row.result, 'FAIL');
  assert.ok(s.f2.some((r) => /static\.spec/.test(r.file) && r.result === 'PASS'), 'A34: the static control reruns too');
  assert.equal(s.r2.out.reused, 0, 'A34: any edit reruns every spec: ' + s.r2.out.line);
  assert.notEqual(s.r2.code, 0);
  assert.notEqual(s.r2.out.outcome, 'GATE_PASS_COMPOSED');
  assert.doesNotMatch(s.r2.out.line, /PASS ·/);
}

for (const [id, c] of Object.entries(JS_CASES)) {
  test(`T-CP04-${id} [REAL] jest: ${c.why}; the edited dependency reruns the spec and the gate FAILs (never COMPOSED PASS)`, (t) => {
    const real = needReal(t);
    if (!real) return;
    const s = once('js', () => scenario(real, JS_CASES, {
      ext: 'js', files: { 'jest.config.js': "module.exports = { testEnvironment: 'node', testMatch: ['<rootDir>/src/**/*.spec.js'] };\n" },
    }));
    checkCase(t, s, id, 'js');
  });
}

function tsJest(real) {
  try {
    fs.statSync(path.join(real.nodeModules, 'ts-jest', 'package.json'));
    fs.statSync(path.join(real.nodeModules, 'typescript', 'package.json'));
    return true;
  } catch {
    return false;
  }
}

for (const [id, c] of Object.entries(TSX_CASES)) {
  test(`T-CP04-${id} [REAL] jest + ts-jest (.tsx): ${c.why}; the edited dependency reruns the spec and the gate FAILs (never COMPOSED PASS)`, (t) => {
    const real = needReal(t);
    if (!real) return;
    if (!tsJest(real)) {
      const msg = 'IMPLEMENTED-NOT-VERIFIED: ts-jest or typescript is not installed next to DO_IT_REAL_JEST';
      process.stdout.write(msg + '\n');
      t.skip(msg);
      return;
    }
    const s = once('tsx', () => scenario(real, TSX_CASES, { ext: 'tsx', files: { 'jest.config.js': TSX_JEST_CONFIG } }));
    checkCase(t, s, id, 'tsx');
  });
}
