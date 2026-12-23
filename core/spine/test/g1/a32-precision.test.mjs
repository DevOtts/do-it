// CONTRACT §11 A32 (owner ruling 2026-12-18): precision of the CORE rule.
// (1) A runner config is judged on its code: comments name no member and never widen. In code:
//     - a literal naming a tracked file is a member;
//     - dotenv makes the tracked `.env*` files members;
//     - a dynamic load, an unresolved read or a spawn widens.
// (2) A runtime CORE module (comments count) that reads a statically resolved tracked path makes it a member instead
//     of widening. Unsure means WIDE.
// Fragments keep the spine's raw-read lint and the scans of this very file quiet.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  GATE_FP_CFG_WIDE_NODE, GATE_FP_WIDE_NODE, gateFpCfgCode, gateFpCore, gateFpHashTable, gateFpJsCode,
} from '../../src/gate-fingerprint.mjs';
import { cleanupTmp, mkGitRepo } from './g1-helpers.mjs';

after(cleanupTmp);
const RFS = 'read' + 'FileSync';
const RQ = 'req' + 'uire';
const LS = '\u2028';
const PS = '\u2029';
const coreOf = (repo, runner, o) => gateFpCore(repo.dir, runner, gateFpHashTable(repo.dir, null, { env: repo.env, ...(o || {}) }), {});
const members = (c) => c.lines.filter((l) => l[0] === 'c').map((l) => l[1]);
const NODE = { 'package.json': '{"name":"fx","private":true}\n', '.gitignore': 'node_modules/\n', 'src/a.spec.js': "test('a', () => {});\n" };
const PY = { 'pytest.ini': '[pytest]\ntestpaths = tests\n', 'tests/test_a.py': 'def test_a():\n    pass\n' };

test('T-A32-01 config code: comments are blanked and code is never hidden (F1-F4, F7 bytes kept; an unsure scan returns null, the raw text)', () => {
  const load = `const m = ${RQ}(name);`;
  const KEPT = {
    F1: `// note${LS}${load}`, F2: `// note${PS}${load}`, F3: `// note\r${load}`, F4: `const s = 'a${LS}// b'; ${load}`,
    F7: `// note${LS}const p = import(name);`, template: 'const t = `a ${ "//" } b`; // x\n' + load,
    regex: 'const r = /\\/\\/x/; ' + load, 'regex class': 'const r = /[/*]/; ' + load, 'string slashes': "const u = 'http://x'; " + load,
  };
  for (const [k, src] of Object.entries(KEPT)) {
    const c = gateFpJsCode(src);
    assert.ok(c !== null, k + ' scanned');
    assert.ok(c.includes(RQ + '(name)') || c.includes('import(name)'), k + ': the code stays');
  }
  const NULL = {
    'division then a comment on the line': `const a = (b) / 2; // ${load}`,
    'unterminated string': "const s = 'abc\n" + load,
    'unterminated block comment': '/* ' + load,
    'backslash outside a string': `const m = \\u0072equire(name);`,
    'unterminated template': 'const t = `a ${b',
  };
  for (const [k, src] of Object.entries(NULL)) assert.equal(gateFpJsCode(src), null, k);
  const c = gateFpJsCode(`// ${RQ}(name) and git push\n/* readFile(x) */ module.exports = { a: 'x' };\n`);
  assert.equal(c.includes(RQ), false);
  assert.equal(c.includes('git '), false);
  assert.ok(c.includes("module.exports = { a: 'x' };"));
  assert.equal(c.split('\n').length, 3, 'line numbers hold');
  // the ruling's files only; JSX/TSX configs are never stripped (F5/F6)
  assert.equal(gateFpCfgCode('vitest.config.tsx', '// x\n'), null);
  assert.equal(gateFpCfgCode('babel.config.js', '// x\n'), null);
  const ini = '# "tests/h.py"\n; x\naddopts = -q # kept\n';
  assert.equal(gateFpCfgCode('pytest.ini', ini), ini.replace('# "tests/h.py"', ' '.repeat(14)).replace('; x', '   '));
  const toml = 'a = "x # y" # "tests/h.py"\n';
  assert.equal(gateFpCfgCode('pyproject.toml', toml), toml.replace('# "tests/h.py"', ' '.repeat(14)));
  assert.equal(gateFpCfgCode('pyproject.toml', 'a = "x\n'), null);
  // §4.6 for config code drops exactly the two bare words
  assert.equal(GATE_FP_WIDE_NODE.replace('|\\bgit ', '').replace('|\\bdotenv\\b', ''), GATE_FP_CFG_WIDE_NODE);
  assert.notEqual(GATE_FP_CFG_WIDE_NODE, GATE_FP_WIDE_NODE);
});

