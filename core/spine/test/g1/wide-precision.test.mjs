import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_FP_WIDE_NODE, GATE_FP_WIDE_PY } from '../../src/gate-fingerprint.mjs';

// CONTRACT §11 A22: the §4.6 tokens match as tokens, not as substrings of unrelated words. Only the false continuation is
// cut (`glob` before `al`, `git ` after a word character); every real form keeps matching (fail-closed direction).
// Fragments keep the spine's raw-read lint quiet.
const NODE_NOT = ['re.exec(text)', 'pattern.exec(s)', 'spawns a worker', 'globals', 'global-require', 'globalThis.x = 1', "globalSetup: './s.js'", "from '@jest/globals'", 'global.flag', 'a 6-digit code', 'legit value'];
const NODE_WIDE = ["require('glob')", 'glob(pattern)', 'globSync', "from 'fast-glob'", "from 'globby'", "from 'tinyglobby'", 'import.meta.glob(x)', 'tool_globs', '`git status`', "'git log'",
  'read' + 'FileSync', 'readdirSync', 'lstatSync', 'fstatSync', 'existsSync', 'fs.promises', "from 'node:fs'", 'execSync', 'spawnSync', 'child_process',
  // A29 (CP-04): spawn wrappers under node_modules and a bare exec( call
  "execa('git', ['ls-files'])", "import spawn from 'cross-spawn'", "spawn('git', a)", "execFile('git', a, cb)", 'await exec(cmd)', "import { $ } from 'zx'",
  "require('shelljs')", "import { x } from 'tinyexec'", "import spawn from 'nano-spawn'", "import simpleGit from 'simple-git'", "from 'isomorphic-git'"];
const PY_NOT = ['globals()', 'global COUNT', 're.compile(r"x")', 'json.loads(s)', 'model.eval()', 'cursor.execute(q)', 'from importlib.metadata import version'];
const PY_WIDE = ['open(p)', 'os.popen(c)', 'os.fdopen(fd)', 'subprocess.run(a)', 'Path(p)', 'PosixPath(p)', 'glob.glob("*")', 'glob.iglob("*")', 'p.rglob("*")', 'os.listdir(d)',
  'os.scandir(d)', 'os.walk(d)', 'p.read_text()', 'p.read_bytes()', 'p.iterdir()', 'importlib.resources.files(m)', 'pkgutil.get_data(m, f)', 'shutil.copy(a, b)',
  'pd.read_csv(p)', 'np.load(p)', 'numpy.loadtxt(p)', 'json.load(fh)', 'yaml.safe_load(fh)', 'pickle.load(fh)', 'os.path.exists(p)', 'os.stat(p)',
  // A29 (CP-04): file-backed stores and archives
  'sqlite3.connect(DB)', 'zipfile.ZipFile(p)', 'tarfile.open(p)', 'configparser.ConfigParser()', 'ConfigParser().read(p)', 'load_dotenv()', 'from dotenv import dotenv_values',
  'shelve.open(p)', 'dbm.open(p)', 'csv.reader(fh)', 'csv.DictReader(fh)', 'h5py.File(p)', 'Image.open(p)', 'tomllib.load(fh)'];

test('T-A22-01 §4.6 Node list: `global…` words, `digit `, `re.exec(` and the word `spawns` are not WIDE; the glob package and APIs, git commands, every fs/process token and (A29) the spawn wrappers and a bare `exec(` are', () => {
  const re = new RegExp(GATE_FP_WIDE_NODE);
  assert.deepEqual(NODE_NOT.filter((s) => re.test(s)), [], 'over-fire');
  assert.deepEqual(NODE_WIDE.filter((s) => !re.test(s)), [], 'narrowed');
});

test('T-A22-02 §4.6 Python list: globals(), the global statement, re.compile, json.loads are not WIDE; every A17-py file read and (A29) sqlite3, zipfile, tarfile, configparser, dotenv, shelve, dbm, csv readers and h5py are', () => {
  const re = new RegExp(GATE_FP_WIDE_PY);
  assert.deepEqual(PY_NOT.filter((s) => re.test(s)), [], 'over-fire');
  assert.deepEqual(PY_WIDE.filter((s) => !re.test(s)), [], 'narrowed');
});
