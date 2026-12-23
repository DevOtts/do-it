import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { closureOf, dynamicHit } from '../../adapters/vitest/closure.mjs';
import { cleanup, fakeGraph, mkVtRepo, needReal, runListFiles, runVitest, write } from './helpers.mjs';

after(cleanup);

// built from fragments so the scan of this very file stays clean
const FORMS = {
  'aliased createRequire': "const r = createRequire(import.meta.url);\nr('./x');",
  'aliased require': 'const r = req' + "uire;\nr('./x');",
  'eval require': "const r = ev" + "al('req" + "uire');",
  'require.call': "req" + "uire.call(null, './x');",
  'require.apply': "req" + "uire.apply(null, ['./x']);",
  'new Function': "new Func" + "tion('return 1');",
  'non-literal import()': 'await import(name);',
  'template import()': 'await import(`./${name}`);',
  'non-literal vi.mock': 'vi.mock(path);',
  'non-literal vi.importActual': 'await vi.importActual(spec);',
  'async readFile': "await fs.promises.readFile('d.txt');",
  'fs/promises import': "import { read" + "File } from 'fs/promises';",
  'node:fs/promises import': "import fsp from 'node:fs/promises';",
  'stream read': "createRead" + "Stream('d.txt');",
  // the residual forms jest's A17 already counted (A22)
  'vi bracket mock': "vi['mo' + 'ck'](p);",
  'vi bracket literal': "vi['mock']('./x');",
  'destructured vi': 'const { importActual } = vi;',
  'aliased vi': 'const v = vi;',
  'vi import alias': "import { vi as v } from 'vitest';",
  'vi passed as an argument': 'register(vi);',
  'Module._load': "Module._lo" + "ad('./x', null, false);",
  'import of vm': "import vm from 'node:vm';",
  'require of module': "const m = req" + "uire('module');",
  'import of worker_threads': "import { Worker } from 'worker_threads';",
  'backtick vm': "const vm = req" + "uire(`vm`);",
  'require as a cast': "(req" + "uire as any)('./x');",
  'require instanceof': "req" + "uire instanceof Function;",
  'require across a newline (ASI)': "const r = req" + "uire\nfoo();",
  'interpolation on a // template line': "const s = `\n// ${req" + "uire(p)}\n`;",
  'block comment ends mid-line': "/*\n// note */ const r = req" + "uire;",
  'hyphen-glued call': "const x = -req" + "uire(p);",
  'template closes on a // line': "const s = `\n//`; const r = req" + "uire;",
  'continued string on a // line': "const s = 'a\\\n// '; const r = req" + "uire;",
  'vi passed mid-list': 'f(a, vi, b);',
  // CP-04: the A22 prose and `//`-line exemptions are withdrawn (a regex line is not a JS line), so these are WIDE again
  'the verb in a // comment and a JSDoc': "// these routes req" + "uire admin\n/** and req" + "uire a REAL answer */",
  'loaders named in // comment lines': "// Lazy req" + "uire: the context imports this module\n  // vi.mock(p) and import(name) in a comment",
  'F7 LS ends a // comment': '// note' + String.fromCharCode(0x2028) + 'const p = import(name);',
  'PS ends a // comment': '// note' + String.fromCharCode(0x2029) + 'const p = import(name);',
  'lone CR ends a // comment': '// note\rconst p = import(name);',
  'LS inside a string': "const s = 'a" + String.fromCharCode(0x2028) + "// b'; const p = import(name);",
  'JSX text line': 'const el = <p>\n  // TODO </p>; const p = import(name);',
  'JSX attribute line': 'const el = <a title="x\n// y" />; const p = import(name);',
  // CP-04 (A29) analogues of the jest G forms
  'identifier escape': 'const m = \\u0072equire(name);',
  'code point escape': 'const m = \\u{72}equire(name);',
  'arguments index': 'const m = arguments[2](name);',
  'module computed member': "const m = module['req' + 'uire'](name);",
  'globalThis computed member': "globalThis['ev' + 'al']('1');",
  'process optional bracket': "process?.['main' + 'Module'];",
  'module.constructor': 'const M = module.constructor;',
  'TS cast then bracket': "(module as any)['req' + 'uire'](name);",
  'non-null then bracket': "module!['req' + 'uire'](name);",
  'comment then bracket': "module /* c */ ['req' + 'uire'](name);",
  'destructured module': "const { ['req' + 'uire']: r } = module;",
  'aliased globalThis': 'const g = globalThis;',
};
const STATIC = [
  "import { m1 } from '../src/m1';",
  "const x = await import('./lazy');",
  "vi.mock('../src/m1', () => ({}));",
  "vi.mock(import('../src/m1'));",
  "const y = require('./y');",
  "const z = require.resolve('./y');",
  // static neighbours of the residual forms and the lint-rule / guard exemptions (A22 precision)
  "import { vi, expect, test } from 'vitest';",
  'const f = vi.fn();',
  "vi.spyOn(console, 'log');",
  "// eslint-disable-next-line global-" + "require\nconst y = req" + "uire('./y');",
  "// eslint-disable-next-line @typescript-eslint/no-" + "require-imports",
  "if (req" + "uire.main === module) { run(); }",
  'globalThis.x = 1;',
  "import { describe } from '@jest/globals';",
  "import { describe, expect, vi, it } from 'vitest';",
  "import {\n  expect,\n  vi,\n} from 'vitest';",
  'export { vi, x };',
  'items.map((vi) => vi.index);',
  'globalThis.flag = 1; process.env.X = "1";',
  'const { env } = process; (globalThis as any).y = env;',
];

