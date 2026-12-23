"""do-it resumable test gates: pytest plugin (epic A2, PRD-3 D20-D22, CONTRACT section 11 A1, A2).

Load with `-p do_it_gate` (the adapter directory on sys.path; see adapter.json). Standalone: stdlib only, never imports
the spine; it keeps its own canonical JSON, row CRC and rtg-key/1 composer, bound to the spine by golden-vector tests.

Roles. The plugin is loaded in the xdist controller and in every worker. Only the controller writes rows
(`_is_controller`). Workers run `pytest_collection_modifyitems` (the controller never collects under xdist): the first
process to take a run-directory lock writes keys.json and calls `do-it gate decide --run-dir D` exactly once; the others
wait for its selection file and apply the same run list, so every worker deselects the same items.

Everything outside the hooks (rows, composer, closure, aggregator) imports without pytest, so it can be driven directly.
Every error path fails toward running more (G-1): no rows, or every file runs; pytest's own outcome never changes.
"""
from __future__ import annotations

import ast
import hashlib
import json
import os
import posixpath
import re
import subprocess
import sys
import time

try:  # the hooks need pytest; the rest of the module does not
    import pytest
except Exception:  # pragma: no cover - exercised by the stdlib-only driver tests
    pytest = None

ROW_SCHEMA = "do-it-gate-result/1"
MANIFEST_SCHEMA = "rtg-manifest/1"
ROW_MAX_JSON = 4094
FAILURE_CAP = 1024 * 1024
# CONTRACT 4.6 Python list (A17-py, A22, A29, A31): byte-identical to the spine's GATE_FP_WIDE_PY (parity-tested).
DEFAULT_WIDE_PY = (
    r"open\(|subprocess|Path\(|glob(?!al)|os\.listdir|scandir|os\.f?walk\b|read_text|read_bytes|iterdir|importlib\.resources|importlib_resources|pkgutil|shutil|\bread_(?:csv|json|parquet|excel|table|pickle|feather|hdf|fwf|xml|html|orc|sas|spss|stata|sql)\b|\b(?:np|numpy)\.(?:load|loadtxt|genfromtxt|fromfile|memmap)\b|\bjson\.load\b|\byaml\.(?:safe_|full_|unsafe_)?load(?:_all)?\b|\b(?:pickle|marshal|tomllib|toml)\.load\b|os\.path\.(?:exists|lexists|isfile|isdir|islink|getsize|getmtime)\b|\bos\.(?:stat|lstat|access)\b|\b(?:sqlite3|zipfile|tarfile|configparser|shelve|dbm|h5py)\b|ConfigParser|dotenv|\bcsv\.(?:reader|DictReader)\b|ElementTree|\bET\.(?:parse|iterparse)\b|\blxml\b|minidom|\bxml\.(?:sax|dom)\b|sqlalchemy|create_engine|duckdb|\b(?:torch|joblib)\.load\b|pkg_resources|doctest\.testfile|\btomli\b|(?:^|\n)[ \t]*(?:import|from)[ \t]+(?:git|sh|plumbum)\b|\bgit\.Repo\b|plumbum"
)
DEFAULT_DECIDE_TIMEOUT_MS = 120000
TAINT = ("UNHANDLED_ERRORS", "FORCE_EXIT", "OPEN_HANDLES")
# pytest runner line descriptor (mirror of the spine's runner table; parity-tested)
RUNNER_DESC = {
    "drop": ["--do-it-manifest", "--json-report", "--json-report-file", "-q", "-v"],
    "dropValue": ["--do-it-manifest", "--json-report-file"],
    "bool": ["-q", "-v", "-x", "-s", "--json-report"],
}


# == canonical JSON, CRC, rows (CONTRACT 2.1) ==
def _norm(value):
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, float):
        return int(value) if value == int(value) else value
    if isinstance(value, dict):
        return {str(k): _norm(v) for k, v in value.items() if v is not _UNSET}
    if isinstance(value, (list, tuple)):
        return [_norm(v) for v in value]
    return value


class _Unset:
    pass


_UNSET = _Unset()
_LONE_SURROGATE = re.compile("[\ud800-\udfff]")


def canonical_json(value) -> str:
    """json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False): the spine canonicalJson, byte for byte."""
    text = json.dumps(_norm(value), sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return _LONE_SURROGATE.sub(lambda m: "\\u%04x" % ord(m.group(0)), text)


def sha256_hex(data) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def row_crc(row_without_crc) -> str:
    return sha256_hex(canonical_json(row_without_crc))[:16]


def row_line(row) -> str:
    """The line on disk is exactly canonical_json(row with crc), without the LF."""
    r = {k: v for k, v in row.items() if k != "crc" and v is not _UNSET}
    r = _norm(r)
    out = dict(r)
    out["crc"] = row_crc(r)
    return canonical_json(out)


def append_row(store_dir, row, mirror_file=None) -> str:
    """One os.write per row on an O_APPEND descriptor (D1). Raises on an oversized row or a short write."""
    line = row_line(row)
    data = line.encode("utf-8")
    if len(data) > ROW_MAX_JSON:
        raise ValueError("row too large: %d" % len(data))
    buf = data + b"\n"
    os.makedirs(store_dir, exist_ok=True)
    fd = os.open(os.path.join(store_dir, "results.jsonl"), os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)
    try:
        n = os.write(fd, buf)
        if n != len(buf):
            raise OSError("short write")
    finally:
        os.close(fd)
    if mirror_file:
        try:
            mfd = os.open(mirror_file, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)
            try:
                os.write(mfd, buf)
            finally:
                os.close(mfd)
        except OSError:
            pass  # the store row is the record
    return line


def read_json(path, cap=64 * 1024 * 1024):
    try:
        st = os.stat(path)
        if not os.path.isfile(path) or st.st_size > cap:
            return None
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return None


def write_json_atomic(path, obj):
    tmp = "%s.%d.%s.tmp" % (path, os.getpid(), os.urandom(4).hex())
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(obj, ensure_ascii=False))
    os.replace(tmp, path)


def write_failure(store_dir, text) -> str:
    """Content-addressed, write-once side file under {store}/failures (D11). Returns the store-relative ref."""
    data = text.encode("utf-8", "replace")[:FAILURE_CAP]
    sha = sha256_hex(data)
    d = os.path.join(store_dir, "failures")
    os.makedirs(d, exist_ok=True)
    try:
        fd = os.open(os.path.join(d, sha + ".txt"), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
        try:
            os.write(fd, data)
        finally:
            os.close(fd)
    except FileExistsError:
        pass
    return "failures/" + sha + ".txt"


# == manifest and repo paths (CONTRACT 2.2, D6) ==
def load_manifest(env=None, option=None):
    """=> {manifest, dir, file} or None. The option wins over DO_IT_GATE_MANIFEST. Any problem returns None."""
    env = env if env is not None else os.environ
    path = option or env.get("DO_IT_GATE_MANIFEST")
    if not path:
        return None
    m = read_json(path)
    if not isinstance(m, dict) or m.get("schema") != MANIFEST_SCHEMA:
        return None
    if not isinstance(m.get("run_id"), str) or not isinstance(m.get("lines"), list):
        return None
    return {"manifest": m, "dir": os.path.dirname(os.path.abspath(path)), "file": path}


_ROOTS = {}


def repo_root_of(cwd=None):
    key = cwd or os.getcwd()
    if key in _ROOTS:
        return _ROOTS[key]
    root = None
    try:
        out = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=key, capture_output=True, text=True, timeout=30)
        if out.returncode == 0:
            root = out.stdout.strip() or None
    except Exception:
        root = None
    real = os.path.realpath(root or key)
    _ROOTS[key] = real
    return real