test('T-A32-02 rule (1): a runner config\'s comments never widen or name members; its code still does', () => {
  const cfg = (body) => ({ ...NODE, 'src/helper.js': 'module.exports = 1;\n', 'jest.config.js': body });
  // comment words and a comment-named module: no widening, no member
  let c = coreOf(mkGitRepo(cfg(`// git push runs this; see 'src/helper.js' and \`src/helper.js\`\n// we ${RQ}(name) here, dotenv too\n/* ${RFS}(x) */\nmodule.exports = { testEnvironment: 'node' };\n`)), 'jest');
  assert.equal(c.wideAll, false, JSON.stringify(c.wideBy));
  assert.equal(members(c).includes('src/helper.js'), false, 'a comment names no member');
  // the same literal in code is a member
  c = coreOf(mkGitRepo(cfg("module.exports = { testEnvironment: 'node', setupFiles: ['<rootDir>/src/helper.js'] };\n")), 'jest');
  assert.ok(members(c).includes('src/helper.js'));
  assert.equal(c.wideAll, false);
  // dotenv in code: tracked .env* at the root are members; an ignored .env is not
  c = coreOf(mkGitRepo({ ...cfg('module.exports = { setupFiles: ["dotenv/config"] };\n'), '.env': 'A=1\n', '.env.example': 'A=\n', 'sub/.env': 'B=1\n' }), 'jest');
  assert.equal(c.wideAll, false, JSON.stringify(c.wideBy));
  assert.deepEqual(members(c).filter((m) => m.includes('.env')).sort(), ['.env', '.env.example']);
  // code-level dynamics widen
  for (const [k, body] of [
    ['dynamic require', `const x = ${RQ}(process.env.CFG);\nmodule.exports = x;\n`],
    ['eval', 'module.exports = eval(s);\n'],
    ['non-static read', `module.exports = JSON.parse(${RQ}('fs').${RFS}(process.env.P));\n`],
    ['read of an untracked path', `module.exports = JSON.parse(${RQ}('fs').${RFS}('nope.json'));\n`],
    ['spawn', `const { execSync } = ${RQ}('child_process');\nmodule.exports = { x: execSync('git rev-parse HEAD') };\n`],
    ['dotenv under another name', `const d = ${RQ}('dotenv');\nd.config({ path: process.env.E });\nmodule.exports = {};\n`],
    ['dotenv config renamed', `const { config: c } = ${RQ}('dotenv');\nc({ path: process.env.E });\nmodule.exports = {};\n`],
    ['dotenv imported under another name', "import d from 'dotenv';\nd.config({ path: process.env.E });\nexport default {};\n"],
    ['dotenv loaded dynamically', "import('dotenv').then((d) => d.config({ path: process.env.E }));\nmodule.exports = {};\n"],
    ['a dotenv-* loader', `${RQ}('dotenv-flow').config({ path: process.env.E });\nmodule.exports = {};\n`],
    ['dotenv with a non-static path', `${RQ}('dotenv').config({ path: process.env.E });\nmodule.exports = {};\n`],
  ]) {
    c = coreOf(mkGitRepo(cfg(body)), 'jest');
    assert.equal(c.wideAll, true, k);
    assert.equal(c.wideBy[0][0], 'jest.config.js', k);
  }
  // a static read in config code is a member; a directory path expression is ignored
  c = coreOf(mkGitRepo({ ...cfg(`const path = ${RQ}('path');\nconst fs = ${RQ}('fs');\nconst t = JSON.parse(fs.${RFS}(path.join(__dirname, 'data', 'cfg.json'), 'utf8'));\nmodule.exports = { roots: [path.resolve(__dirname, './src')], t };\n`), 'data/cfg.json': '{}\n' }), 'jest');
  assert.equal(c.wideAll, false, JSON.stringify(c.wideBy));
  assert.ok(members(c).includes('data/cfg.json'));
  // an unsure scan keeps the raw text and A31's rule: the comment word counts
  c = coreOf(mkGitRepo(cfg('const w = (2) / 1; // git push\nmodule.exports = { w };\n')), 'jest');
  assert.equal(c.wideAll, true, 'raw fallback is strict');
  // a config the ruling does not name keeps A31 (babel.config.js comments count)
  c = coreOf(mkGitRepo({ ...cfg("module.exports = {};\n"), 'babel.config.js': '// git push\nmodule.exports = {};\n' }), 'jest');
  assert.equal(c.wideAll, true);
  // vitest: a backticked module in a config comment is not CORE (the vitest pilot's case)
  c = coreOf(mkGitRepo({ ...NODE, 'src/api.ts': `export const x = ${RQ}(name);\n`, 'vitest.config.ts': "import { defineConfig } from 'vitest/config';\n// `src/api.ts` throws at load; see git push\nexport default defineConfig({ test: { environment: 'node' } });\n" }), 'vitest');
  assert.equal(c.wideAll, false, JSON.stringify(c.wideBy));
  assert.equal(members(c).includes('src/api.ts'), false);
  // pytest: a quoted file in a toml comment is not CORE; in a value it is
  c = coreOf(mkGitRepo({ ...PY, 'tests/h.py': 'X = 1\n', 'pyproject.toml': '[tool.pytest.ini_options]\n# "tests/h.py"\ntestpaths = ["tests"]\n' }), 'pytest');
  assert.equal(members(c).includes('tests/h.py'), false);
  c = coreOf(mkGitRepo({ ...PY, 'tests/h.py': 'X = 1\n', 'pyproject.toml': '[tool.x]\nh = "tests/h.py"\n' }), 'pytest');
  assert.ok(members(c).includes('tests/h.py'));
});