test('A3-dynamic (extra, G-7) every construct the graph cannot resolve is WIDE; static forms are not', () => {
  for (const [name, text] of Object.entries(FORMS)) assert.equal(dynamicHit(text), true, name);
  for (const text of STATIC) assert.equal(dynamicHit(text), false, text);
});

test('A3-dynamic (extra, G-7) closureOf classes a test or a member holding such a form WIDE', () => {
  const repo = mkVtRepo();
  const manifest = { wide_patterns: { node: 'zzzz-never' }, wide_hits: [], wide_all: false };
  for (const [name, text] of Object.entries(FORMS)) {
    for (const where of ['test', 'member']) {
      write(repo, 'test/a.test.ts', where === 'test' ? text + '\n' : "import { m } from '../src/m';\n");
      write(repo, 'src/m.ts', where === 'member' ? text + '\n' : 'export const m = 1;\n');
      const t = path.join(repo.dir, 'test/a.test.ts');
      const g = fakeGraph({ [t]: [path.join(repo.dir, 'src/m.ts')], [path.join(repo.dir, 'src/m.ts')]: [] });
      assert.equal(closureOf(t, { repo: repo.dir, manifest, graph: g, env: {} }).wide, true, name + ' in ' + where);
    }
  }
  write(repo, 'test/a.test.ts', "import { m } from '../src/m';\n");
  write(repo, 'src/m.ts', 'export const m = 1;\n');
  const t = path.join(repo.dir, 'test/a.test.ts');
  const g = fakeGraph({ [t]: [path.join(repo.dir, 'src/m.ts')], [path.join(repo.dir, 'src/m.ts')]: [] });
  assert.equal(closureOf(t, { repo: repo.dir, manifest, graph: g, env: {} }).wide, false);
});

test('A3-dynamic [REAL] (extra, G-7 regression) a dependency loaded through an aliased createRequire and edited to fail: the next gate run runs the file and reports FAIL, never a reused PASS', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  write(repo, 'src/dep.cjs', 'module.exports = { ok: () => true };\n');
  write(repo, 'test/t9.test.ts', "import { createRequire } from 'node:module';\nimport { expect, test } from 'vitest';\n\nconst r = createRequire(import.meta.url);\ntest('t9', () => {\n  expect(r('../src/dep.cjs').ok()).toBe(true);\n});\n");
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 't9');
  const first = await runVitest(repo, { real, alwaysRun: [] });
  assert.equal(first.code, 0, first.stdout + first.stderr);
  assert.equal(first.finishes.find((r) => r.file === 'test/t9.test.ts').result, 'PASS');
  const sc = JSON.parse(fs.readFileSync(path.join(repo.store, 'closures', fs.readdirSync(path.join(repo.store, 'closures')).find((n) => JSON.parse(fs.readFileSync(path.join(repo.store, 'closures', n), 'utf8')).file === 'test/t9.test.ts')), 'utf8'));
  assert.equal(sc.class, 'WIDE');
  write(repo, 'src/dep.cjs', 'module.exports = { ok: () => false };\n');
  const second = await runVitest(repo, { real, alwaysRun: [] });
  assert.ok(runListFiles(second).includes('test/t9.test.ts'), 'the edited-dependency file is selected: ' + JSON.stringify(runListFiles(second)));
  assert.equal(second.finishes.find((r) => r.file === 'test/t9.test.ts').result, 'FAIL');
  assert.notEqual(second.code, 0);
  console.log('A3-dynamic t9 class WIDE; after the dependency edit: selected, FAIL, exit ' + second.code);
});