def real_rel(repo, path):
    """=> (rel, abs): repo-relative POSIX realpath of path (symlinks hashed through the target); outside the repo
    => ('@outside/' + sha256(abs), abs)."""
    root = os.path.realpath(repo)
    full0 = os.path.normpath(os.path.join(root, path))
    base = full0
    rest = []
    real = None
    while True:
        try:
            real = os.path.realpath(base) if os.path.lexists(base) else None
        except OSError:
            real = None
        if real is not None:
            break
        parent = os.path.dirname(base)
        if parent == base:
            break
        rest.insert(0, os.path.basename(base))
        base = parent
    full = os.path.join(real, *rest) if real else full0
    rel = os.path.relpath(full, root)
    if rel == "." or rel.startswith("..") or os.path.isabs(rel):
        return "@outside/" + sha256_hex(full), full
    return rel.replace(os.sep, "/"), full


def hash_file_bytes(path):
    try:
        if not os.path.isfile(path):
            return "-"
        with open(path, "rb") as fh:
            return sha256_hex(fh.read())
    except OSError:
        return "-"


def env_file_tokens(manifest):
    out = {}
    for line in manifest.get("lines", []):
        f = str(line).split("\t")
        if f[0] == "env" and len(f) == 3 and f[1].startswith("file:"):
            out[f[1][5:]] = f[2]
    return out


def dep_hash(repo, path, tokens=None):
    rel, absolute = real_rel(repo, path)
    if tokens and rel in tokens:
        return {"path": rel, "sha256": tokens[rel]}
    return {"path": rel, "sha256": hash_file_bytes(absolute)}


# == rtg-key/1 composer (CONTRACT 2.2; Python ordering: s.encode()) ==
def runner_line(name, version, argv, desc=None):
    d = desc or RUNNER_DESC
    drop = set(d.get("drop", []))
    drop_value = set(d.get("dropValue", []))
    boolean = set(d.get("bool", []))
    kept = []
    args = [str(a) for a in (argv or [])]
    i = 0
    while i < len(args):
        a = args[i]
        if a.startswith("-"):
            flag = a[: a.index("=")] if "=" in a else a
            if flag in drop:
                if "=" not in a and flag in drop_value and i + 1 < len(args) and not args[i + 1].startswith("-"):
                    i += 1
                i += 1
                continue
            kept.append(a)
            i += 1
            continue
        prev = args[i - 1] if i > 0 else ""
        takes_value = prev.startswith("-") and "=" not in prev and prev not in boolean and prev not in drop
        if takes_value:
            kept.append(a)
        i += 1
    return ["runner", "%s@%s" % (name, version), sha256_hex("\0".join(kept).encode("utf-8"))]


def sort_texts(texts):
    return sorted(texts, key=lambda s: s.encode("utf-8"))


def _encodable(fields):
    for f in fields:
        if not isinstance(f, str) or "\t" in f or "\n" in f or "\r" in f:
            return False
        try:
            f.encode("utf-8")
        except UnicodeEncodeError:
            return False
    return True


def compose_key(spine_texts, adapter_lines):
    """=> {key, manifest, lines} or {key: None}. spine_texts: tab-joined lines; adapter_lines: field lists."""
    for l in adapter_lines:
        if not _encodable([str(x) for x in l]):
            return {"key": None, "manifest": None, "lines": []}
    texts = sort_texts([str(t) for t in spine_texts] + ["\t".join(str(x) for x in l) for l in adapter_lines])
    manifest = "rtg-key/1\n" + "".join(t + "\n" for t in texts)
    return {"key": sha256_hex(manifest.encode("utf-8")), "manifest": manifest, "lines": texts}


def components_of(texts):
    lines = [t.split("\t") for t in texts]

    def by(tag):
        return [l for l in lines if l[0] == tag]

    def one(tag):
        b = by(tag)
        return b[0] if b else None

    out = {}
    if one("gate"):
        out["gate"] = one("gate")[1]
    if one("runner"):
        out["runner"] = sha256_hex("\t".join(one("runner")))
    if one("core"):
        out["core"] = one("core")[1]
    if one("installed"):
        out["installed"] = one("installed")[1]
    out["env"] = sha256_hex("".join(t + "\n" for t in sort_texts(["\t".join(l) for l in by("env")])))
    if one("platform"):
        out["platform"] = sha256_hex("\t".join(one("platform")))
    if one("class"):
        out["class"] = one("class")[1]
    if one("tree"):
        out["tree"] = one("tree")[1]
    out["deps"] = sha256_hex("".join(t + "\n" for t in sort_texts(["\t".join(l) for l in by("dep")])))
    return out


# A33: the dep path of the unclaimed line (ends with "/", so no member path collides); the spine's GATE_FP_UNCLAIMED_DEP.
UNCLAIMED_DEP = "@unclaimed/"
_HEX64 = re.compile(r"^[0-9a-f]{64}$")
_NO_DECISION = object()


def unclaimed_of(dec):
    """decision.json's unclaimed digest: a string, None (decide made none), or _NO_DECISION (no decision: no line)."""
    if not isinstance(dec, dict):
        return _NO_DECISION
    u = dec.get("unclaimed")
    return u if isinstance(u, str) else None


def adapter_lines_of(manifest, runner, entry, unclaimed=_NO_DECISION):
    """A33: a NARROW file also carries the dep line "@unclaimed/ {digest}" from decision.json; when decide gave none, the
    tree digest stands in (as gateKeyFor does). Without a decision there is no such line (the own key then never matches
    a spine key, so the row is never reused: safe)."""
    lines = [runner, ["class", entry["class"]]]
    if entry["class"] == "WIDE":
        lines.append(["tree", manifest.get("tree")])
    seen = {}
    for d in entry.get("deps") or []:
        seen[d["path"]] = ["dep", d["path"], d["sha256"]]
    if entry["class"] != "WIDE" and unclaimed is not _NO_DECISION:
        u = unclaimed if isinstance(unclaimed, str) and _HEX64.match(unclaimed) else manifest.get("tree")
        seen[UNCLAIMED_DEP] = ["dep", UNCLAIMED_DEP, u]
    lines.extend(seen.values())
    return lines


# == redaction (G-6, D11) ==
_ENV_LINE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$")


def redaction_set(manifest, env, repo):
    out = []
    env = env if env is not None else os.environ
    for n in manifest.get("env_names") or []:
        v = env.get(n)
        if isinstance(v, str) and len(v) >= 4:
            out.append((n, v))
    for f in manifest.get("env_files") or []:
        try:
            with open(os.path.join(repo, str(f)), "r", encoding="utf-8") as fh:
                for line in fh.read().splitlines():
                    m = _ENV_LINE.match(line)
                    if not m:
                        continue
                    v = m.group(2)
                    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
                        v = v[1:-1]
                    if len(v) >= 4:
                        out.append((m.group(1), v))
        except OSError:
            pass
    out.sort(key=lambda p: -len(p[1]))
    return out


def redact(text, rset):
    t = str(text)
    for name, value in rset:
        t = t.replace(value, "[env:%s]" % name)
    return t


# == forward closure (D22): AST imports, parent packages, mock.patch targets, named files ==
_PATCH_FUNCS = ("patch", "mock.patch", "unittest.mock.patch", "patch.dict", "mock.patch.dict", "monkeypatch.setattr", "setattr")

