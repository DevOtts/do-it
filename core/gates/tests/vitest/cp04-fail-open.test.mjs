// CP-04 F7 on installed vitest through the real `gate run` (CONTRACT §11 A22 as amended after CP-04). vite's module graph
// does not record a variable `import()`, so the dynamic scan carries the whole load. A line comment ended by LS (a JS line
// terminator the old `//`-line drop did not know) hid that load. Run 1 passes; the dependency is edited to fail; run 2
// must run the file now and report FAIL, never compose the old PASS.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { REPO_ROOT, gitEnv } from '../helpers.mjs';
import { cleanup, mkVtRepo, needReal, write } from './helpers.mjs';

after(cleanup);
const BUNDLE = path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs');
const LS = String.fromCharCode(0x2028);

function gateRun(repo) {
  const r = cp.spawnSync(process.execPath, [BUNDLE, 'gate', 'run', '--scope', 'edit', '--runner', 'vitest', '--json'], {
    cwd: repo.dir, env: { ...gitEnv(repo.home), FIXTURE_VITE_CACHE: repo.cache }, encoding: 'utf8', timeout: 300000,
  });
  let out = null;
  try { out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch { out = null; }
  return { code: r.status, out, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function finishesOf(repo, runId) {
  const f = path.join(repo.dir, '.git', 'do-it', 'gate-results', 'results.jsonl');
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => r.type === 'finish' && r.run_id === runId);
}

test('T-CP04-F7 [REAL] vitest: a variable import() after a line comment ended by LS; the edited dependency reruns the file and the gate FAILs (never COMPOSED PASS)', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  write(repo, 'src/hidden.ts', 'export const v = 1;\n');
  const spec = "import { expect, test } from 'vitest';\n\nconst name = '../src/hidden.ts';\n"
    + `// note${LS}const p = import(name);\n`
    + "test('f7', async () => {\n  expect((await p).v).toBe(1);\n});\n";
  write(repo, 'test/hidden.test.ts', spec);
  // A33: a spec that names the hidden module by a literal claims it, so its edit leaves the unclaimed digest alone and
  // the hidden file must rerun through its own key while the static specs stay reused
  write(repo, 'test/claim.test.ts', "import { expect, test } from 'vitest';\n\nconst claimed = 'src/hidden.ts';\ntest('claim', () => {\n  expect(claimed).toBeTruthy();\n});\n");
  const bytes = fs.readFileSync(path.join(repo.dir, 'test/hidden.test.ts'), 'utf8');
  assert.ok(bytes.includes(LS) && !bytes.includes('\\u'), 'the fixture holds a raw LS and no backslash-u escape');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'f7');
  const r1 = gateRun(repo);
  assert.equal(r1.code, 0, r1.stdout + r1.stderr.slice(-1500));
  const f1 = finishesOf(repo, r1.out.run_id);
  assert.equal(f1.find((r) => r.file === 'test/hidden.test.ts').result, 'PASS');
  write(repo, 'src/hidden.ts', 'export const v = 2;\n');
  const r2 = gateRun(repo);
  const f2 = finishesOf(repo, r2.out.run_id);
  t.diagnostic('T-CP04-F7 run 2: ' + r2.out.line);
  const row = f2.find((r) => r.file === 'test/hidden.test.ts');
  assert.ok(row, 'the hidden file was not run in run 2 (a stale PASS was reused): ' + r2.out.line);
  assert.equal(row.result, 'FAIL');
  assert.equal(r2.out.reused, 0, 'A34: any edit reruns every file: ' + r2.out.line);
  assert.notEqual(r2.code, 0);
  assert.notEqual(r2.out.outcome, 'GATE_PASS_COMPOSED');
});
