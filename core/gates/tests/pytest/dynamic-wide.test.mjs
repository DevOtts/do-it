import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { GATE_FP_WIDE_PY } from '../../../spine/src/gate-fingerprint.mjs';
import { PY_ADAPTER, cleanup, pyDriver, stdPython, tmpDir } from './helpers.mjs';

after(cleanup);

// A17-py (CONTRACT §11 A22): every load the static closure cannot resolve to a repo path, and every file read absent from
// a closure, classes the file WIDE, in the test file and in a closure member. The scan is the adapter's AST (by
// reference, alias-aware) plus the §4.6 Python list (GATE_FP_WIDE_PY, passed exactly as the manifest passes it).
const DEP = 'import src.pkg.dep\n';
const LOAD = {
  'aliased import_module (from-import as)': 'from importlib import import_module as imp\n\nimp("src.pkg.dep")\n',
  'aliased import_module (assignment)': 'import importlib\n\nload = importlib.import_module\nload("src.pkg.dep")\n',
  'module alias of importlib': 'import importlib as il\n\nil.import_module("src.pkg.dep")\n',
  'direct __import__': '__import__("src.pkg.dep")\n',
  '__import__ via getattr on an object': 'f = getattr(object(), "__import__", None)\n',
  '__import__ via getattr on __builtins__': 'f = getattr(__builtins__, name)\n',
  'aliased builtins import': 'from builtins import __import__ as load\n',
  'builtins module reference': 'import builtins\n\nf = builtins.__dict__\n',
  'exec': 'exec(src)\n',
  'eval': 'x = eval(src)\n',
  'compile (builtin)': 'code = compile(src, "f.py", "exec")\n',
  'aliased eval': 'run = eval\n',
  'runpy.run_path': 'import runpy\n\nrunpy.run_path("src/pkg/dep.py")\n',
  'aliased runpy.run_module': 'from runpy import run_module as rm\n\nrm("src.pkg.dep")\n',
  'spec_from_file_location + module_from_spec + exec_module': 'import importlib.util\n\nspec = importlib.util.spec_from_file_location("d", "src/pkg/dep.py")\nmod = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(mod)\n',
  'aliased spec_from_file_location': 'from importlib.util import spec_from_file_location as sffl\n',
  'importlib.util module alias': 'from importlib import util as u\n\nm = u.module_from_spec(s)\n',
  'exec_module on any loader': 'loader.exec_module(mod)\n',
  'SourceFileLoader': 'from importlib.machinery import SourceFileLoader\n',
  'getattr on importlib': 'import importlib\n\nf = getattr(importlib, name)\n',
  'importlib.reload of a non-literal': 'import importlib\n\nimportlib.reload(mod)\n',
  'aliased reload': 'from importlib import reload\n\nreload(mod)\n',
  'sys.modules item write': 'import sys\n\nsys.modules["x"] = object()\n',
  'sys.modules update': 'import sys\n\nsys.modules.update({})\n',
  'sys.modules del': 'import sys\n\ndel sys.modules["x"]\n',
  'sys.modules alias': 'import sys\n\nmods = sys.modules\nmods["x"] = 1\n',
  'sys.modules via setitem': 'import sys\n\n\ndef test_x(monkeypatch):\n    monkeypatch.setitem(sys.modules, "x", object())\n',
  'sys.modules via patch.dict string': 'from unittest import mock\n\nmock.patch.dict("sys.modules", {"x": None})\n',
  'sys.path insert': 'import sys\n\nsys.path.insert(0, "elsewhere")\n',
  'pytest.importorskip of a non-literal': 'import pytest\n\nmod = pytest.importorskip(name)\n',
  'pytest_plugins of a non-literal': 'pytest_plugins = [name]\n',
};
// file reads absent from the old §4.6 Python list
const READ = {
  'os.scandir': 'import os\n\nx = list(os.scandir("."))\n',
  'os.walk': 'import os\n\nx = list(os.walk("."))\n',
  'aliased os.listdir': 'from os import listdir as ls\n\nx = ls(".")\n',
  'Path.read_text': 'def f(p):\n    return p.read_text()\n',
  'Path.read_bytes': 'def f(p):\n    return p.read_bytes()\n',
  'Path.open': 'def f(p):\n    with p.open() as fh:\n        return fh\n',
  'Path.iterdir': 'def f(p):\n    return list(p.iterdir())\n',
  'Path.glob': 'def f(p):\n    return list(p.glob("*.py"))\n',
  'Path.rglob': 'def f(p):\n    return list(p.rglob("*.py"))\n',
  'importlib.resources': 'import importlib.resources\n\nx = importlib.resources.files("src")\n',
  'from importlib import resources': 'from importlib import resources\n',
  'pkgutil.get_data': 'import pkgutil\n\nx = pkgutil.get_data("src", "pkg/dep.py")\n',
  'shutil copy': 'import shutil\n\nshutil.copy("a", "b")\n',
  'aliased shutil copyfile': 'from shutil import copyfile as cpf\n',
  'pandas read_csv': 'import pandas as pd\n\ndf = pd.read_csv("d.csv")\n',
  'aliased pandas read_parquet': 'from pandas import read_parquet as rp\n',
  'numpy load': 'import numpy as np\n\na = np.load("a.npy")\n',
  'aliased numpy loadtxt': 'from numpy import loadtxt as lt\n',
  'json.load of an opened file': 'import json\n\n\ndef f(fh):\n    return json.load(fh)\n',
  'aliased json.load': 'from json import load as jl\n',
  'yaml.safe_load': 'import yaml\n\n\ndef f(fh):\n    return yaml.safe_load(fh)\n',
  'os.popen': 'import os\n\nos.popen("true")\n',
  'os.path.exists': 'import os\n\nx = os.path.exists("d.txt")\n',
  'glob.iglob': 'import glob\n\nx = list(glob.iglob("*"))\n',
  // A29 (CP-04 G4): file-backed stores and archives, by reference and under an alias
  'sqlite3.connect': 'import sqlite3\n\ncon = sqlite3.connect(DB)\n',
  'aliased sqlite3': 'import sqlite3 as sq\n\ncon = sq.connect(DB)\n',
  'zipfile.ZipFile': 'import zipfile\n\nz = zipfile.ZipFile(p)\n',
  'tarfile.open': 'import tarfile\n\nt = tarfile.open(p)\n',
  'ConfigParser().read': 'from configparser import ConfigParser\n\nc = ConfigParser()\nc.read(p)\n',
  'load_dotenv': 'from dotenv import load_dotenv\n\nload_dotenv()\n',
  'shelve.open': 'import shelve\n\ns = shelve.open(p)\n',
  'dbm.open': 'import dbm\n\nd = dbm.open(p)\n',
  'csv.reader': 'import csv\n\n\ndef f(fh):\n    return list(csv.reader(fh))\n',
  'h5py.File': 'import h5py\n\nf = h5py.File(p)\n',
  'PIL Image.open': 'from PIL import Image\n\nim = Image.open(p)\n',
};
const FORMS = { ...LOAD, ...READ };
// static neighbours that must stay NARROW (with their dependency): substrings of a trigger that load or read nothing
const NARROW = {
  're.compile': 'import re\n\nRX = re.compile(r"x")\n',
  'compile imported from re': 'from re import compile\n\nRX = compile("x")\n',
  'model.eval()': 'model = object()\nmodel.eval()\n',
  'cursor.execute': 'cursor = object()\ncursor.execute("select 1")\n',
  'globals()': 'x = globals()["DEP"] if "DEP" in globals() else None\n',
  'global statement': 'COUNT = 0\n\n\ndef bump():\n    global COUNT\n    COUNT += 1\n',
  'json.loads': 'import json\n\nx = json.loads("{}")\n',
  'importlib.metadata.version': 'from importlib.metadata import version\n\nv = version("pytest")\n',
  'sys.modules read': 'import sys\n\nm = sys.modules.get("x")\nn = "x" in sys.modules\nk = sorted(sys.modules)\n',
  'exec() named in a docstring': '"""Calls exec() and eval() in production code, not here."""\n',
};