# == fail-closed loading scan (CONTRACT 11 A17-py, PRD-3 D10, G-7) ==
# Any load the static closure cannot resolve to a repo path makes the file WIDE (the tree digest is in its key). The scan
# is by REFERENCE, not by call, and alias-aware: `from importlib import import_module as imp`, `ld = numpy.load` and
# `m = sys.modules` resolve to the canonical dotted name before the check. Each name below is a canonical dotted prefix.
_LOADER_PREFIXES = (
    "importlib", "importlib_resources", "imp", "runpy", "pkgutil", "zipimport", "builtins", "__builtins__", "site.addsitedir",
    "__import__", "eval", "exec", "compile", "execfile",
    "import_module", "reload", "run_path", "run_module", "spec_from_file_location", "module_from_spec",
    "sys.modules.update", "sys.modules.setdefault", "sys.modules.pop", "sys.modules.popitem", "sys.modules.clear",
    "sys.modules.__setitem__", "sys.modules.__delitem__",
    "sys.path.insert", "sys.path.append", "sys.path.extend", "sys.path.remove", "sys.path.pop", "sys.path.clear",
    "sys.path.__setitem__", "sys.path_hooks", "sys.meta_path",
)
_LOADER_EXEMPT = ("importlib.metadata", "importlib_metadata")
# File reads and process spawns absent from a static closure (CONTRACT 4.6 Python list, extended by A17-py).
_READ_PREFIXES = (
    "open", "io.open", "codecs.open", "os.open", "os.fdopen", "os.popen", "os.system", "os.listdir", "os.scandir", "os.walk",
    "os.fwalk", "os.stat", "os.lstat", "os.access", "os.path.exists", "os.path.lexists", "os.path.isfile", "os.path.isdir",
    "os.path.islink", "os.path.getsize", "os.path.getmtime", "subprocess", "glob", "fnmatch.filter", "shutil", "pathlib",
    "json.load", "yaml.load", "yaml.safe_load", "yaml.full_load", "yaml.unsafe_load", "yaml.load_all", "yaml.safe_load_all",
    "pickle.load", "marshal.load", "tomllib.load", "toml.load", "numpy.load", "numpy.loadtxt", "numpy.genfromtxt",
    "numpy.fromfile", "numpy.memmap",
    # A29 (CP-04): file-backed stores and archives a test reads a tracked fixture through
    "sqlite3", "zipfile", "tarfile", "configparser", "dotenv", "shelve", "dbm", "csv.reader", "csv.DictReader", "h5py",
    "PIL.Image.open",
    # A31 (CP-04 r2, R2-C): xml readers, SQL engines, model/object loads, package data, doctest files, and the spawn
    # wrappers (GitPython, sh, plumbum)
    "xml.etree", "xml.dom", "xml.sax", "lxml", "sqlalchemy", "duckdb", "torch.load", "joblib.load", "pkg_resources",
    "doctest.testfile", "tomli.load", "git", "sh", "plumbum",
)
# A31 (CP-04 r2): objects whose attribute reached by a computed name is a loader (`getattr(sys, "mod" + "ules")`).
_GETATTR_TARGETS = frozenset(("sys", "builtins", "__builtins__", "importlib", "os", "io", "pathlib", "subprocess", "shutil"))
_GETATTR_SENSITIVE = frozenset(("modules", "path", "meta_path", "path_hooks", "open", "__import__", "import_module",
                                "system", "popen", "listdir", "scandir", "walk", "read_text", "read_bytes"))
_READ_PANDAS = re.compile(r"^pandas\.read_")
# An attribute with one of these names is a load or a read whatever object it hangs on (a Path built in another module,
# a loader reached through a spec, a DataFrame reader passed around).
_SENSITIVE_ATTRS = frozenset((
    "import_module", "__import__", "exec_module", "load_module", "spec_from_file_location", "module_from_spec",
    "run_path", "run_module", "find_module", "load_source", "SourceFileLoader", "SourcelessFileLoader",
    "read_text", "read_bytes", "iterdir", "glob", "rglob", "iglob",
    "read_csv", "read_json", "read_parquet", "read_excel", "read_table", "read_pickle", "read_feather", "read_hdf",
    "read_fwf", "read_xml", "read_html", "read_orc", "read_sas", "read_spss", "read_stata", "read_sql",
    "loadtxt", "genfromtxt", "fromfile", "syspath_prepend",
))
# Strings that name a loader when handed to getattr / patch.dict / setitem.
_SENSITIVE_STRINGS = frozenset(("__import__", "import_module", "exec", "eval", "compile", "exec_module", "load_module",
                                "spec_from_file_location", "module_from_spec", "run_path", "run_module", "reload",
                                "sys.modules", "sys.path"))
_READONLY_WRAPPERS = frozenset(("list", "len", "sorted", "set", "tuple", "dict", "iter", "frozenset", "id", "repr", "str"))


def _has_prefix(name, prefixes):
    for p in prefixes:
        if name == p or name.startswith(p + "."):
            return True
    return False


def _aliases(tree):
    """Names bound by import statements anywhere in the file => canonical dotted names."""
    out = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                if a.asname:
                    out[a.asname] = a.name
                else:
                    top = a.name.split(".")[0]
                    out[top] = top
        elif isinstance(node, ast.ImportFrom) and not node.level and node.module:
            for a in node.names:
                if a.name != "*":
                    out[a.asname or a.name] = node.module + "." + a.name
    return out


def _canonical(node, aliases):
    d = _dotted(node)
    if d is None:
        return None
    head, _, rest = d.partition(".")
    base = aliases.get(head, head)
    return base + ("." + rest if rest else "")


def _sys_table_hit(name, node, parent):
    """sys.modules / sys.path used as a value: a write, an alias or an argument (patch.dict, setitem) is a load change."""
    if isinstance(parent, ast.Subscript) and parent.value is node:
        return not isinstance(parent.ctx, ast.Load)
    if isinstance(parent, ast.Compare):
        return False  # `x in sys.modules`
    if isinstance(parent, ast.Call) and node in parent.args:
        fn = _dotted(parent.func)
        return fn not in _READONLY_WRAPPERS
    if isinstance(parent, (ast.For, ast.comprehension)) and parent.iter is node:
        return False
    return True  # assigned, aliased, returned, passed by keyword, augmented: fail closed


def dynamic_wide(tree):
    """=> the first reason (str) the file cannot be followed statically, or None. Fail closed (A17-py)."""
    aliases = _aliases(tree)
    parent = {}
    for node in ast.walk(tree):
        for child in ast.iter_child_nodes(node):
            parent[child] = node
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            # binding a loader or a reader is a hit even unused here (a re-export, or a use the scan cannot see)
            if isinstance(node, ast.ImportFrom) and (node.level or not node.module):
                continue
            for a in node.names:
                name = a.name if isinstance(node, ast.Import) else node.module + "." + a.name
                if a.name == "*" or _has_prefix(name, _LOADER_EXEMPT):
                    continue
                if _has_prefix(name, _LOADER_PREFIXES) or _has_prefix(name, _READ_PREFIXES) or _READ_PANDAS.match(name) \
                        or name.rsplit(".", 1)[-1] in _SENSITIVE_ATTRS:
                    return "import " + name
            continue
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            if node.value in _SENSITIVE_STRINGS:
                p = parent.get(node)
                if isinstance(p, ast.Call) and (node in p.args or any(k.value is node for k in p.keywords)):
                    if node.value in ("sys.modules", "sys.path") or _dotted(p.func) in ("getattr", "setattr", "hasattr", "operator.attrgetter", "attrgetter"):
                        return "string " + node.value
            elif "__import__" in node.value:
                return "string __import__"
            continue
        if isinstance(node, ast.Attribute) and node.attr in _SENSITIVE_ATTRS:
            return "attribute " + node.attr
        # A31 (CP-04 r2): the namespace dicts indexed by a computed or dunder key (`globals()["__buil" + "tins__"]`; a plain
        # name such as `globals()["DEP"]` stays NARROW), `vars(…)`, and getattr on a loader object
        # with a computed or sensitive name (`getattr(sys, "mod" + "ules")`)
        if isinstance(node, ast.Subscript) and isinstance(node.value, ast.Call) and _dotted(node.value.func) in ("globals", "locals", "vars"):
            key = node.slice
            if not (isinstance(key, ast.Constant) and isinstance(key.value, str)) or key.value.startswith("__"):
                return "namespace subscript"
        if isinstance(node, ast.Call) and _dotted(node.func) == "vars":
            return "vars()"
        if isinstance(node, ast.Call) and _dotted(node.func) in ("getattr", "setattr", "hasattr", "delattr") and len(node.args) >= 2:
            target = _canonical(node.args[0], aliases)
            if target in _GETATTR_TARGETS:
                a1 = node.args[1]
                if not (isinstance(a1, ast.Constant) and isinstance(a1.value, str)) or a1.value in _GETATTR_SENSITIVE:
                    return "getattr " + target
        if not isinstance(node, (ast.Name, ast.Attribute)):
            continue
        p = parent.get(node)
        if isinstance(p, ast.Attribute) and p.value is node:
            continue  # only the longest dotted chain is judged
        name = _canonical(node, aliases)
        if name is None:
            continue
        if _has_prefix(name, _LOADER_EXEMPT):
            continue
        if _has_prefix(name, _LOADER_PREFIXES) or _has_prefix(name, _READ_PREFIXES) or _READ_PANDAS.match(name):
            return "reference " + name
        if name in ("sys.modules", "sys.path") and _sys_table_hit(name, node, p):
            return "write " + name
    return None