const setupCfg = "module.exports = { testEnvironment: 'node', setupFiles: ['<rootDir>/test/s.js'] };\n";
const jsCase = (setup, extra) => coreOf(mkGitRepo({ ...NODE, 'jest.config.js': setupCfg, 'test/s.js': setup, 'test/fixtures/seed.json': '{}\n', 'test/fixtures/b.json': '{}\n', 'test/fx.db': 'x', ...(extra || {}) }), 'jest');
const P = `const path = ${RQ}('path');\n`;
const F = `const fs = ${RQ}('fs');\n`;

test('T-A32-03 rule (2), Node: a static read of a tracked path is a member; anything unsure still widens', () => {
  const MEMBER = {
    'path.join(__dirname, …)': [P + F + `global.S = fs.${RFS}(path.join(__dirname, 'fixtures', 'seed.json'), 'utf8');\n`, ['test/fixtures/seed.json']],
    'inline fs require': [P + `global.S = ${RQ}('fs').${RFS}(path.resolve(__dirname, 'fixtures/seed.json'));\n`, ['test/fixtures/seed.json']],
    'new URL(…, import.meta.url)': [`import fs from 'node:fs';\nexport const s = fs.${RFS}(new URL('./fixtures/seed.json', import.meta.url));\n`, ['test/fixtures/seed.json']],
    'fileURLToPath(new URL)': [`import { ${RFS} } from 'node:fs';\nimport { fileURLToPath } from 'node:url';\nexport const s = ${RFS}(fileURLToPath(new URL('./fixtures/seed.json', import.meta.url)));\n`, ['test/fixtures/seed.json']],
    'a literal (cwd is the repo root)': [F + `global.S = fs.${RFS}('test/fixtures/seed.json');\n`, ['test/fixtures/seed.json']],
    'a directory read': [P + F + "global.L = fs.readdirSync(path.join(__dirname, 'fixtures'));\n", ['test/fixtures/b.json', 'test/fixtures/seed.json']],
    'fs.promises': [P + F + "global.P = fs.promises.readFile(path.join(__dirname, 'fixtures', 'seed.json'));\n", ['test/fixtures/seed.json']],
    'sqlite on a tracked file': [P + "import { DatabaseSync } from 'node:sqlite';\nexport const d = new DatabaseSync(path.join(__dirname, 'fx.db'));\n", ['test/fx.db']],
    'sqlite in memory': ["import { DatabaseSync } from 'node:sqlite';\nexport const d = new DatabaseSync(':memory:');\n", []],
    'sqlite under tmp': [P + `import os from 'node:os';\nimport { DatabaseSync } from 'node:sqlite';\nexport const d = new DatabaseSync(path.join(os.tmpdir(), 'x.db'));\n`, []],
    'dotenv config on a tracked file': [P + `${RQ}('dotenv').config({ path: path.join(__dirname, 'cfg.env'), quiet: true });\n`, ['test/cfg.env']],
    'dotenv in prose (a comment)': ['// the dotenv file is loaded by the runner\nglobal.X = 1;\n', ['.env']],
  };
  for (const [k, [setup, want]] of Object.entries(MEMBER)) {
    const c = jsCase(setup, { 'test/cfg.env': 'A=1\n', '.env': 'A=1\n' });
    assert.equal(c.wideAll, false, k + ': ' + JSON.stringify(c.wideBy));
    for (const w of want) assert.ok(members(c).includes(w), k + ': member ' + w);
  }
  const WIDE = {
    'a built name': P + F + `global.S = fs.${RFS}(path.join(__dirname, 'fixtures', name));\n`,
    'process.cwd() (not a listed form)': P + F + `global.S = fs.${RFS}(path.join(process.cwd(), 'test', 'fixtures', 'seed.json'));\n`,
    'a missing file': P + F + `global.S = fs.${RFS}(path.join(__dirname, 'fixtures', 'nope.json'));\n`,
    'an aliased read': P + F + `const r = fs.${RFS};\nglobal.S = r(path.join(__dirname, 'fixtures', 'seed.json'));\n`,
    'a renamed import': P + `import { ${RFS} as r } from 'fs';\nglobal.S = r(path.join(__dirname, 'fixtures', 'seed.json'));\n`,
    'fs used another way': P + F + `global.S = fs[k](path.join(__dirname, 'fixtures', 'seed.json'));\n`,
    'path not bound to node:path': F + `global.S = fs.${RFS}(path.join(__dirname, 'fixtures', 'seed.json'));\n`,
    'a template path': F + `global.S = fs.${RFS}(\`\${__dirname}/fixtures/seed.json\`);\n`,
    'a variable path': P + F + `const p = path.join(__dirname, 'fixtures', 'seed.json');\nglobal.S = fs.${RFS}(p);\n`,
    'sqlite on a built path': P + "import { DatabaseSync } from 'node:sqlite';\nexport const d = new DatabaseSync(path.join(__dirname, n));\n",
    'dotenv with a built path': P + `${RQ}('dotenv').config({ path: path.join(__dirname, n) });\n`,
    'dotenv aliased': "import * as d from 'dotenv';\nd.config({ path: p });\n",
    'a directory literal outside a read': "global.D = 'fixtures';\n",
    'a spawn': `${RQ}('child_process').execSync('cat x');\n`,
  };
  for (const [k, setup] of Object.entries(WIDE)) {
    const c = jsCase(setup, { 'test/cfg.env': 'A=1\n' });
    assert.equal(c.wideAll, true, k);
  }
});