function mkRepo() {
  const dir = tmpDir('a2-dyn-');
  const w = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  w('src/__init__.py', '');
  w('src/pkg/__init__.py', '');
  w('src/pkg/dep.py', 'def ok():\n    return True\n');
  return { dir, w };
}

test('T-A2-07b (A17-py) every loading form the closure cannot follow and every file read is WIDE, in the test file and in a closure member', () => {
  const repo = mkRepo();
  const files = [];
  const names = Object.keys(FORMS);
  names.forEach((name, i) => {
    repo.w(`tests/test_f${i}.py`, FORMS[name]);
    repo.w(`src/pkg/m${i}.py`, FORMS[name]);
    repo.w(`tests/test_g${i}.py`, `from src.pkg import m${i}\n`);
    files.push(`tests/test_f${i}.py`, `tests/test_g${i}.py`);
  });
  const res = pyDriver({ op: 'closure', repo: repo.dir, files, wide_pattern: GATE_FP_WIDE_PY });
  const notWide = [];
  names.forEach((name, i) => {
    for (const [where, f] of [['test', `tests/test_f${i}.py`], ['member', `tests/test_g${i}.py`]]) {
      assert.equal(res[f].unknown, false, name + ' ' + where + ': ' + res[f].error);
      if (!res[f].wide) notWide.push(name + ' in ' + where);
    }
    assert.ok(res[`tests/test_g${i}.py`].members.includes(`src/pkg/m${i}.py`), name + ': the member is in the closure');
  });
  assert.deepEqual(notWide, [], 'forms read NARROW');
  // the AST scan alone (no §4.6 pattern) holds every loading form: the aliases never depend on the regex
  const ast = pyDriver({ op: 'closure', repo: repo.dir, files: files.filter((f) => f.includes('test_f')), wide_pattern: 'zzzz-never' });
  const loads = Object.keys(LOAD);
  const astMiss = loads.filter((n) => !ast[`tests/test_f${names.indexOf(n)}.py`].wide);
  assert.deepEqual(astMiss, [], 'the AST scan alone misses a loading form');
  console.log(`T-A2-07b ${names.length} forms (${loads.length} loading, ${names.length - loads.length} reads) WIDE in test and member position (${names.length * 2} files); the AST scan alone holds all ${loads.length} loading forms`);
});