def _dotted(node):
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
        return ".".join(reversed(parts))
    return None


def _module_files(roots, dotted):
    """=> (files, found) of one dotted module name: its parent package inits plus module.py or module/__init__.py."""
    parts = dotted.split(".")
    for root in roots:
        files = []
        cur = root
        ok = True
        for i, p in enumerate(parts):
            cur = os.path.join(cur, p)
            last = i == len(parts) - 1
            init = os.path.join(cur, "__init__.py")
            if os.path.isfile(init):
                files.append(init)
            if last:
                mod = cur + ".py"
                if os.path.isfile(mod):
                    files.append(mod)
                    return files, True
                if os.path.isdir(cur):
                    return files, True  # a package (or namespace package)
                ok = False
            elif not os.path.isdir(cur):
                ok = False
                break
        if ok and files:
            return files, True
    return [], False


_PURE_DOTS = re.compile(r"^[./]*$")
_LIT_SKIP = re.compile(r"[*?$^|()\[\]{}<>:\0\s\\]")


class Closure:
    """Forward closure of one test file. => dict(members, wide, unresolved, unknown, error)."""

    def __init__(self, repo, wide_pattern=None, roots=None, hashes=None):
        self.repo = os.path.realpath(repo)
        # A31 (R2-C): the directories of the manifest's hash table (tracked plus untracked, not ignored); None => disk
        self.dirs = None
        if isinstance(hashes, dict):
            self.dirs = set()
            for p in hashes:
                i = p.rfind("/")
                while i > 0:
                    d = p[:i]
                    if d in self.dirs:
                        break
                    self.dirs.add(d)
                    i = d.rfind("/")
        self.roots = roots or [self.repo] + ([os.path.join(self.repo, "src")] if os.path.isdir(os.path.join(self.repo, "src")) else [])
        try:
            self.wide_re = re.compile(wide_pattern or DEFAULT_WIDE_PY)
        except re.error:
            self.wide_re = re.compile(DEFAULT_WIDE_PY)
        self.cache = {}
        self.edges = {}  # per-module direct edges, memoised for this run (one Closure per build_keys call)

    def _parse(self, path):
        if path in self.cache:
            return self.cache[path]
        info = {"mods": [], "wide": False, "strings": [], "error": None}
        try:
            with open(path, "rb") as fh:
                raw = fh.read()
            text = raw.decode("utf-8")
            tree = ast.parse(text, filename=path)
        except Exception as e:  # SyntaxError, ValueError (null bytes), UnicodeDecodeError, RecursionError
            info["error"] = "%s: %s" % (type(e).__name__, str(e).splitlines()[0] if str(e) else "")
            self.cache[path] = info
            return info
        if self.wide_re.search(text):
            info["wide"] = True
        try:
            if dynamic_wide(tree):
                info["wide"] = True
        except RecursionError:
            info["wide"] = True  # too deep to scan: fail closed
        here = os.path.dirname(path)
        aliases = _aliases(tree)
        for node in ast.walk(tree):
            # pytest's own string loaders: a literal joins the closure as an import, anything else fails closed (A22)
            if isinstance(node, ast.Call) and _canonical(node.func, aliases) == "pytest.importorskip":
                a0 = node.args[0] if node.args else next((k.value for k in node.keywords if k.arg == "modname"), None)
                if isinstance(a0, ast.Constant) and isinstance(a0.value, str):
                    info["mods"].append((0, a0.value, [], here))
                else:
                    info["wide"] = True
            elif isinstance(node, (ast.Assign, ast.AnnAssign, ast.AugAssign)):
                targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                if any(isinstance(t, ast.Name) and t.id == "pytest_plugins" for t in targets):
                    v = node.value
                    items = v.elts if isinstance(v, (ast.List, ast.Tuple)) else [v]
                    for e in items:
                        if isinstance(e, ast.Constant) and isinstance(e.value, str):
                            info["mods"].append((0, e.value, [], here))
                        else:
                            info["wide"] = True
            if isinstance(node, ast.Import):
                for a in node.names:
                    info["mods"].append((0, a.name, [], here))
            elif isinstance(node, ast.ImportFrom):
                info["mods"].append((node.level or 0, node.module or "", [a.name for a in node.names if a.name != "*"], here))
            elif isinstance(node, ast.Call):
                fn = _dotted(node.func)
                if fn in _PATCH_FUNCS and node.args and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str):
                    info["mods"].append(("patch", node.args[0].value, [], here))
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                s = node.value
                if 0 < len(s) <= 300 and "\n" not in s and "\0" not in s and not s.startswith("-"):
                    info["strings"].append(s)
        # A31 (R2-C): a literal naming a tracked directory (resolved against the module's directory and the repository
        # root) makes the file WIDE: `os.path.join(HERE, "fixtures", name)` reads a file the closure cannot name. The
        # same skips as the Node scans (pure dot paths, absolute paths, patterns, outside the repository).
        if not info["wide"] and self._names_dir(path, info["strings"]):
            info["wide"] = True
        self.cache[path] = info
        return info

    def _names_dir(self, path, strings):
        here_rel = os.path.relpath(os.path.dirname(os.path.realpath(path)), self.repo).replace(os.sep, "/")
        if here_rel.startswith(".."):
            return False
        here_rel = "" if here_rel == "." else here_rel
        for lit in strings:
            if lit.startswith("/") or _PURE_DOTS.match(lit) or _LIT_SKIP.search(lit):
                continue
            for base in (here_rel, ""):
                cand = posixpath.normpath(posixpath.join(base or ".", lit)).rstrip("/")
                if not cand or cand == "." or cand.startswith(".."):
                    continue
                if self.dirs is not None:
                    if cand in self.dirs:
                        return True
                    continue
                if os.path.isdir(os.path.join(self.repo, cand)) and not os.path.isfile(os.path.join(self.repo, cand)):
                    return True
        return False

    def _resolve_import(self, level, name, names, here, out):
        """Add the files of one import. Returns the number of unresolved repo-local specifiers."""
        unresolved = 0
        if level == "patch":
            parts = name.split(".")
            for k in range(len(parts), 0, -1):
                files, found = _module_files(self.roots + [here], ".".join(parts[:k]))
                if found and files:
                    out.update(files)
                    return 0
            return 0
        if level:
            base = here
            for _ in range(level - 1):
                base = os.path.dirname(base)
            roots = [base]
            dotted = name
            if dotted:
                files, found = _module_files(roots, dotted)
                if found:
                    out.update(files)
                else:
                    unresolved += 1
            init = os.path.join(base, "__init__.py")
            if os.path.isfile(init):
                out.add(init)
            for n in names:
                files, found = _module_files(roots, (dotted + "." + n) if dotted else n)
                if found:
                    out.update(files)
            return unresolved
        roots = self.roots + [here]
        top = name.split(".")[0] if name else ""
        files, found = _module_files(roots, name) if name else ([], False)
        if found:
            out.update(files)
        elif top and any(os.path.exists(os.path.join(r, top)) or os.path.exists(os.path.join(r, top + ".py")) for r in roots):
            unresolved += 1  # repo-local top-level name with no resolvable module: never guess (G-1)
        for n in names:
            if not name:
                f2, found2 = _module_files(roots, n)
            else:
                f2, found2 = _module_files(roots, name + "." + n)
            if found2:
                out.update(f2)
        return unresolved

    def _edges(self, cur, info):
        """=> (direct members as real paths, unresolved count) of one parsed module. They depend only on the module's
        own text, its directory and the roots, never on the test file the walk started from, so one run computes them
        once per module (the walks of ~1000 test files share ~450 members each)."""
        hit = self.edges.get(cur)
        if hit is not None:
            return hit
        unresolved = 0
        found = set()
        for level, name, names, here in info["mods"]:
            unresolved += self._resolve_import(level, name, names, here, found)
        for s in info["strings"]:
            for cand in (os.path.join(self.repo, s), os.path.join(os.path.dirname(cur), s)):
                try:
                    if os.path.isfile(cand):
                        rel, absolute = real_rel(self.repo, cand)
                        if not rel.startswith("@outside/") and not rel.startswith(".git/"):
                            found.add(absolute)
                        break
                except OSError:
                    continue
        hit = ([os.path.realpath(f) for f in found], unresolved)  # set order kept: the walk visits as before
        self.edges[cur] = hit
        return hit

    def of(self, test_path):
        start = os.path.realpath(test_path)
        members = set()
        queue = [start]
        seen = {start}
        wide = False
        unresolved = 0
        error = None
        while queue:
            cur = queue.pop()
            if not cur.endswith(".py"):
                continue
            info = self._parse(cur)
            if info["error"]:
                error = "%s in %s" % (info["error"], os.path.relpath(cur, self.repo))
                break
            wide = wide or info["wide"]
            found, n_unresolved = self._edges(cur, info)
            unresolved += n_unresolved
            for f in found:
                if f == start or os.path.basename(f) == "conftest.py":
                    continue  # conftest.py files are CORE (CONTRACT 2.3), keyed once for every file
                members.add(f)
                if f not in seen:
                    seen.add(f)
                    queue.append(f)
        if error:
            return {"members": [], "wide": True, "unresolved": unresolved, "unknown": True, "error": error}
        return {"members": sorted(members), "wide": wide, "unresolved": unresolved, "unknown": False, "error": None}