const pyCase = (conftest, extra, o) => coreOf(mkGitRepo({ ...PY, 'tests/conftest.py': conftest, 'tests/data/seed.json': '{}\n', 'tests/data/b.json': '{}\n', 'tests/fx.db': 'x', ...(extra || {}) }), 'pytest', o);

test('T-A32-04 rule (2), Python: a static read of a tracked path is a member; anything unsure still widens', () => {
  const MEMBER = {
    'Path(__file__).parent / … .read_text()': ['import json\nfrom pathlib import Path\n\nROWS = json.loads((Path(__file__).parent / "data" / "seed.json").read_text())\n', ['tests/data/seed.json']],
    'inside a fixture, local import': ['import pytest\n\n\n@pytest.fixture\ndef rows():\n    import json\n    from pathlib import Path\n\n    return json.loads((Path(__file__).parent / "data" / "seed.json").read_text())\n', ['tests/data/seed.json']],
    'resolve().parents[0].joinpath': ['from pathlib import Path\n\nS = Path(__file__).resolve().parents[0].joinpath("data", "seed.json").read_bytes()\n', ['tests/data/seed.json']],
    'with open(os.path.join(dirname(__file__), …)) as fh + json.load(fh)': ['import json\nimport os\n\nwith open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "seed.json")) as fh:\n    S = json.load(fh)\n', ['tests/data/seed.json']],
    'json.load(open(literal))': ['import json\n\nS = json.load(open("tests/data/seed.json"))\n', ['tests/data/seed.json']],
    'os.listdir of a directory': ['import os\n\nL = os.listdir(os.path.join(os.path.dirname(__file__), "data"))\n', ['tests/data/b.json', 'tests/data/seed.json']],
    'load_dotenv(override=True)': ['import os\nfrom dotenv import load_dotenv\n\nload_dotenv(override=True)\n', ['.env', 'tests/.env']],
    'load_dotenv(find_dotenv())': ['from dotenv import load_dotenv, find_dotenv\n\nload_dotenv(find_dotenv())\n', ['.env']],
    'sqlite in memory': ['import sqlite3\n\nC = sqlite3.connect(":memory:")\n', []],
    'dbm under tmp_path': ['import dbm\nimport pytest\n\n\n@pytest.fixture\ndef d(tmp_path):\n    return dbm.open(str(tmp_path / "x"), "c")\n', []],
    'sqlite on a tracked file': ['import sqlite3\nfrom pathlib import Path\n\nC = sqlite3.connect(str(Path(__file__).parent / "fx.db"))\n', ['tests/fx.db']],
    'sqlite on an untracked file': ['import sqlite3\n\nC = sqlite3.connect("cache.db")\n', []],
  };
  for (const [k, [conftest, want]] of Object.entries(MEMBER)) {
    const c = pyCase(conftest, { '.env': 'A=1\n', 'tests/.env': 'B=1\n' });
    assert.equal(c.wideAll, false, k + ': ' + JSON.stringify(c.wideBy));
    for (const w of want) assert.ok(members(c).includes(w), k + ': member ' + w);
  }
  const WIDE = {
    'a HERE variable (not a listed form)': 'import os\n\nHERE = os.path.dirname(os.path.abspath(__file__))\nS = open(os.path.join(HERE, "data", "seed.json")).read()\n',
    'a built name': 'from pathlib import Path\n\nS = (Path(__file__).parent / "data" / name).read_text()\n',
    'a path constant read later': 'from pathlib import Path\n\nP = Path(__file__).parent / "data" / "seed.json"\nS = P.read_text()\n',
    'the attribute binds to the string': 'from pathlib import Path\n\nS = Path(__file__).parent / "data" / "seed.json".upper()\n',
    'a missing file': 'from pathlib import Path\n\nS = (Path(__file__).parent / "data" / "nope.json").read_text()\n',
    'an open alias': 'from io import open as o\n\nS = o("tests/data/seed.json")\n',
    'a method named open (not a read, kept WIDE)': 'async def f(ledger, cid):\n    await ledger.open(cid)\n',
    'load_dotenv with a built path': 'from dotenv import load_dotenv\n\nload_dotenv(p)\n',
    'dotenv aliased': 'import dotenv as de\n\nde.load_dotenv()\n',
    'dbm on a built path': 'import dbm\n\nD = dbm.open(name, "c")\n',
    'json.load of an unknown handle': 'import json\n\nS = json.load(fh)\n',
    'tmp_path shadowed': 'import dbm\nimport os\n\ntmp_path = os.path.dirname(__file__)\nD = dbm.open(os.path.join(tmp_path, "x"), "c")\n',
    'pathlib not imported': 'S = (Path(__file__).parent / "data" / "seed.json").read_text()\nfrom x import Path\n',
  };
  for (const [k, conftest] of Object.entries(WIDE)) assert.equal(pyCase(conftest).wideAll, true, k);
});

test('T-A32-05 .env* members come from the hash table only: an ignored .env and a declared env file (G-6) are never members', () => {
  const files = { ...NODE, '.gitignore': 'node_modules/\n.env\n', '.env': 'A=1\n', '.env.local': 'B=1\n', 'jest.config.js': 'module.exports = { setupFiles: ["dotenv/config"] };\n' };
  let c = coreOf(mkGitRepo(files), 'jest');
  assert.deepEqual(members(c).filter((m) => m.startsWith('.env')), ['.env.local'], 'an ignored .env is not a member');
  c = coreOf(mkGitRepo(files), 'jest', { exclude: ['.env.local'] });
  assert.deepEqual(members(c).filter((m) => m.startsWith('.env')), [], 'a declared env file stays out (HMAC only)');
});