test('T-A2-07f (A29, CP-04 G4) the AST scan alone (no §4.6 pattern) classes every file-backed store and archive read WIDE, under an alias too', () => {
  const repo = mkRepo();
  const names = ['sqlite3.connect', 'aliased sqlite3', 'zipfile.ZipFile', 'tarfile.open', 'ConfigParser().read', 'load_dotenv', 'shelve.open', 'dbm.open', 'csv.reader', 'h5py.File', 'PIL Image.open'];
  const files = names.map((n, i) => {
    repo.w(`tests/test_s${i}.py`, READ[n]);
    return `tests/test_s${i}.py`;
  });
  const res = pyDriver({ op: 'closure', repo: repo.dir, files, wide_pattern: 'zzzz-never' });
  assert.deepEqual(names.filter((n, i) => !res[files[i]].wide), [], 'the AST scan misses a read');
  console.log(`T-A2-07f ${names.length} A29 reads WIDE through the AST scan alone`);
});

test('T-A2-07c (A17-py, A22 precision) substrings of a trigger that load or read nothing stay NARROW with their dependency', () => {
  const repo = mkRepo();
  const names = Object.keys(NARROW);
  const files = names.map((name, i) => {
    repo.w(`tests/test_n${i}.py`, DEP + NARROW[name]);
    return `tests/test_n${i}.py`;
  });
  const res = pyDriver({ op: 'closure', repo: repo.dir, files, wide_pattern: GATE_FP_WIDE_PY });
  const wide = names.filter((n, i) => res[files[i]].wide || res[files[i]].unknown);
  assert.deepEqual(wide, [], 'over-fire');
  names.forEach((name, i) => assert.ok(res[files[i]].members.includes('src/pkg/dep.py'), name + ' keeps its dependency'));
  console.log(`T-A2-07c ${names.length} neighbours NARROW, each with src/pkg/dep.py`);
});

test('T-A2-07e (A22) pytest string loaders with a literal join the closure as an import edge (importorskip, pytest_plugins in a test module)', () => {
  const repo = mkRepo();
  repo.w('src/pkg/plug.py', 'X = 1\n');
  repo.w('tests/test_skip.py', 'import pytest\n\ndep = pytest.importorskip("src.pkg.dep")\n');
  repo.w('tests/test_skip_alias.py', 'from pytest import importorskip as ios\n\ndep = ios("src.pkg.dep")\n');
  repo.w('tests/test_plugins.py', 'pytest_plugins = ["src.pkg.plug"]\n');
  const files = ['tests/test_skip.py', 'tests/test_skip_alias.py', 'tests/test_plugins.py'];
  const res = pyDriver({ op: 'closure', repo: repo.dir, files, wide_pattern: GATE_FP_WIDE_PY });
  assert.ok(res['tests/test_skip.py'].members.includes('src/pkg/dep.py') && !res['tests/test_skip.py'].wide, JSON.stringify(res['tests/test_skip.py']));
  assert.ok(res['tests/test_skip_alias.py'].members.includes('src/pkg/dep.py') && !res['tests/test_skip_alias.py'].wide, JSON.stringify(res['tests/test_skip_alias.py']));
  assert.ok(res['tests/test_plugins.py'].members.includes('src/pkg/plug.py') && !res['tests/test_plugins.py'].wide, JSON.stringify(res['tests/test_plugins.py']));
  console.log('T-A2-07e importorskip and pytest_plugins literals are closure edges (NARROW, dependency held)');
});

test('T-A2-07d (A22) the adapter default Python list is byte-identical to the spine §4.6 list and compiles under Python re', () => {
  const py = `import sys\nsys.dont_write_bytecode = True\nsys.path.insert(0, sys.argv[1])\nimport re, do_it_gate as g\nre.compile(g.DEFAULT_WIDE_PY)\nsys.stdout.write(g.DEFAULT_WIDE_PY)\n`;
  const r = cp.spawnSync(stdPython(), ['-I', '-c', py, PY_ADAPTER], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, GATE_FP_WIDE_PY);
  const js = new RegExp(GATE_FP_WIDE_PY);
  for (const s of ['p.rglob("*")', 'glob.iglob("*")', 'os.popen("x")', 'os.fdopen(fd)', 'PosixPath("x")', 'json.load(fh)', 'shutil.rmtree(d)']) assert.ok(js.test(s), s);
  for (const s of ['globals()', 'global COUNT', 're.compile("x")', 'json.loads(s)', 'model.eval()']) assert.ok(!js.test(s), s);
  console.log('T-A2-07d DEFAULT_WIDE_PY == GATE_FP_WIDE_PY (' + GATE_FP_WIDE_PY.length + ' bytes)');
});