def build_keys(files, repo, manifest, runner_info, collect_failed=(), pattern=None):
    """keys.json (rtg-keys/1): one entry per test file; a file whose closure cannot be computed is unknown (it runs)."""
    tokens = env_file_tokens(manifest)
    wide_pattern = pattern or ((manifest.get("wide_patterns") or {}).get("python"))
    closure = Closure(repo, wide_pattern, hashes=manifest.get("hashes") if isinstance(manifest.get("hashes"), dict) else None)
    wide_all = bool(manifest.get("wide_all"))  # A31: the spine's CORE scan widened the leg (parity with gateKeyFor)
    out_files = []
    errors = []
    hashed = {}  # one read per member for this selection; the finish-time re-hash (KEY_DRIFT) never uses it

    def dep(path):
        hit = hashed.get(path)
        if hit is None:
            hit = hashed[path] = dep_hash(repo, path, tokens)
        return dict(hit)
    for rel in files:
        absolute = os.path.join(repo, rel)
        c = closure.of(absolute)
        if c["unknown"]:
            out_files.append({"file": rel, "class": "WIDE", "deps": [], "unknown": True, "unresolved": c["unresolved"]})
            errors.append({"file": rel, "error": c["error"] or "closure unavailable"})
            continue
        deps = [dep(absolute)]
        for m in c["members"]:
            deps.append(dep(m))
        out_files.append({"file": rel, "class": "WIDE" if c["wide"] or wide_all else "NARROW", "deps": deps, "unknown": False, "unresolved": c["unresolved"]})
    for rel in sorted(set(collect_failed) - set(files)):
        out_files.append({"file": rel, "class": "WIDE", "deps": [], "unknown": True, "unresolved": 0})
        errors.append({"file": rel, "error": "collection error"})
    return {"schema": "rtg-keys/1", "run_id": manifest.get("run_id"), "runner": runner_info, "files": out_files, "errors": errors}


def sidecar_name(manifest, file):
    return sha256_hex("%s:%s" % (manifest.get("leg"), file)) + ".json"


def sidecar_of(manifest, entry, key):
    members = []
    for d in entry.get("deps") or []:
        if d["path"] not in members:
            members.append(d["path"])
    return {"schema": "rtg-closure/1", "file": entry["file"], "leg": manifest.get("leg"), "key": key, "members": members,
            "unresolved": entry.get("unresolved") or 0, "deps": entry.get("deps") or []}


# == decide (CONTRACT 11 A1) ==
def decide_command(env=None):
    env = env if env is not None else os.environ
    v = env.get("DO_IT_GATE_DECIDE")
    if v:
        try:
            a = json.loads(v)
            if isinstance(a, list) and a and all(isinstance(x, str) for x in a):
                return a
        except Exception:
            pass
    here = os.path.dirname(os.path.abspath(__file__))
    for rel in (("..", "..", "..", "scripts", "do-it.mjs"), ("..", "..", "..", "spine", "do-it.mjs")):
        cand = os.path.join(here, *rel)
        if os.path.exists(cand):
            return ["node", cand, "gate", "decide"]
    return ["do-it", "gate", "decide"]


def parse_run_list(obj, repo):
    """=> {file: entry} or None when run-list.json is not a list of files."""
    if isinstance(obj, list):
        lst = obj
    elif isinstance(obj, dict) and isinstance(obj.get("files"), list):
        lst = obj["files"]
    else:
        return None
    entries = {}
    if isinstance(obj, dict) and isinstance(obj.get("entries"), list):
        for e in obj["entries"]:
            if isinstance(e, dict) and isinstance(e.get("file"), str):
                entries[e["file"]] = e
    out = {}
    for item in lst:
        e = item if isinstance(item, dict) else {"file": item}
        f = e.get("file", e.get("path"))
        if not isinstance(f, str) or f == "":
            return None
        rel = real_rel(repo, f)[0] if os.path.isabs(f) else os.path.normpath(f).replace(os.sep, "/")
        merged = dict(entries.get(f, {}))
        merged.update(e)
        out[rel] = merged
    return out


# == per-file aggregation on the controller (D20, D21) ==
def file_of_nodeid(nodeid, rootdir, repo):
    part = str(nodeid).split("::")[0]
    if not part:
        return None
    return real_rel(repo, os.path.join(rootdir, part))[0]


class FileState:
    __slots__ = ("file", "expected", "done", "counts", "retried", "exec_error", "failed_text", "duration", "started", "finished", "workers", "items")

    def __init__(self, file, expected):
        self.file = file
        self.expected = set(expected)
        self.done = set()
        self.counts = {"passed": 0, "failed": 0, "skipped": 0, "pending": 0}
        self.retried = False
        self.exec_error = False
        self.failed_text = []
        self.duration = 0.0
        self.started = False
        self.finished = False
        self.workers = set()
        self.items = {}


def classify_counts(counts, exec_error):
    """G-2: PASS needs no exec error, zero failures and at least one passed test."""
    if exec_error or counts["failed"] > 0:
        return "FAIL"
    if counts["passed"] > 0:
        return "PASS"
    return "SKIPPED"


class Gate:
    """State of one pytest process. `controller` False means a worker: it never writes a row."""

    def __init__(self, manifest_info, rootdir, controller, runner_info, env=None, cwd=None, say=None):
        self.env = env if env is not None else os.environ
        self.manifest = manifest_info["manifest"]
        self.dir = manifest_info["dir"]
        self.rootdir = str(rootdir)
        self.controller = controller
        self.runner = runner_info
        self.say = say or (lambda m: sys.stderr.write(m + "\n"))
        self.repo = repo_root_of(cwd or os.getcwd())
        self.store = self.manifest.get("store_dir")
        self.reasons = []
        self.collect_failed = set()
        self.states = {}
        self.keys = None
        self.selection = None
        self.decision = {}
        self.unclaimed = _NO_DECISION
        self.run_list = {}
        self.ready = False
        self.crash = False
        self.written = set()
        self.last_error = None
        self.tokens = env_file_tokens(self.manifest)
        self.redaction = redaction_set(self.manifest, self.env, self.repo)
        self.winner = False
        self.collect_text = {}

    # -- bookkeeping --
    def reason(self, name):
        if name not in self.reasons:
            self.reasons.append(name)

    def guard(self, fn, *a):
        try:
            return fn(*a)
        except Exception as e:  # never let the adapter change pytest's outcome
            self.reason("ADAPTER_ERROR")
            self.say("[do-it-gate] adapter error: %s" % (e,))
            return None

    # -- selection (every process that collects) --
    def select_files(self, files, token, timeout_s=None):
        """Coordinate the single decide call. => selection dict {status, run (list|None), message, collected_files}."""
        lock = os.path.join(self.dir, "select-%s.lock" % token)
        out = os.path.join(self.dir, "select-%s.json" % token)
        try:
            os.mkdir(lock)
            self.winner = True
        except FileExistsError:
            self.winner = False
        except OSError:
            return {"status": "adapter-error", "run": None, "message": "[do-it-gate] adapter error: run directory not writable: running every file"}
        if self.winner:
            try:
                res = self._decide_phase(files)
            except Exception as e:
                res = {"status": "adapter-error", "run": None, "message": "[do-it-gate] adapter error: %s: running every file" % (e,)}
            write_json_atomic(out, res)
            return res
        wait = (timeout_s if timeout_s is not None else self._decide_timeout_s() + 60)
        end = time.time() + wait
        while time.time() < end:
            res = read_json(out)
            if isinstance(res, dict):
                return res
            time.sleep(0.05)
        return {"status": "wait-timeout", "run": None, "message": "[do-it-gate] decide failed: running every file"}

    def _decide_timeout_s(self):
        try:
            return float(self.env.get("DO_IT_GATE_DECIDE_TIMEOUT_MS") or DEFAULT_DECIDE_TIMEOUT_MS) / 1000.0
        except ValueError:
            return DEFAULT_DECIDE_TIMEOUT_MS / 1000.0

    def _decide_phase(self, files):
        try:
            keys = build_keys(files, self.repo, self.manifest, self.runner, self.collect_failed)
            write_json_atomic(os.path.join(self.dir, "keys.json"), keys)
        except Exception as e:
            return {"status": "closure-failed", "run": None,
                    "message": "[do-it-gate] closure unavailable (%s): running every file" % (e,)}
        run_list_file = os.path.join(self.dir, "run-list.json")
        try:
            os.unlink(run_list_file)
        except OSError:
            pass
        cmd = decide_command(self.env)
        lst = None
        try:
            r = subprocess.run(cmd + ["--run-dir", self.dir], cwd=os.getcwd(), env=dict(self.env), capture_output=True,
                               timeout=self._decide_timeout_s())
            if r.returncode == 0:
                lst = parse_run_list(read_json(run_list_file), self.repo)
        except Exception:
            lst = None
        if lst is None:
            return {"status": "decide-failed", "run": None, "message": "[do-it-gate] decide failed: running every file"}
        run = set(lst.keys())
        for f in keys["files"]:
            if f.get("unknown"):
                run.add(f["file"])
        return {"status": "ok", "run": sorted(run), "message": None, "unknown": sorted(f["file"] for f in keys["files"] if f.get("unknown"))}

    def write_selected(self, sent_files, collected, selected, deselected, status):
        if not self.winner:
            return
        try:
            write_json_atomic(os.path.join(self.dir, "selected.json"), {
                "schema": "rtg-selected/1", "sent": len(sent_files), "files": sorted(sent_files), "decide": status,
                "collected": collected, "selected": selected, "deselected": deselected})
        except Exception:
            pass

    # -- controller: expectations, rows --
    def key_for(self, file):
        """=> {key, components} | {mismatch: True} | None (no keyed closure: the file simply runs again)."""
        entry = self.keys.get(file) if self.keys else None
        if not entry:
            return None
        given = self.decision.get(file)
        runner = runner_line(self.runner.get("name", "pytest"), self.runner.get("version", "-"), self.runner.get("argv", []))
        if entry.get("unknown"):
            return {"key": given["key_now"], "components": given.get("components") or {}} if given and given.get("key_now") else None
        own = compose_key(self.manifest["lines"], adapter_lines_of(self.manifest, runner, entry, self.unclaimed))
        if given and isinstance(given.get("key_now"), str):
            if own["key"] and own["key"] != given["key_now"]:
                return {"mismatch": True}
            comps = given.get("components") if isinstance(given.get("components"), dict) else components_of(own["lines"])
            return {"key": given["key_now"], "components": comps}
        if not own["key"]:
            return None
        return {"key": own["key"], "components": components_of(own["lines"])}

    def drifted(self, entry):
        for d in entry.get("deps") or []:
            if d["path"].startswith("@outside/"):
                continue
            if dep_hash(self.repo, d["path"], self.tokens)["sha256"] != d["sha256"]:
                return True
        return False

    def _base(self, typ, file, k):
        m = self.manifest
        return {"schema": ROW_SCHEMA, "type": typ, "run_id": m["run_id"], "at": _now_iso(), "file": file, "leg": m.get("leg"),
                "scope": m.get("scope"), "key": k["key"], "components": k["components"], "clean": bool(m.get("clean")),
                "tree_dirty": bool(m.get("dirty"))}

    def _append(self, row):
        try:
            append_row(self.store, row, os.path.join(self.dir, "rows.jsonl"))
            return True
        except Exception:
            self.reason("ROW_WRITE_FAILED")
            self.last_error = "ROW_WRITE_FAILED"
            self.say("[do-it-gate] row write failed")
            return False

    def load_run(self, token):
        """Controller: read keys.json, the selection and the decision once the collection is final."""
        if not self.store:
            return
        keys = read_json(os.path.join(self.dir, "keys.json"))
        self.keys = {}
        if isinstance(keys, dict) and isinstance(keys.get("files"), list):
            if isinstance(keys.get("runner"), dict):
                self.runner = {**self.runner, **{k: v for k, v in keys["runner"].items() if v is not None}}
            for f in keys["files"]:
                if isinstance(f, dict) and isinstance(f.get("file"), str):
                    self.keys[f["file"]] = f
        self.selection = read_json(os.path.join(self.dir, "select-%s.json" % token)) or {"status": "missing", "run": None}
        dec = read_json(os.path.join(self.dir, "decision.json"))
        self.decision = {}
        self.unclaimed = unclaimed_of(dec)
        if self.selection.get("status") == "ok" and isinstance(dec, dict):
            for d in dec.get("files") or []:
                if isinstance(d, dict) and isinstance(d.get("file"), str) and isinstance(d.get("key_now"), str):
                    self.decision[d["file"]] = d
        lst = parse_run_list(read_json(os.path.join(self.dir, "run-list.json")), self.repo) if self.selection.get("status") == "ok" else None
        for f, e in (lst or {}).items():
            if f not in self.decision and isinstance(e.get("key"), str):
                self.decision[f] = {"file": f, "key_now": e["key"], "components": None}

    def on_collected(self, ids, token):
        """Controller: the node ids that will run (after every deselection). Once."""
        if self.ready or not self.manifest.get("store_dir"):
            self.ready = True
            return
        self.ready = True
        self.load_run(token)
        sel = self.selection or {}
        if sel.get("message"):
            self.say(sel["message"])
        run = set(sel["run"]) if sel.get("status") == "ok" and isinstance(sel.get("run"), list) else None
        groups = {}
        for nid in ids:
            f = file_of_nodeid(nid, self.rootdir, self.repo)
            if f:
                groups.setdefault(f, []).append(nid)
        for f, nids in groups.items():
            if f in self.keys and (run is None or f in run):
                self.states[f] = FileState(f, nids)
        # a run file with no node id left is fully deselected (-m, -k): written as DESELECTED, never missing, never PASS
        for f in sorted(self.keys):
            if f in groups or f in self.collect_failed:
                continue
            if run is None or f in run:
                self.guard(self._write_deselected, f)
        for f in sorted(self.collect_failed):
            if f in self.keys and (run is None or f in run or self.keys[f].get("unknown")):
                self.guard(self._write_collect_error, f)

    def _write_deselected(self, f):
        k = self.key_for(f)
        if not k or k.get("mismatch"):
            return
        self._append(self._base("start", f, k))
        row = self._base("finish", f, k)
        row.update({"result": "DESELECTED", "retried": False, "counts": {"passed": 0, "failed": 0, "skipped": 0, "pending": 0},
                    "exec_error": False, "duration_ms": 0, "failure_ref": None})
        self._append(row)

    def _write_collect_error(self, f):
        k = self.key_for(f)
        if not k or k.get("mismatch"):
            return
        text = self.collect_text.get(f, "")
        self._append(self._base("start", f, k))
        row = self._base("finish", f, k)
        row.update({"result": "FAIL", "retried": False, "counts": {"passed": 0, "failed": 0, "skipped": 0, "pending": 0},
                    "exec_error": True, "duration_ms": 0, "failure_ref": None})
        if text:
            try:
                row["failure_ref"] = write_failure(self.store, redact(text, self.redaction))
            except Exception:
                self.reason("ROW_WRITE_FAILED")
        self._append(row)

    def on_logstart(self, nodeid):
        f = file_of_nodeid(nodeid, self.rootdir, self.repo)
        st = self.states.get(f)
        if not st or st.started:
            return
        k = self.key_for(f)
        if not k:
            return
        if k.get("mismatch"):
            self.reason("KEY_MISMATCH")
            return
        st.started = True
        self._append(self._base("start", f, k))

    def on_logreport(self, rep):
        nodeid = rep.nodeid
        f = file_of_nodeid(nodeid, self.rootdir, self.repo)
        st = self.states.get(f)
        when = getattr(rep, "when", None)
        outcome = getattr(rep, "outcome", None)
        node = getattr(rep, "node", None)
        gw = getattr(getattr(node, "gateway", None), "id", None)
        if st is None:
            if when == "???":  # a crash of a file outside this run's expectations still taints the run
                self.crash = True
                self.reason("FORCE_EXIT")
            return
        if gw:
            st.workers.add(gw)
        item = st.items.setdefault(nodeid, {"setup": None, "call": None, "teardown": None, "xfail": False})
        if outcome == "rerun":
            st.retried = True
            st.items[nodeid] = {"setup": None, "call": None, "teardown": None, "xfail": False}
            return
        if int(getattr(rep, "rerun", 0) or 0) > 0:
            st.retried = True
        st.duration += float(getattr(rep, "duration", 0) or 0)
        if when == "???":
            # a crashed worker: the controller synthesizes a failed report (xdist dsession handle_crashitem)
            self.crash = True
            self.reason("FORCE_EXIT")
            st.exec_error = True
            item["call"] = "failed"
            self._note_failure(st, rep)
            self._item_done(st, nodeid)
            return
        item[when] = outcome
        if getattr(rep, "wasxfail", None) is not None and hasattr(rep, "wasxfail"):
            item["xfail"] = True
        if outcome == "failed":
            self._note_failure(st, rep)
        if when == "teardown":
            self._item_done(st, nodeid)

    def _note_failure(self, st, rep):
        try:
            text = getattr(rep, "longreprtext", None)
            if text is None:
                text = str(getattr(rep, "longrepr", "") or "")
        except Exception:
            text = ""
        if text:
            st.failed_text.append("%s [%s]\n%s" % (rep.nodeid, getattr(rep, "when", "?"), text))

    def _item_done(self, st, nodeid):
        item = st.items[nodeid]
        if nodeid in st.done:
            return
        st.done.add(nodeid)
        if "failed" in (item["setup"], item["call"], item["teardown"]):
            st.counts["failed"] += 1
        elif item["call"] == "passed":
            st.counts["pending" if item["xfail"] else "passed"] += 1
        elif item["call"] == "skipped":
            st.counts["pending" if item["xfail"] else "skipped"] += 1
        elif item["setup"] == "skipped":
            st.counts["skipped"] += 1
        else:
            st.counts["failed"] += 1  # no verdict for the item: never a pass
        if st.expected <= st.done and not st.finished:
            self.guard(self._finish, st)

    def _finish(self, st):
        st.finished = True
        f = st.file
        entry = self.keys.get(f)
        k = self.key_for(f)
        if not k or not entry:
            return
        if k.get("mismatch"):
            self.reason("KEY_MISMATCH")
            return
        if self.drifted(entry):
            self.reason("KEY_DRIFT")
            return
        result = classify_counts(st.counts, st.exec_error)
        row = self._base("finish", f, k)
        row.update({"result": result, "retried": bool(st.retried), "counts": dict(st.counts), "exec_error": bool(st.exec_error),
                    "duration_ms": max(0, int(round(st.duration * 1000))), "failure_ref": None})
        if result == "FAIL" and st.failed_text:
            try:
                row["failure_ref"] = write_failure(self.store, redact("\n".join(st.failed_text), self.redaction))
            except Exception:
                self.reason("ROW_WRITE_FAILED")
        if not self._append(row):
            return
        try:
            write_json_atomic(os.path.join(self.store, "closures", sidecar_name(self.manifest, f)), sidecar_of(self.manifest, entry, k["key"]))
        except Exception:
            pass  # a missing sidecar only costs a re-run

    def write_report(self, exitstatus, interrupted=False, internal_error=False):
        reasons = list(self.reasons)
        if internal_error and "UNHANDLED_ERRORS" not in reasons:
            reasons.append("UNHANDLED_ERRORS")
        taint = [r for r in reasons if r in TAINT]
        order = list(TAINT) + ["KEY_DRIFT", "KEY_MISMATCH", "ROW_WRITE_FAILED", "COUNT_MISMATCH", "ADAPTER_ERROR"]
        reason = next((r for r in order if r in reasons), None) if reasons else ("INTERRUPTED" if interrupted else None)
        sel = read_json(os.path.join(self.dir, "selected.json")) or {}
        report = {
            "schema": "rtg-runner-report/1", "run_id": self.manifest["run_id"], "tainted": bool(taint), "reason": reason,
            "reasons": reasons + (["INTERRUPTED"] if interrupted and "INTERRUPTED" not in reasons else []),
            "interrupted": bool(interrupted), "unhandled_errors": 1 if internal_error else 0,
            "force_exited_workers": 1 if self.crash else 0, "open_handles": 0,
            "sent": sel.get("selected"), "received": sum(len(s.done) for s in self.states.values()),
            "files_received": len(self.states), "files_seen": sum(1 for s in self.states.values() if s.finished),
            "exitstatus": int(exitstatus), "workers": {f: sorted(s.workers) for f, s in self.states.items() if s.workers},
        }
        write_json_atomic(os.path.join(self.dir, "runner-report.json"), report)
        return report


def _now_iso():
    t = time.time()
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(t)) + ".%03dZ" % int((t % 1) * 1000)


# == argv hygiene: what the runner really received, minus the adapter's own injection ==
def runner_argv(args):
    out = []
    a = [str(x) for x in args]
    i = 0
    while i < len(a):
        x = a[i]
        if x == "-p" and i + 1 < len(a) and a[i + 1] == "do_it_gate":
            i += 2
            continue
        if x == "-pdo_it_gate":
            i += 1
            continue
        if x == "--do-it-manifest":
            i += 2
            continue
        if x.startswith("--do-it-manifest="):
            i += 1
            continue
        out.append(x)
        i += 1
    return out


# == controller guard (D20): the one place a mutant removes ==
def _is_controller(config):
    return not hasattr(config, "workerinput")  # CONTROLLER-GUARD


def _say(config, msg):
    try:
        capman = config.pluginmanager.getplugin("capturemanager")
        if capman is not None:
            with capman.global_and_fixture_disabled():
                sys.stderr.write(msg + "\n")
                sys.stderr.flush()
            return
    except Exception:
        pass
    try:
        sys.stderr.write(msg + "\n")
        sys.stderr.flush()
    except Exception:
        pass


# == pytest hooks (thin wrappers; every body is guarded) ==
def _hook(**kw):
    if pytest is None:
        return lambda f: f
    return pytest.hookimpl(**kw)


def pytest_addoption(parser):
    group = parser.getgroup("do-it-gate")
    group.addoption("--do-it-manifest", action="store", dest="do_it_manifest", default=None,
                    help="do-it gate manifest.json written by `do-it gate run` (default: $DO_IT_GATE_MANIFEST)")


def _gate(config):
    return getattr(config, "_do_it_gate", None)


def _token(config):
    wi = getattr(config, "workerinput", None)
    if isinstance(wi, dict) and wi.get("testrunuid"):
        return str(wi["testrunuid"])
    return str(os.getpid())


def pytest_configure(config):
    try:
        config._do_it_gate = None
        _CONFIG[0] = config
        if getattr(config.option, "collectonly", False):
            return  # nothing runs: no selection, no rows
        info = load_manifest(os.environ, config.getoption("do_it_manifest", default=None))
        if info is None:
            if _is_controller(config):
                _say(config, "[do-it-gate] manifest unreadable")
            return
        try:
            version = pytest.__version__ if pytest is not None else "-"
        except Exception:
            version = "-"
        runner = {"name": "pytest", "version": version, "argv": runner_argv(config.invocation_params.args)}
        g = Gate(info, config.rootpath, _is_controller(config), runner, say=lambda m: _say(config, m))
        config._do_it_gate = g
    except Exception as e:  # plugin error: pytest runs unchanged, no rows
        config._do_it_gate = None
        try:
            _say(config, "[do-it-gate] adapter error: %s" % (e,))
        except Exception:
            pass


def pytest_collectreport(report):
    try:
        cfg = _CONFIG[0]
        g = _gate(cfg) if cfg is not None else None
        if g is None or not getattr(report, "failed", False):
            return
        f = file_of_nodeid(report.nodeid, g.rootdir, g.repo)
        if not f:
            return
        g.collect_failed.add(f)
        try:
            text = getattr(report, "longreprtext", None) or str(getattr(report, "longrepr", "") or "")
            g.collect_text.setdefault(f, text)
        except Exception:
            pass
    except Exception:
        pass


_CONFIG = [None]


@_hook(tryfirst=True)
def pytest_collection_modifyitems(session, config, items):
    g = _gate(config)
    if g is None:
        return
    try:
        file_of_item = [file_of_nodeid(i.nodeid, g.rootdir, g.repo) for i in items]
        files = sorted({f for f in file_of_item if f})
        sel = g.select_files(files, _token(config))
        if sel.get("status") != "ok" or not isinstance(sel.get("run"), list):
            g.write_selected([], len(items), len(items), 0, sel.get("status"))
            return
        run = set(sel["run"])
        keep, dropped = [], []
        for item, f in zip(items, file_of_item):
            (keep if (f is None or f in run) else dropped).append(item)
        if len(keep) + len(dropped) != len(items):
            g.reason("COUNT_MISMATCH")
            return
        if dropped:
            config.hook.pytest_deselected(items=dropped)
            items[:] = keep
        if len(items) + len(dropped) != len(keep) + len(dropped):
            g.reason("COUNT_MISMATCH")
        g.write_selected(run & set(files), len(keep) + len(dropped), len(keep), len(dropped), "ok")
    except Exception as e:
        g.reason("ADAPTER_ERROR")
        _say(config, "[do-it-gate] adapter error: %s: running every file" % (e,))


@_hook(optionalhook=True)
def pytest_xdist_node_collection_finished(node, ids):
    cfg = _CONFIG[0] or getattr(node, "config", None)
    g = _gate(cfg) if cfg is not None else None
    if g is None or not g.controller or g.ready:
        return
    wi = getattr(node, "workerinput", None) or {}
    g.guard(g.on_collected, list(ids), str(wi.get("testrunuid") or os.getpid()))


def pytest_collection_finish(session):
    g = _gate(session.config)
    if g is None or not g.controller or g.ready:
        return
    g.guard(g.on_collected, [i.nodeid for i in session.items], _token(session.config))


def pytest_runtest_logstart(nodeid, location):
    cfg = _CONFIG[0]
    g = _gate(cfg) if cfg is not None else None
    if g is None or not g.controller:
        return
    g.guard(g.on_logstart, nodeid)


def pytest_runtest_logreport(report):
    cfg = _CONFIG[0]
    g = _gate(cfg) if cfg is not None else None
    if g is None or not g.controller:
        return
    g.guard(g.on_logreport, report)


def pytest_internalerror(excrepr, excinfo):
    cfg = _CONFIG[0]
    g = _gate(cfg) if cfg is not None else None
    if g is not None and g.controller:
        g.reason("UNHANDLED_ERRORS")


def pytest_sessionfinish(session, exitstatus):
    g = _gate(session.config)
    if g is None or not g.controller:
        return
    try:
        interrupted = int(exitstatus) == 2 or bool(getattr(session, "shouldstop", False))
        sel = read_json(os.path.join(g.dir, "selected.json")) or {}
        # every file reused: pytest exits 5 (no tests collected), which is this gate's success, not a failure. jest has
        # --passWithNoTests for this; pytest has no flag, so the plugin maps it, only when the gate itself emptied the run.
        all_reused = (int(exitstatus) == 5 and sel.get("decide") == "ok" and sel.get("selected") == 0
                      and isinstance(sel.get("collected"), int) and sel["collected"] > 0)
        report = g.write_report(exitstatus, interrupted=interrupted, internal_error=int(exitstatus) == 3)
        if all_reused:
            report["all_reused"] = True
            write_json_atomic(os.path.join(g.dir, "runner-report.json"), report)
            session.exitstatus = 0
    except Exception:
        pass
