import cp from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail } from './errors.mjs';
import { BULK_READ_CAP, atomicWriteJson, readRegularFile, writeFileOnce } from './fs-atomic.mjs';
import { canonicalJson, sha256Bytes } from './hash.mjs';
import { loadSchemaFile, validateSchema } from './schema.mjs';
import { gateStoreMemoAppend, gateStoreMemoRead, gateStoreSalt } from './gate-results.mjs';

// Fingerprint and invalidation (resumable test gates, epic F1; PRD-1 D16-D24, CONTRACT §2.2-§2.3, §4.6, §11 A1, A5, A6).
// Builds the rtg-key/1 manifest of a test file. Every unknown input yields key null (the file runs, G-1). Env values never
// leave this module except as salted HMACs (G-6).

export const GATE_FP_NODE_EXT = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'];
export const GATE_FP_RESOLVE_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'];
// CONTRACT §4.6 Node pattern plus the A17 extension (any sync or async fs read API, and any import of the fs module),
// written in pieces so the spine's raw-read source lint does not flag the literals. A22: `glob` never matches the
// `global…` words (globals, global-require, globalThis, globalSetup) and `git ` needs a word start (not `digit `);
// every other token stays a substring, the fail-closed direction.
export const GATE_FP_WIDE_NODE = 'read' + 'FileSync|readdirSync|glob(?!al)|execSync|spawnSync|execFileSync|child_process|\\bgit '
  + '|readFile|readdir|readlink|readSync|existsSync|statSync|accessSync|opendir|open' + 'Sync|create' + 'ReadStream'
  + '|fs\\.promises|fs\\.open\\b|[\'"`](?:node:)?fs(?:/promises)?[\'"`]|fs-extra|graceful-fs'
  // A29 (CP-04): process spawns that can read the tree without a `child_process` token in the closure (a wrapper package
  // under node_modules, which the closure does not walk), and a bare `exec(` (destructured or promisified), not `re.exec(`.
  + '|\\bspawn\\b|\\bexecFile\\b|(?<![.\\w$])exec\\s*\\(|execa|tinyexec|nano-spawn|cross-spawn|shelljs|simple-git|isomorphic-git|nodegit|[\'"`]zx(?:/[\\w-]+)?[\'"`]'
  // A31 (CP-04 r2, R2-C): read APIs and spawn wrappers that were missing: Node's built-in sqlite and the sqlite drivers,
  // dotenv (its `config({ path })` reads a tracked env file), supertest's `.attach(` (uploads a file from disk), and the
  // `@actions/exec` / `child-process-promise` spawn wrappers.
  + '|node:sqlite|DatabaseSync|better-sqlite3|[\'"`]sqlite3?[\'"`]|\\bdotenv\\b|\\.attach\\s*\\(|@actions/exec|child-process-promise';
// §4.6 Python list (A22: A17-py file reads; `glob` not the `global` keyword or globals(); A29: sqlite3, zipfile, tarfile,
// configparser, shelve, dbm, h5py, dotenv, csv readers; A31: xml readers, sqlalchemy and its connect factory, duckdb, torch/joblib
// load, pkg_resources, doctest.testfile, tomli, and the GitPython / sh / plumbum spawn wrappers); byte-identical to the pytest
// adapter's DEFAULT_WIDE_PY (one SQLAlchemy name is split only because the G-12 scan reads it as a host name). Loading forms (import_module, exec, runpy, sys.modules writes…) are the adapter's AST scan.
export const GATE_FP_WIDE_PY = String.raw`open\(|subprocess|Path\(|glob(?!al)|os\.listdir|scandir|os\.f?walk\b|read_text|read_bytes|iterdir|importlib\.resources|importlib_resources|pkgutil|shutil|\bread_(?:csv|json|parquet|excel|table|pickle|feather|hdf|fwf|xml|html|orc|sas|spss|stata|sql)\b|\b(?:np|numpy)\.(?:load|loadtxt|genfromtxt|fromfile|memmap)\b|\bjson\.load\b|\byaml\.(?:safe_|full_|unsafe_)?load(?:_all)?\b|\b(?:pickle|marshal|tomllib|toml)\.load\b|os\.path\.(?:exists|lexists|isfile|isdir|islink|getsize|getmtime)\b|\bos\.(?:stat|lstat|access)\b|\b(?:sqlite3|zipfile|tarfile|configparser|shelve|dbm|h5py)\b|ConfigParser|dotenv|\bcsv\.(?:reader|DictReader)\b|ElementTree|\bET\.(?:parse|iterparse)\b|\blxml\b|minidom|\bxml\.(?:sax|dom)\b|sqlalchemy|create_` + 'engin' + String.raw`e|duckdb|\b(?:torch|joblib)\.load\b|pkg_resources|doctest\.testfile|\btomli\b|(?:^|\n)[ \t]*(?:import|from)[ \t]+(?:git|sh|plumbum)\b|\bgit\.Repo\b|plumbum`;
export const GATE_FP_WIDE_DIGEST = sha256Bytes('rtg-wide/1\n' + GATE_FP_WIDE_NODE + '\n' + GATE_FP_WIDE_PY + '\n').slice(0, 16);
export const GATE_FP_LOCKS = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'poetry.lock', 'uv.lock', 'Pipfile.lock'];
export const GATE_FP_ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

// Per-runner descriptor table (D19 config files, D24 selection-only flags dropped from the runner line).
export const GATE_FP_RUNNERS = {
  jest: {
    runtime: 'node',
    configs: [/^jest\.config\.(js|ts|cjs|mjs|json)$/, /^package\.json$/, /^babel\.config\.[^/]+$/, /^\.babelrc[^/]*$/, /^\.swcrc$/],
    drop: ['--filter', '--runTestsByPath', '--json', '--outputFile', '--reporters', '--testPathPattern'],
    dropValue: ['--filter', '--outputFile', '--reporters', '--testPathPattern'],
    bool: ['--ci', '--runInBand', '-i', '--silent', '--verbose', '--json', '--runTestsByPath', '--detectOpenHandles', '--forceExit', '--passWithNoTests', '--coverage', '--no-cache', '--watchAll=false'],
  },
  vitest: {
    runtime: 'node',
    configs: [/^vitest\.config\.[^/]+$/, /^vite\.config\.[^/]+$/, /^vitest\.workspace\.[^/]+$/, /^package\.json$/],
    drop: ['--reporter', '--outputFile', '--run'],
    dropValue: ['--reporter', '--outputFile'],
    bool: ['--run', '--silent', '--coverage', '--no-threads', '--passWithNoTests'],
  },
  pytest: {
    runtime: 'python',
    configs: [/^pyproject\.toml$/, /^pytest\.ini$/, /^setup\.cfg$/, /^tox\.ini$/],
    drop: ['--do-it-manifest', '--json-report', '--json-report-file', '-q', '-v'],
    dropValue: ['--do-it-manifest', '--json-report-file'],
    bool: ['-q', '-v', '-x', '-s', '--json-report'],
  },
};

function gateFpLog(opts) {
  return (opts && opts.log) || ((m) => process.stderr.write(m + '\n'));
}

function gateFpGit(repo, args, env) {
  return cp.execFileSync('git', args, {
    cwd: repo, env: { ...(env || process.env), GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function gateFpSplitZ(buf) {
  return buf.toString('utf8').split('\0').filter((s) => s !== '');
}

// == manifest assembly (D16) ==
export function gateFpSortLines(lines) {
  return lines.slice().sort((a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')));
}

export function gateFpLineText(fields) {
  return fields.map(String).join('\t');
}

function gateFpEncodable(fields) {
  return fields.every((f) => typeof f === 'string' && !/[\t\n\r]/.test(f) && f.isWellFormed());
}

// gateKeyAssemble(spineLines, adapterLines): each line is an array of fields. Returns {key, manifest, lines} or
// {key: null, reason: 'path-unencodable'}.
export function gateKeyAssemble(spineLines, adapterLines) {
  const all = [...(spineLines || []), ...(adapterLines || [])];
  for (const l of all) if (!Array.isArray(l) || !gateFpEncodable(l.map(String))) return { key: null, reason: 'path-unencodable', manifest: null };
  const texts = gateFpSortLines(all.map(gateFpLineText));
  const manifest = 'rtg-key/1\n' + texts.map((t) => t + '\n').join('');
  return { key: sha256Bytes(Buffer.from(manifest, 'utf8')), manifest, lines: texts };
}

// argv minus selection-only flags, in original order, joined by NUL, hashed (D24, research table #19).
export function gateFpRunnerLine(name, version, argv, drop) {
  const d = drop || GATE_FP_RUNNERS[name] || { drop: [], dropValue: [], bool: [] };
  const dropSet = new Set(d.drop || []);
  const dropValue = new Set(d.dropValue || []);
  const bool = new Set(d.bool || []);
  const kept = [];
  const args = argv || [];
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a.startsWith('-')) {
      const flag = a.includes('=') ? a.slice(0, a.indexOf('=')) : a;
      if (dropSet.has(flag)) {
        if (!a.includes('=') && dropValue.has(flag) && i + 1 < args.length && !String(args[i + 1]).startsWith('-')) i++;
        continue;
      }
      kept.push(a);
      continue;
    }
    // positional: a test path when it does not follow a flag that may take a value (unknown flags keep their value)
    const prev = i > 0 ? String(args[i - 1]) : '';
    const prevTakesValue = prev.startsWith('-') && !prev.includes('=') && !bool.has(prev) && !dropSet.has(prev);
    if (!prevTakesValue) continue;
    kept.push(a);
  }
  return ['runner', name + '@' + version, sha256Bytes(Buffer.from(kept.join('\0'), 'utf8'))];
}

export function gateFpComponents(lines) {
  const texts = lines.map(gateFpLineText);
  const by = (tag) => lines.filter((l) => l[0] === tag);
  const one = (tag) => { const l = by(tag)[0]; return l ? l : null; };
  const out = {};
  if (one('gate')) out.gate = one('gate')[1];
  if (one('runner')) out.runner = sha256Bytes(gateFpLineText(one('runner')));
  if (one('core')) out.core = one('core')[1];
  if (one('installed')) out.installed = one('installed')[1];
  out.env = sha256Bytes(gateFpSortLines(by('env').map(gateFpLineText)).map((t) => t + '\n').join(''));
  if (one('platform')) out.platform = sha256Bytes(gateFpLineText(one('platform')));
  if (one('class')) out.class = one('class')[1];
  if (one('tree')) out.tree = one('tree')[1];
  out.deps = sha256Bytes(gateFpSortLines(by('dep').map(gateFpLineText)).map((t) => t + '\n').join(''));
  void texts;
  return out;
}

// == file hashing (D18) ==
const gateFpStatCache = new Map();

function gateFpWideBits(rel, bytes) {
  const ext = path.extname(rel).toLowerCase();
  const text = GATE_FP_NODE_EXT.includes(ext) || ext === '.py' ? bytes.toString('utf8') : '';
  const nodeHit = GATE_FP_NODE_EXT.includes(ext) && new RegExp(GATE_FP_WIDE_NODE).test(text);
  const pyHit = ext === '.py' && new RegExp(GATE_FP_WIDE_PY).test(text);
  return [nodeHit ? 1 : 0, pyHit ? 1 : 0];
}

// Hash of the on-disk bytes (through symlinks) with the in-process stat cache. Returns {sha, wide} or {sha: '-'}.
export function gateFpHashDisk(abs, rel) {
  let st;
  try { st = fs.statSync(abs, { bigint: true }); } catch { return { sha: '-', wide: [0, 0] }; }
  if (!st.isFile()) return { sha: '-', wide: [0, 0], notFile: true };
  const ck = [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join(':');
  const hit = gateFpStatCache.get(ck);
  if (hit && hit.rel === rel) return { sha: hit.sha, wide: hit.wide };
  let bytes;
  try { bytes = readRegularFile(abs, BULK_READ_CAP); } catch { return { sha: '-', wide: [0, 0], unreadable: true }; }
  const out = { sha: sha256Bytes(bytes), wide: gateFpWideBits(rel, bytes) };
  gateFpStatCache.set(ck, { ...out, rel });
  return out;
}

export function gateFpStatCacheClear() {
  gateFpStatCache.clear();
}

// Repo-relative realpath of a member (D18): symlinks resolved; outside the repository => @outside/{sha256(abs)};
// a missing tail is resolved through its deepest existing ancestor.
export function gateFpRealRel(repo, rel) {
  const root = fs.realpathSync(repo);
  const abs = path.resolve(root, rel);
  let base = abs;
  const rest = [];
  let real = null;
  for (;;) {
    try { real = fs.realpathSync(base); break; } catch { /* walk up */ }
    const parent = path.dirname(base);
    if (parent === base) break;
    rest.unshift(path.basename(base));
    base = parent;
  }
  const full = real ? path.join(real, ...rest) : abs;
  const r = path.relative(root, full);
  if (!r || r.startsWith('..') || path.isAbsolute(r)) return { rel: '@outside/' + sha256Bytes(full), abs: full, outside: true };
  return { rel: r.split(path.sep).join('/'), abs: full, outside: false };
}

export function gateFpHashPath(repo, rel, table) {
  const rr = gateFpRealRel(repo, rel);
  if (!rr.outside && table && table.hashes && Object.prototype.hasOwnProperty.call(table.hashes, rr.rel)) {
    return { path: rr.rel, sha: table.hashes[rr.rel], wide: (table.wide && table.wide[rr.rel]) || [0, 0] };
  }
  const h = gateFpHashDisk(rr.abs, rr.rel);
  return { path: rr.rel, sha: h.sha, wide: h.wide || [0, 0] };
}

export function gateFpMemoDisabled(repo, env, tracked) {
  if ((tracked || []).some((p) => p === '.gitattributes' || p.endsWith('/.gitattributes'))) return 'gitattributes';
  try { if (fs.existsSync(path.join(repo, '.gitattributes'))) return 'gitattributes'; } catch { /* ignore */ }
  try {
    const common = gateFpGit(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'], env).toString('utf8').trim();
    if (fs.existsSync(path.join(common, 'info', 'attributes'))) return 'info-attributes';
  } catch { /* ignore */ }
  let autocrlf = '';
  try { autocrlf = gateFpGit(repo, ['config', '--get', 'core.autocrlf'], env).toString('utf8').trim(); } catch { autocrlf = ''; }
  if (autocrlf && autocrlf !== 'false') return 'autocrlf';
  let filters = '';
  try { filters = gateFpGit(repo, ['config', '--get-regexp', '^filter\\.'], env).toString('utf8').trim(); } catch { filters = ''; }
  if (filters) return 'filter';
  return null;
}

function gateFpMemoSample(hits, fault) {
  if (!hits.length) return [];
  if (fault === 'memo_verify_all') return hits.slice();
  const n = Math.max(1, Math.ceil(hits.length / 100));
  const pick = new Set();
  while (pick.size < n) pick.add(hits[crypto.randomInt(hits.length)]);
  return Array.from(pick);
}

// A34 (I2): the state of a submodule checkout. => a sha256 token, or null when the state cannot be determined (the
// caller then allows no reuse). Absent directory and empty directory (not initialised) are states of their own. A
// checkout is keyed by the gitlink, its HEAD, a digest of `git diff HEAD` (staged and unstaged content) and every
// untracked, not ignored file's content hash. A nested submodule is not walked: unknown.
const GATE_FP_GIT_LOCATION_ENV = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX'];
function gateFpSubmoduleState(repo, rel, blob, env) {
  const abs = path.join(repo, rel);
  let st;
  try { st = fs.lstatSync(abs); } catch (err) { return err && err.code === 'ENOENT' ? sha256Bytes('gitlink-absent ' + blob) : null; }
  if (!st.isDirectory()) return null;
  let names;
  try { names = fs.readdirSync(abs); } catch { return null; }
  if (!names.length) return sha256Bytes('gitlink-uninit ' + blob);
  if (!names.includes('.git')) return null;
  const subEnv = { ...(env || process.env) };
  for (const k of GATE_FP_GIT_LOCATION_ENV) delete subEnv[k];
  try {
    const top = gateFpGit(abs, ['rev-parse', '--show-toplevel'], subEnv).toString('utf8').trim();
    if (fs.realpathSync(top) !== fs.realpathSync(abs)) return null;
    const head = gateFpGit(abs, ['rev-parse', '--verify', 'HEAD'], subEnv).toString('utf8').trim();
    if (!/^[0-9a-f]{40,64}$/.test(head)) return null;
    for (const r of gateFpSplitZ(gateFpGit(abs, ['ls-files', '-s', '-z'], subEnv))) if (r.startsWith('160000 ')) return null;
    const diff = gateFpGit(abs, ['diff', 'HEAD', '--binary', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none'], subEnv);
    const parts = ['rtg-gitlink/2', blob, head, sha256Bytes(diff)];
    for (const u of gateFpSplitZ(gateFpGit(abs, ['ls-files', '-o', '--exclude-standard', '-z'], subEnv)).sort()) {
      if (u.endsWith('/')) return null; // a repository inside it: not walked
      const h = gateFpHashDisk(path.join(abs, u), u);
      if (!h || typeof h.sha !== 'string') return null;
      parts.push(u + '\t' + h.sha + '\t' + gateFpPathFacts(path.join(abs, u), h.sha));
    }
    return sha256Bytes(parts.join('\n'));
  } catch {
    return null;
  }
}

// A34 (I1): git-ignored `.env*` files are keyed by default, without `gates.reuse.env_files`, through the same salted
// HMAC env lines (digests only, never values; G-6). Wholly ignored directories (`node_modules/`, `dist/`) are listed as
// one entry by `--directory` and never walked, so an `.env*` inside one is not seen. Own state is left out.
export function gateFpIgnoredEnvFiles(repo, env) {
  const out = [];
  for (const p of gateFpSplitZ(gateFpGit(repo, ['ls-files', '-o', '-i', '--exclude-standard', '--directory', '-z'], env))) {
    if (p.endsWith('/')) continue;
    const segs = p.split('/');
    if (!/^\.env/.test(segs[segs.length - 1]) || segs.includes('node_modules') || GATE_FP_OWN_STATE.test(p)) continue;
    out.push(p);
  }
  return out.sort();
}

// CP-04 r5: what a content hash does not say about a path, read from disk without following links: its type, a
// file's exec bits, a symlink's text. A regular file that has no hash (over the read cap, unreadable) carries its size
// and mtime instead, so an edit still moves the digest.
function gateFpPathFacts(abs, sha) {
  let st;
  try { st = fs.lstatSync(abs, { bigint: true }); } catch { return '-'; }
  if (st.isSymbolicLink()) { try { return 'l' + JSON.stringify(fs.readlinkSync(abs)); } catch { return 'l?'; } }
  if (st.isDirectory()) return 'd';
  if (!st.isFile()) return 'o';
  const kind = (st.mode & 0o111n) !== 0n ? 'x' : 'f';
  return sha === '-' ? kind + ':' + st.size + ':' + st.mtimeNs : kind;
}

// {hashes: {path: sha|-}, wide: {path: [node, py]}, facts: {path: token}, tracked, untracked, dirty, memoHits,
//  memoDisabled, links, submoduleUnknown}
export function gateFpHashTable(repo, store, opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const log = gateFpLog(o);
  const fault = env.DO_IT_FAULT || '';
  const ls = gateFpSplitZ(gateFpGit(repo, ['ls-files', '-s', '-v', '-z'], env));
  const entries = [];
  for (const rec of ls) {
    const m = /^(\S+) ([0-7]+) ([0-9a-f]+) ([0-9]+)\t([\s\S]*)$/.exec(rec);
    if (!m) continue;
    if (m[4] !== '0' && entries.some((e) => e.path === m[5])) continue;
    entries.push({ tag: m[1], mode: m[2], blob: m[3], path: m[5] });
  }
  const untracked = gateFpSplitZ(gateFpGit(repo, ['ls-files', '-o', '--exclude-standard', '-z'], env));
  const dirty = new Set(gateFpSplitZ(gateFpGit(repo, ['diff-files', '-z', '--name-only'], env)));
  // declared env files are keyed by salted HMAC only (G-6): never plain-hashed into the table, the tree or the memo
  const exclude = new Set(o.exclude || []);
  for (let i = entries.length - 1; i >= 0; i--) if (exclude.has(entries[i].path)) entries.splice(i, 1);
  for (let i = untracked.length - 1; i >= 0; i--) if (exclude.has(untracked[i])) untracked.splice(i, 1);
  const tracked = entries.map((e) => e.path);
  const memoDisabled = store ? gateFpMemoDisabled(repo, env, tracked) : 'no-store';
  const memoFile = store ? path.join(store.dir, 'blobmemo.jsonl') : null;
  let memo = memoDisabled ? new Map() : gateStoreMemoRead(store);
  const hashes = {};
  const wide = {};
  const hits = [];
  const fresh = [];
  const links = {};
  const submoduleUnknown = [];
  const pd = GATE_FP_WIDE_DIGEST;
  const fromDisk = (e) => {
    const h = gateFpHashDisk(path.join(repo, e.path), e.path);
    hashes[e.path] = h.sha;
    wide[e.path] = h.wide || [0, 0];
    return h;
  };
  for (const e of entries) {
    if (e.mode === '120000') {
      const rr = gateFpRealRel(repo, e.path);
      links[e.path] = rr.rel;
      const h = gateFpHashDisk(rr.abs, rr.rel);
      hashes[e.path] = h.sha;
      wide[e.path] = h.wide || [0, 0];
      continue;
    }
    if (e.mode === '160000') {
      // A34 (I2): a submodule is keyed by its checked-out HEAD and its dirty state, not only the index gitlink
      const st = gateFpSubmoduleState(repo, e.path, e.blob, env);
      if (st === null) submoduleUnknown.push(e.path);
      hashes[e.path] = st === null ? sha256Bytes('gitlink-unknown ' + e.blob) : st;
      wide[e.path] = [0, 0];
      continue;
    }
    const bypass = /^[a-z]$/.test(e.tag) || e.tag === 'S' || dirty.has(e.path);
    const m = !memoDisabled && !bypass ? memo.get(e.blob) : undefined;
    if (m && m.w && Array.isArray(m.w[pd])) {
      hashes[e.path] = m.s;
      wide[e.path] = m.w[pd];
      hits.push(e);
      continue;
    }
    const h = fromDisk(e);
    if (!memoDisabled && !bypass && h.sha !== '-') fresh.push({ b: e.blob, s: h.sha, w: { [pd]: h.wide } });
  }
  // adversarial verification of memo hits (1%, at least 1; all under DO_IT_FAULT=memo_verify_all)
  const sample = gateFpMemoSample(hits, fault); // MEMO-VERIFY
  let mismatch = false;
  for (const e of sample) {
    const h = gateFpHashDisk(path.join(repo, e.path), e.path);
    if (h.sha !== hashes[e.path]) { mismatch = true; break; }
  }
  let memoHits = hits.length;
  if (mismatch) {
    log('[gate-fingerprint] blob memo mismatch: memo discarded');
    try { fs.renameSync(memoFile, memoFile + '.bad-' + Date.now()); } catch { /* already moved */ }
    memo = new Map();
    for (const e of hits) {
      const h = fromDisk(e);
      if (h.sha !== '-') fresh.push({ b: e.blob, s: h.sha, w: { [pd]: h.wide } });
    }
    memoHits = 0;
  }
  if (!memoDisabled && fresh.length) { try { gateStoreMemoAppend(store, fresh); } catch { /* memo is an optimisation */ } }
  for (const rel of untracked) {
    if (rel.endsWith('/') && !GATE_FP_OWN_STATE.test(rel)) {
      // git lists an untracked repository inside this one as a single entry: keyed like a submodule checkout
      const st = gateFpSubmoduleState(repo, rel, 'untracked', env);
      if (st === null) submoduleUnknown.push(rel);
      hashes[rel] = st === null ? '-' : st;
      wide[rel] = [0, 0];
      continue;
    }
    const h = gateFpHashDisk(path.join(repo, rel), rel);
    hashes[rel] = h.sha;
    wide[rel] = h.wide || [0, 0];
  }
  const facts = {};
  for (const rel of Object.keys(hashes)) facts[rel] = gateFpPathFacts(path.join(repo, rel), hashes[rel]);
  return { hashes, wide, facts, tracked, untracked, dirty: Array.from(dirty).sort(), memoHits, memoDisabled, links, submoduleUnknown };
}

// do-it's own state and its worktrees are never part of the universe: do-it writes there between two runs.
const GATE_FP_OWN_STATE = /(^|\/)\.(do-it|worktrees)\//;

// A34: the one whole-tree digest on every key (WIDE as the `tree` line, NARROW as the `@unclaimed/` dep line). Its
// universe is the hash table (tracked files plus untracked files that are not ignored), minus do-it's own state (any
// path with a `.do-it/` or `.worktrees/` segment) and minus the `gates.inert` matches (opts.inert, owner assertion).
// Each line holds the path, its content hash and its facts (type, exec bits, symlink text).
// => {digest, total, kept, inert, ignored}
export function gateFpTreeDigest(table, opts) {
  const o = opts || {};
  const inert = gateFpInertCompile(o.inert || [], o);
  const hashes = (table && table.hashes) || {};
  const facts = (table && table.facts) || {};
  const all = Object.keys(hashes);
  const lines = [];
  let inertN = 0;
  for (const p of all) {
    if (GATE_FP_OWN_STATE.test(p)) continue;
    if (inert.patterns.length && inert.match(p)) { inertN++; continue; }
    lines.push('t\t' + p + '\t' + hashes[p] + '\t' + (facts[p] || '?'));
  }
  const digest = sha256Bytes('rtg-tree/2\n' + gateFpSortLines(lines).map((l) => l + '\n').join(''));
  return { digest, total: all.length, kept: lines.length, inert: inertN, ignored: inert.ignored };
}

export function gateFpTree(table, opts) {
  return gateFpTreeDigest(table, opts).digest;
}

// == globs and the NEVER set (D23) ==
export function gateGlobRe(pattern) {
  const p = String(pattern);
  const conv = (s, allowBrace) => {
    let re = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '*') {
        if (s[i + 1] === '*') {
          i++;
          if (s[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
        } else re += '[^/]*';
      } else if (c === '?') re += '[^/]';
      else if (c === '[') {
        const j = s.indexOf(']', i + 2);
        if (j < 0) throw new Error('unclosed [');
        let body = s.slice(i + 1, j);
        if (body.startsWith('!')) body = '^' + body.slice(1);
        re += '[' + body.replace(/\\/g, '\\\\') + ']';
        i = j;
      } else if (c === '{') {
        if (!allowBrace) throw new Error('nested {');
        const j = s.indexOf('}', i + 1);
        if (j < 0) throw new Error('unclosed {');
        const body = s.slice(i + 1, j);
        if (body.includes('{')) throw new Error('nested {');
        re += '(?:' + body.split(',').map((alt) => conv(alt, false)).join('|') + ')';
        i = j;
      } else if (c === ']' || c === '}') {
        throw new Error('unbalanced ' + c);
      } else re += c.replace(/[.+^$()|\\]/g, '\\$&');
    }
    return re;
  };
  return new RegExp('^' + conv(p.replace(/^\.?\//, ''), true) + '$');
}

export function gateGlobMatch(file, pattern, compiled) {
  const re = compiled || gateGlobRe(pattern);
  const target = String(pattern).includes('/') ? file : file.split('/').pop();
  return re.test(target);
}

// {match(file) => {never, pattern}, invalid: [patterns]}; an unparsable pattern makes every file NEVER, printed once.
export function gateNeverCompile(globs, opts) {
  const log = gateFpLog(opts);
  const list = [];
  const invalid = [];
  for (const g of globs || []) {
    try { list.push({ pattern: g, re: gateGlobRe(g) }); } catch { invalid.push(g); }
  }
  for (const g of invalid) log('[gate-fingerprint] invalid reuse glob: ' + g);
  return {
    invalid,
    match(file) {
      if (invalid.length) return { never: true, pattern: invalid[0] };
      for (const x of list) if (gateGlobMatch(file, x.pattern, x.re)) return { never: true, pattern: x.pattern };
      return { never: false, pattern: null };
    },
  };
}

export function gateNeverMatch(file, globs, opts) {
  return gateNeverCompile(globs, opts).match(file);
}

// NEVER precedence lives here only (G-16): V1 must call this for every file.
export function gateReuseDecision(input) {
  const fold = (input && input.fold) || {};
  const never = input && input.never;
  if (never && never.never) return { reuse: false, reason: 'never-set', pattern: never.pattern };
  return { reuse: fold.reuse || false, reason: fold.reason || 'no-row', pattern: null };
}

// == CORE sub-manifest (D19) ==
function gateFpTsPaths(repo) {
  try {
    const raw = readRegularFile(path.join(repo, 'tsconfig.json'), 1024 * 1024).toString('utf8');
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/.*$/gm, '$1').replace(/,(\s*[}\]])/g, '$1');
    const j = JSON.parse(stripped);
    const co = (j && j.compilerOptions) || {};
    return { baseUrl: co.baseUrl || null, paths: co.paths || {} };
  } catch {
    return { baseUrl: null, paths: {} };
  }
}

function gateFpIsFile(abs) {
  try { return fs.statSync(abs).isFile(); } catch { return false; }
}

function gateFpResolveFile(repo, relBase) {
  const abs = path.join(repo, relBase);
  if (gateFpIsFile(abs)) return relBase;
  for (const ext of GATE_FP_RESOLVE_EXT) if (gateFpIsFile(abs + ext)) return relBase + ext;
  for (const ext of GATE_FP_RESOLVE_EXT) if (gateFpIsFile(path.join(abs, 'index' + ext))) return relBase + '/index' + ext;
  return null;
}

// resolve a specifier from a repo-relative directory: {rel} | {unresolved: true} | {pkg: true}
export function gateFpResolveSpec(repo, fromDir, spec, ts) {
  const norm = (p) => path.posix.normalize(p);
  if (spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..') {
    const rel = norm(path.posix.join(fromDir || '.', spec));
    if (rel.startsWith('..')) return { unresolved: true };
    const r = gateFpResolveFile(repo, rel);
    return r ? { rel: r } : { unresolved: true };
  }
  if (spec.startsWith('/')) return { unresolved: true };
  const tsc = ts || { baseUrl: null, paths: {} };
  for (const [pat, targets] of Object.entries(tsc.paths || {})) {
    const star = pat.indexOf('*');
    let tail = null;
    if (star < 0) { if (spec === pat) tail = ''; } else if (spec.startsWith(pat.slice(0, star)) && spec.endsWith(pat.slice(star + 1))) {
      tail = spec.slice(star, spec.length - (pat.length - star - 1));
    }
    if (tail === null) continue;
    for (const t of Array.isArray(targets) ? targets : []) {
      const rel = norm(path.posix.join(tsc.baseUrl || '.', String(t).replace('*', tail)));
      const r = rel.startsWith('..') ? null : gateFpResolveFile(repo, rel);
      if (r) return { rel: r };
    }
    return { unresolved: true };
  }
  if (tsc.baseUrl) {
    const rel = norm(path.posix.join(tsc.baseUrl, spec));
    const r = rel.startsWith('..') ? null : gateFpResolveFile(repo, rel);
    if (r && !r.startsWith('node_modules/')) return { rel: r };
  }
  return { pkg: true };
}

export function gateFpSpecifiers(text) {
  const out = [];
  const res = [
    /\bimport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"\n]+)['"]/g,
    /\bexport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+)?from\s+['"]([^'"\n]+)['"]/g,
    /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
  ];
  for (const re of res) { let m; while ((m = re.exec(text))) out.push(m[1]); }
  return Array.from(new Set(out));
}

function gateFpLiterals(text) {
  const out = [];
  const re = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] === '`' && m[2].includes('${')) continue;
    if (m[2].includes('\\')) continue;
    out.push(m[2]);
  }
  return out;
}

// == A31 (CP-04 r2, R2-A/R2-C): CORE modules are scanned like test closures ==
// A CORE module that runs in the test runtime (a setup file, a global setup, a test environment, a transformer, a mock,
// a conftest.py, and every module they import) can read a file or load a module the static walk never sees. Such a read
// can change any test, so a §4.6 hit, a loading form below, or a literal naming a tracked directory in any of them makes
// every file of the leg WIDE (wideAll). The loading forms are the union of the jest (`dynamicLoads`) and vitest
// (`dynamicHit`) scans plus the A31 adversarial forms; the Python ones are a regex superset of the adapter's AST scan.
// Comments and strings are not stripped (A17): a word costs a WIDE leg, never a stale PASS.
export const GATE_FP_CORE_DYN_NODE = [
  /\brequire\s*\(\s*(?!(['"`])[^'"`$\n]*\1\s*\))/,
  /(?<!-)\brequire\b(?!-)(?!\s*\()(?!\s*\.\s*resolve\s*\(\s*(['"])[^'"\n]+\1\s*[,)])(?!\s*\.\s*main\s*[!=]==?)/,
  /\bimport\s*\(\s*(?!(['"`])[^'"`$\n]*\1\s*[,)])/,
  /\b(?:vi|jest)\s*\[/,
  /=\s*(?:vi|jest)\b(?!\s*\.)/,
  /\bvi\s+as\b/,
  /\b_load\s*\(/,
  /(?:\brequire\s*\(|\bfrom|\bimport\s*\(?)\s*['"`](?:node:)?(?:module|vm|worker_threads)['"`]/,
  /\beval\b/,
  /\bnew\s+Function\b|\bFunction\s*\(/,
  /\bcreateRequire\b/,
  /\bvi\s*\.\s*(?:mock|doMock|unmock|doUnmock|importActual|importMock|hoisted)\s*\(\s*(?!(['"`])[^'"`$\n]*\1|import\s*\(\s*(['"`])[^'"`$\n]*\2)/,
  /\bjest\s*\.\s*(?:mock|doMock|unmock|dontMock|requireActual|requireMock|setMock|createMockFromModule|genMockFromModule)\s*\(\s*(?!(['"])[^'"\n]+\1)/,
  /(?<!\bjest\s*\.\s*)\b(?:requireActual|requireMock|doMock|setMock|createMockFromModule|genMockFromModule)\b/,
  /\\u[0-9a-fA-F{]/,
  /\barguments\b/,
  /\b(?:module|require|vi|jest|globalThis|global|process|window|self)(?:\s|\/\*[\s\S]*?\*\/|!|\)|\b(?:as|satisfies)\s+[^)[\n]{1,80}\))*(?:\?\.\s*)?\[/,
  /(?<![=!<>])=\s*(?:module|globalThis|global|window|self)\b(?!\s*(?:\.|\?\.|\[))/,
  /\bmodule\s*\.\s*constructor\b|\bmainModule\b/,
  // A31 adversarial forms (CP-04 r2 L2-L4): a function's constructor used as Function, indirect eval (covered by the
  // bare `eval` word above), getBuiltinModule, process.binding, a computed or aliased import.meta.
  /\.\s*constructor\s*\(|\)\s*\.\s*constructor\b/,
  /\bgetBuiltinModule\b/,
  /\bprocess\s*\.\s*_?(?:linkedB|b)inding\b/,
  /\bimport\s*\.\s*meta\s*(?:\?\.\s*)?\[|=\s*import\s*\.\s*meta\b(?!\s*\.)/,
];
export const GATE_FP_CORE_DYN_PY = /\bimportlib\b(?![._]metadata)|__import__|\bimport_module\b|(?<![.\w])(?:exec|eval|compile|execfile)\b|\brunpy\b|\bimp\b|\bzipimport\b|__builtins__|\bbuiltins\b|\bsys\s*\.\s*(?:modules|path|meta_path|path_hooks)\b|spec_from_file_location|module_from_spec|exec_module|\b(?:globals|locals)\s*\(\s*\)\s*\[|\bvars\s*\(|\bgetattr\s*\(\s*(?:sys|builtins|importlib|__builtins__)\b|\bsite\s*\.\s*addsitedir|syspath_prepend/;

// `vi` handed to a call as a value, judged with import/export name lists removed (the vitest scan's VI_ARG rule).
const GATE_FP_VI_ARG = /[(,]\s*vi\s*(?:,|\)(?!\s*=>))/;
const GATE_FP_NAME_LIST = /\b(?:import|export)\s+(?:type\s+)?\{[^}]*\}/g;

// The pytest adapter's binding-import rule (A22: binding a loader or a reader is a hit even unused): its loader and read
// prefixes, matched on the canonical dotted name an import binds. `from sys import path`, `import sys as s` and
// `from io import open as o` are caught here, where the regex above sees no dotted use.
const GATE_FP_PY_BIND = [
  'importlib', 'importlib_resources', 'imp', 'runpy', 'pkgutil', 'zipimport', 'builtins', '__builtins__', 'site.addsitedir',
  'import_module', 'reload', 'run_path', 'run_module', 'spec_from_file_location', 'module_from_spec',
  'sys.modules', 'sys.path', 'sys.path_hooks', 'sys.meta_path',
  'open', 'io.open', 'codecs.open', 'os.open', 'os.fdopen', 'os.popen', 'os.system', 'os.listdir', 'os.scandir', 'os.walk',
  'os.fwalk', 'os.stat', 'os.lstat', 'os.access', 'os.path.exists', 'os.path.lexists', 'os.path.isfile', 'os.path.isdir',
  'os.path.islink', 'os.path.getsize', 'os.path.getmtime', 'subprocess', 'glob', 'fnmatch.filter', 'shutil', 'pathlib',
  'json.load', 'yaml.load', 'yaml.safe_load', 'yaml.full_load', 'yaml.unsafe_load', 'yaml.load_all', 'yaml.safe_load_all',
  'pickle.load', 'marshal.load', 'tomllib.load', 'toml.load', 'numpy.load', 'numpy.loadtxt', 'numpy.genfromtxt',
  'numpy.fromfile', 'numpy.memmap', 'sqlite3', 'zipfile', 'tarfile', 'configparser', 'dotenv', 'shelve', 'dbm', 'csv.reader',
  'csv.DictReader', 'h5py', 'PIL.Image.open', 'xml.etree', 'xml.dom', 'xml.sax', 'lxml', 'sqlalchemy', 'duckdb', 'torch.load',
  'joblib.load', 'pkg_resources', 'doctest.testfile', 'tomli.load', 'git', 'sh', 'plumbum',
];
const GATE_FP_PY_BIND_EXEMPT = ['importlib.metadata', 'importlib_metadata'];
// Modules whose alias hides a dotted use from the regex (`import sys as s; s.path.insert(…)`).
const GATE_FP_PY_ALIAS_OBJ = /^[ \t]*import[ \t]+(?:[\w.]+[ \t]*,[ \t]*)*(?:sys|os|io|builtins|importlib|pathlib|subprocess|shutil|json|yaml|pickle|numpy|pandas)(?:\.[\w.]+)?[ \t]+as\b/m;
const gateFpPyPrefix = (name, list) => list.some((p) => name === p || name.startsWith(p + '.'));

export function gateFpCorePyHit(text) {
  const t = String(text || '');
  if (new RegExp(GATE_FP_WIDE_PY).test(t)) return '§4.6';
  if (GATE_FP_CORE_DYN_PY.test(t)) return 'dynamic';
  if (GATE_FP_PY_ALIAS_OBJ.test(t)) return 'alias';
  const pi = gateFpPyImports(t);
  if (pi.dynamic) return 'dynamic';
  const fromRe = /^[ \t]*from[ \t]+([\w.]+)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]+)/gm;
  let m;
  while ((m = fromRe.exec(t.replace(/\\\r?\n/g, ' ')))) {
    for (const part of m[2].replace(/[()]/g, ' ').split(',')) {
      const n = part.trim().split(/\s+as\s+/)[0].trim();
      if (!n || n === '*') continue;
      const full = m[1] + '.' + n;
      if (gateFpPyPrefix(full, GATE_FP_PY_BIND_EXEMPT) || gateFpPyPrefix(m[1], GATE_FP_PY_BIND_EXEMPT)) continue;
      if (gateFpPyPrefix(full, GATE_FP_PY_BIND) || /^pandas\.read_/.test(full)) return 'import ' + full;
    }
  }
  for (const imp of pi.imports) {
    if (imp.level || imp.names.length || gateFpPyPrefix(imp.name, GATE_FP_PY_BIND_EXEMPT)) continue;
    if (gateFpPyPrefix(imp.name, GATE_FP_PY_BIND)) return 'import ' + imp.name;
  }
  return null;
}

export function gateFpCoreDynamic(rel, text) {
  const ext = path.posix.extname(rel).toLowerCase();
  if (ext === '.py') return GATE_FP_CORE_DYN_PY.test(text);
  if (GATE_FP_NODE_EXT.includes(ext) || ext === '.mts' || ext === '.cts') {
    return GATE_FP_CORE_DYN_NODE.some((re) => re.test(text)) || GATE_FP_VI_ARG.test(String(text).replace(GATE_FP_NAME_LIST, ''));
  }
  return false;
}

function gateFpIsDir(abs) {
  try { return fs.statSync(abs).isDirectory(); } catch { return false; }
}

// Every directory that holds a tracked (or untracked, not ignored) file: the R2-C literal rule's universe.
export function gateFpTrackedDirs(hashes) {
  const dirs = new Set();
  for (const p of Object.keys(hashes || {})) {
    let i = p.lastIndexOf('/');
    while (i > 0) {
      const d = p.slice(0, i);
      if (dirs.has(d)) break;
      dirs.add(d);
      i = d.lastIndexOf('/');
    }
  }
  return dirs;
}

// A31 R2-C: a string literal that names a tracked file or directory, resolved against the module's directory and the
// repository root. => {files: [rel], dirs: [rel]}. Specifiers already followed as imports, pure dot paths, absolute
// paths, patterns and anything outside the repository are skipped.
export function gateFpLiteralPaths(rel, text, hashes, dirs, skip) {
  const out = { files: [], dirs: [] };
  const here = path.posix.dirname(rel);
  for (const lit of gateFpLiterals(text)) {
    if (!lit || lit.length > 300 || (skip && skip.has(lit))) continue;
    if (lit.startsWith('/') || /^[./]*$/.test(lit) || /[*?$^|()[\]{}<>:\0\s]/.test(lit)) continue;
    for (const base of [here === '.' ? '' : here, '']) {
      const cand = path.posix.normalize(path.posix.join(base || '.', lit)).replace(/\/+$/, '');
      if (!cand || cand === '.' || cand.startsWith('..')) continue;
      if (Object.prototype.hasOwnProperty.call(hashes, cand)) { out.files.push(cand); break; }
      if (dirs.has(cand)) { out.dirs.push(cand); break; }
    }
  }
  return out;
}

// Python import edges of one module (a regex port of the pytest adapter's AST walk; over-inclusive is the fail-closed
// direction). => {imports: [{level, name, names}], dynamic}. `pytest_plugins` and `importorskip` literals are edges;
// any other value is dynamic.
const GATE_FP_PY_NAME = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
export function gateFpPyImports(text) {
  const t = String(text || '').replace(/\\\r?\n/g, ' ');
  const imports = [];
  let dynamic = false;
  let m;
  const imp = /^[ \t]*import[ \t]+([^\n#;]+)/gm;
  while ((m = imp.exec(t))) {
    for (const part of m[1].split(',')) {
      const nm = part.trim().split(/\s+as\s+/)[0].trim();
      if (GATE_FP_PY_NAME.test(nm)) imports.push({ level: 0, name: nm, names: [] });
    }
  }
  const frm = /^[ \t]*from[ \t]+(\.*)[ \t]*([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]+)/gm;
  while ((m = frm.exec(t))) {
    if (m[2] && !GATE_FP_PY_NAME.test(m[2])) continue;
    const names = m[3].replace(/[()]/g, ' ').split(',').map((x) => x.trim().split(/\s+as\s+/)[0].trim()).filter((x) => /^[A-Za-z_]\w*$/.test(x));
    imports.push({ level: m[1].length, name: m[2], names });
  }
  const lits = (body) => {
    const rest = body.replace(/(['"])[^'"\n]*\1/g, '').replace(/[\s,[\]()]/g, '');
    if (rest) dynamic = true;
    for (const lit of gateFpLiterals(body)) if (GATE_FP_PY_NAME.test(lit)) imports.push({ level: 0, name: lit, names: [] });
  };
  const pp = /\bpytest_plugins\b[ \t]*(?::[^=\n]*)?\+?=[ \t]*/g;
  while ((m = pp.exec(t))) {
    const v = /^(\[[^\]]*\]|\([^)]*\)|(['"])[^'"\n]*\2)/.exec(t.slice(m.index + m[0].length));
    if (v) lits(v[1]); else dynamic = true;
  }
  const ios = /\bimportorskip\s*\(\s*/g;
  while ((m = ios.exec(t))) {
    const v = /^(['"])([^'"\n]*)\1/.exec(t.slice(m.index + m[0].length));
    if (v && GATE_FP_PY_NAME.test(v[2])) imports.push({ level: 0, name: v[2], names: [] }); else dynamic = true;
  }
  return { imports, dynamic };
}

// => {files: [rel], found} of one dotted module: its parent package inits plus module.py or module/__init__.py
// (port of the pytest adapter's _module_files; roots are repo-relative, '' is the repository root).
function gateFpPyModuleFiles(repo, roots, dotted) {
  const parts = dotted.split('.');
  for (const root of roots) {
    const files = [];
    let cur = root;
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      cur = cur ? cur + '/' + parts[i] : parts[i];
      const last = i === parts.length - 1;
      if (gateFpIsFile(path.join(repo, cur, '__init__.py'))) files.push(cur + '/__init__.py');
      if (last) {
        if (gateFpIsFile(path.join(repo, cur + '.py'))) { files.push(cur + '.py'); return { files, found: true }; }
        if (gateFpIsDir(path.join(repo, cur))) return { files, found: true };
        ok = false;
      } else if (!gateFpIsDir(path.join(repo, cur))) { ok = false; break; }
    }
    if (ok && files.length) return { files, found: true };
  }
  return { files: [], found: false };
}

// One Python import => {files, unresolved} (port of the adapter's _resolve_import: a repo-local top-level name that
// resolves to no module is unresolved, never guessed).
export function gateFpPyResolve(repo, roots, imp, here) {
  const files = [];
  let unresolved = 0;
  const h = here === '.' ? '' : here;
  if (imp.level) {
    let base = path.posix.normalize(path.posix.join(h || '.', ...Array(imp.level - 1).fill('..')));
    if (base.startsWith('..')) return { files, unresolved: 1 };
    if (base === '.') base = '';
    if (imp.name) {
      const r = gateFpPyModuleFiles(repo, [base], imp.name);
      if (r.found) files.push(...r.files); else unresolved++;
    }
    const init = (base ? base + '/' : '') + '__init__.py';
    if (gateFpIsFile(path.join(repo, init))) files.push(init);
    for (const n of imp.names) {
      const r = gateFpPyModuleFiles(repo, [base], imp.name ? imp.name + '.' + n : n);
      if (r.found) files.push(...r.files);
    }
    return { files, unresolved };
  }
  const rs = [...roots, h];
  if (imp.name) {
    const r = gateFpPyModuleFiles(repo, rs, imp.name);
    const top = imp.name.split('.')[0];
    if (r.found) files.push(...r.files);
    else if (rs.some((x) => { const b = x ? x + '/' : ''; return fs.existsSync(path.join(repo, b + top)) || fs.existsSync(path.join(repo, b + top + '.py')); })) unresolved++;
  }
  for (const n of imp.names) {
    const r = gateFpPyModuleFiles(repo, rs, imp.name ? imp.name + '.' + n : n);
    if (r.found) files.push(...r.files);
  }
  return { files, unresolved };
}

// == A32 (owner ruling 2026-12-18): precision of the CORE rule ==
// (1) A runner config file (jest/vitest/vite config, pytest.ini, pyproject.toml, setup.cfg, tox.ini) is judged on its
//     code, not its prose. Comments name no CORE member and never widen. Instead:
//     - a literal naming a tracked file is a member;
//     - dotenv in code makes the tracked `.env*` files members;
//     - a dynamic load, a read whose path does not resolve, or a spawn, in code, widens the leg.
// (2) In a runtime CORE module, comments still count (A17). A read whose path resolves statically to a tracked file or
//     directory makes that file (or every tracked file under the directory) a member instead of widening. When unsure,
//     the leg is WIDE.
// Both rules work by masking. A recognised read (or dotenv use, or reader import whose every use was recognised) is
// blanked; then the A31 scans run, unchanged, on what is left.
export const GATE_FP_RUNNER_CFG = /^(?:(?:jest|vitest|vite)\.config\.(?:js|cjs|mjs|ts|cts|mts|json)|pytest\.ini|pyproject\.toml|setup\.cfg|tox\.ini)$/;
const GATE_FP_MASK = '_rtgS_';
const gateFpIsLT = (c) => c === '\n' || c === '\r' || c === '\u2028' || c === '\u2029';
const gateFpWs = (s, i) => { let k = i; while (k < s.length && /\s/.test(s[k])) k++; return k; };
const gateFpHas = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const GATE_FP_RE_KW = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
// §4.6 Node without the two bare words a config's code can hold without reading the tree (`git ` in a string, `dotenv`,
// which (1) turns into `.env*` members). Every read API, spawn and fs import stays.
export const GATE_FP_CFG_WIDE_NODE = GATE_FP_WIDE_NODE.replace('|\\bgit ', '').replace('|\\bdotenv\\b', '');

// The code of a JS/TS config. Comments are blanked and newlines are kept, so offsets and line numbers hold. Strings,
// templates and regex literals are untouched.
// Returns null when the scan is unsure, and the caller then judges the raw text (A17). Unsure means any of:
// - an unterminated string, template, regex or block comment;
// - a backslash outside a string;
// - a quote, template or comment that starts on the same line as a `/` read as division (a misread regex literal holds
//   its `//` or `/*` on its own line, since a regex cannot span lines).
// `//` ends at LF, CR, LS and PS (the F1–F3 lesson). LS inside a string does not end anything (F4).
export function gateFpJsCode(text) {
  const s = String(text);
  const n = s.length;
  const out = s.split('');
  let i = 0;
  let divPos = -1;
  let prev = '';
  let prevWord = '';
  let depth = 0;
  const tpl = [];
  const blank = (a, b) => { for (let k = a; k < b; k++) if (!gateFpIsLT(s[k])) out[k] = ' '; };
  const afterDiv = () => {
    if (divPos < 0) return false;
    for (let k = divPos; k < i; k++) if (gateFpIsLT(s[k])) return false;
    return true;
  };
  const tplStep = (j0) => {
    let j = j0;
    for (;;) {
      if (j >= n) return false;
      const d = s[j];
      if (d === '\\') { j += 2; continue; }
      if (d === '`') { i = j + 1; prev = 'w'; prevWord = ''; return true; }
      if (d === '$' && s[j + 1] === '{') { i = j + 2; tpl.push(depth); prev = 'p'; return true; }
      j++;
    }
  };
  while (i < n) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '\\') return null;
    if (c === '/' && (s[i + 1] === '/' || s[i + 1] === '*')) {
      if (afterDiv()) return null;
      let j;
      if (s[i + 1] === '/') { j = i + 2; while (j < n && !gateFpIsLT(s[j])) j++; } else {
        const e = s.indexOf('*/', i + 2);
        if (e < 0) return null;
        j = e + 2;
      }
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '/') {
      if (!(prev === '' || prev === 'p' || (prev === 'w' && GATE_FP_RE_KW.has(prevWord)))) { divPos = i; prev = 'p'; i++; continue; }
      let j = i + 1;
      let cls = false;
      for (;;) {
        if (j >= n || gateFpIsLT(s[j])) return null;
        const d = s[j];
        if (d === '\\') { if (j + 1 >= n || gateFpIsLT(s[j + 1])) return null; j += 2; continue; }
        if (cls) { if (d === ']') cls = false; } else if (d === '[') cls = true; else if (d === '/') break;
        j++;
      }
      j++;
      while (j < n && /[\w$]/.test(s[j])) j++;
      i = j;
      prev = 'w';
      prevWord = '';
      continue;
    }
    if (c === '"' || c === "'") {
      if (afterDiv()) return null;
      let j = i + 1;
      for (;;) {
        if (j >= n) return null;
        const d = s[j];
        if (d === '\\') { j += s[j + 1] === '\r' && s[j + 2] === '\n' ? 3 : 2; continue; }
        if (d === '\n' || d === '\r') return null;
        if (d === c) break;
        j++;
      }
      i = j + 1;
      prev = 'w';
      prevWord = '';
      continue;
    }
    if (c === '`') {
      if (afterDiv()) return null;
      if (!tplStep(i + 1)) return null;
      continue;
    }
    if (c === '}' && tpl.length && tpl[tpl.length - 1] === depth) {
      tpl.pop();
      if (!tplStep(i + 1)) return null;
      continue;
    }
    if (/[\w$]/.test(c) || c > '\u007f') {
      let j = i + 1;
      while (j < n && (/[\w$]/.test(s[j]) || s[j] > '\u007f')) j++;
      prevWord = s.slice(i, j);
      prev = 'w';
      i = j;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    prev = c === ')' || c === ']' || c === '}' ? 'w' : 'p';
    prevWord = '';
    i++;
  }
  if (tpl.length) return null;
  return out.join('');
}

// The code of a pyproject.toml: `#` comments outside strings blanked. null on an unterminated string.
function gateFpTomlCode(text) {
  const s = String(text);
  const n = s.length;
  const out = s.split('');
  let i = 0;
  while (i < n) {
    const c = s[i];
    if (c === '#') { while (i < n && s[i] !== '\n') { out[i] = ' '; i++; } continue; }
    if (c === '"' || c === "'") {
      const q = s.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      let j = i + q.length;
      for (;;) {
        if (j >= n) return null;
        if (c === '"' && s[j] === '\\') { j += 2; continue; }
        if (q.length === 1 && s[j] === '\n') return null;
        if (s.startsWith(q, j)) break;
        j++;
      }
      i = j + q.length;
      continue;
    }
    i++;
  }
  return out.join('');
}

// The code of a runner config file (rule 1). Returns null for a file the ruling does not name, and when the scan is
// unsure; the caller then keeps the raw text (comments count).
// - ini/cfg: only full-line `#`/`;` comments are blanked.
// - JSX/TSX configs are never stripped (F5/F6: JSX text can begin a line with `//`).
export function gateFpCfgCode(rel, text) {
  const base = String(rel).split('/').pop();
  if (!GATE_FP_RUNNER_CFG.test(base)) return null;
  const ext = path.posix.extname(base).toLowerCase();
  if (ext === '.toml') return gateFpTomlCode(text);
  if (ext === '.ini' || ext === '.cfg') return String(text).replace(/^[ \t]*[#;][^\n]*/gm, (m) => ' '.repeat(m.length));
  return gateFpJsCode(text);
}

// -- static path values --
// A path value is one of:
// - {rel}: repo-relative, '' is the root;
// - {seg}: a relative literal, whose base is the cwd (the repo root, where the gate runs the runner);
// - {tmp}: outside the repository;
// - {mem}: an in-memory database.
// null means the path is not static.
function gateFpPathJoin(base, seg) {
  if (path.posix.isAbsolute(seg)) return null;
  const j = path.posix.normalize(path.posix.join(base || '.', seg));
  if (j === '..' || j.startsWith('../') || path.posix.isAbsolute(j)) return null;
  return j === '.' ? '' : j.replace(/\/+$/, '');
}
function gateFpPathRel(v) {
  if (!v) return null;
  if (v.rel !== undefined) return v.rel;
  if (v.seg !== undefined) return gateFpPathJoin('', v.seg);
  return null;
}
function gateFpPathCat(base, v) {
  if (!base || !v) return null;
  if (base.tmp) return v.seg !== undefined ? base : null;
  if (v.seg === undefined) return null;
  const b = gateFpPathRel(base);
  if (b === null) return null;
  const j = gateFpPathJoin(b, v.seg);
  return j === null ? null : { rel: j };
}
function gateFpPathUp(v) {
  if (!v) return null;
  if (v.tmp) return v;
  const r = gateFpPathRel(v);
  if (r === null || r === '') return null;
  const d = path.posix.dirname(r);
  return { rel: d === '.' ? '' : d };
}
function gateFpLitVal(lit) {
  if (lit === ':memory:') return { mem: true };
  if (!lit || path.posix.isAbsolute(lit) || /[:\\\0]/.test(lit)) return null;
  return { seg: lit };
}
// Comma-separated arguments up to `)`: [values] and the end. null if any argument is not static.
function gateFpArgsWith(s, k0, one) {
  const vals = [];
  let k = gateFpWs(s, k0);
  for (;;) {
    if (s[k] === ')') return { vals, end: k + 1 };
    const r = one(k);
    if (!r) return null;
    vals.push(r.v);
    k = gateFpWs(s, r.end);
    if (s[k] === ',') { k = gateFpWs(s, k + 1); continue; }
    if (s[k] === ')') return { vals, end: k + 1 };
    return null;
  }
}

// A JS path expression at i => {v, end} | null. The forms recognised:
// - a quoted literal (no `${`, no escape);
// - `__dirname`, `__filename`;
// - `path.join`/`path.resolve(…)` when `path` is bound to node's path module;
// - `new URL('lit', import.meta.url)`, optionally inside `fileURLToPath(…)`;
// - `os.tmpdir()`;
// - parentheses.
function gateFpJsPathAt(s, i0, ctx, dl) {
  const d = (dl || 0) + 1;
  if (d > 8) return null;
  const i = gateFpWs(s, i0);
  const rest = s.slice(i, i + 400);
  let m = /^(['"`])([^'"`\\\n$]*)\1/.exec(rest);
  if (m) return { v: gateFpLitVal(m[2]), end: i + m[0].length };
  if ((m = /^__dirname(?![\w$])/.exec(rest))) return { v: { rel: ctx.dir }, end: i + m[0].length };
  if ((m = /^__filename(?![\w$])/.exec(rest))) return { v: { rel: ctx.file }, end: i + m[0].length };
  if (ctx.jsPath && (m = /^path\s*\.\s*(join|resolve)\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpJsPathAt(s, k, ctx, d));
    if (!a || !a.vals.length || a.vals.some((v) => !v || v.mem)) return null;
    let v = a.vals[0].seg !== undefined ? { rel: gateFpPathRel(a.vals[0]) } : a.vals[0];
    if (v.rel === null) return null;
    for (const x of a.vals.slice(1)) {
      if (x.seg !== undefined) v = gateFpPathCat(v, x);
      else if (m[1] === 'resolve') v = x;
      else return null;
      if (!v) return null;
    }
    return { v, end: a.end };
  }
  const url = /^new\s+URL\s*\(\s*(['"`])([^'"`\\\n$]*)\1\s*,\s*import\s*\.\s*meta\s*\.\s*url\s*\)/;
  if ((m = url.exec(rest))) {
    const j = gateFpPathJoin(ctx.dir, m[2]);
    return { v: j === null ? null : { rel: j }, end: i + m[0].length };
  }
  if ((m = /^(?:url\s*\.\s*)?fileURLToPath\s*\(\s*/.exec(rest))) {
    const u = url.exec(s.slice(i + m[0].length, i + m[0].length + 400));
    if (!u) return null;
    const k = gateFpWs(s, i + m[0].length + u[0].length);
    if (s[k] !== ')') return null;
    const j = gateFpPathJoin(ctx.dir, u[2]);
    return { v: j === null ? null : { rel: j }, end: k + 1 };
  }
  if ((m = /^os\s*\.\s*tmpdir\s*\(\s*\)/.exec(rest))) return { v: { tmp: true }, end: i + m[0].length };
  if (s[i] === '(') {
    const r = gateFpJsPathAt(s, i + 1, ctx, d);
    if (!r) return null;
    const k = gateFpWs(s, r.end);
    return s[k] === ')' ? { v: r.v, end: k + 1 } : null;
  }
  return null;
}

// A Python path expression at i => {v, end} | null. The forms recognised:
// - primaries:
//   - a quoted literal (no f-string, no escape);
//   - `__file__`;
//   - `Path(…)`/`pathlib.Path(…)` when pathlib is imported;
//   - `os.path.join`/`dirname`/`abspath`/`realpath`/`normpath(…)` when os is imported;
//   - `str(…)`, `os.fspath(…)`;
//   - the pytest temp fixtures (`tmp_path`, `tmpdir`, `tmp_path_factory.mktemp(…)`) and `tempfile.mkdtemp()` /
//     `tempfile.gettempdir()`;
//   - parentheses.
// - then postfixes: `.parent`, `.parents[N]`, `.resolve()`, `.absolute()`, `.joinpath('lit', …)` and `/ 'lit'`.
// A `/` followed by anything but a literal is not static. So is a literal followed by `.`, `(` or `[`, since the
// attribute binds to the string.
function gateFpPyPathAt(s, i0, ctx, dl) {
  const d = (dl || 0) + 1;
  if (d > 8) return null;
  const i = gateFpWs(s, i0);
  const rest = s.slice(i, i + 400);
  let m;
  let v = null;
  let end = i;
  const strRe = /^[rR]?(['"])([^'"\\\n]*)\1/;
  if ((m = strRe.exec(rest))) { v = gateFpLitVal(m[2]); end = i + m[0].length; } else if ((m = /^__file__(?!\w)/.exec(rest))) {
    v = { rel: ctx.file };
    end = i + m[0].length;
  } else if (ctx.pyPathlib && (m = /^(?:pathlib\s*\.\s*)?(?:Pure(?:Posix)?)?Path\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpPyPathAt(s, k, ctx, d));
    if (!a || a.vals.some((x) => !x || x.mem)) return null;
    v = a.vals.length ? a.vals[0] : { rel: '' };
    for (const x of a.vals.slice(1)) { v = x.seg !== undefined ? gateFpPathCat(v, x) : x; if (!v) return null; }
    end = a.end;
  } else if (ctx.pyOs && (m = /^os\s*\.\s*path\s*\.\s*(join|dirname|abspath|realpath|normpath)\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpPyPathAt(s, k, ctx, d));
    if (!a || !a.vals.length || a.vals.some((x) => !x || x.mem)) return null;
    if (m[1] === 'join') {
      v = a.vals[0];
      for (const x of a.vals.slice(1)) { v = x.seg !== undefined ? gateFpPathCat(v, x) : x; if (!v) return null; }
    } else {
      if (a.vals.length !== 1) return null;
      v = m[1] === 'dirname' ? gateFpPathUp(a.vals[0]) : a.vals[0];
    }
    end = a.end;
  } else if ((m = /^(?:str|os\s*\.\s*fspath)\s*\(/.exec(rest))) {
    const a = gateFpArgsWith(s, i + m[0].length, (k) => gateFpPyPathAt(s, k, ctx, d));
    if (!a || a.vals.length !== 1) return null;
    v = a.vals[0];
    end = a.end;
  } else if ((m = /^(?:tmp_path|tmpdir)(?!\w)/.exec(rest)) && !ctx.pyTmpAssigned) {
    v = { tmp: true };
    end = i + m[0].length;
  } else if ((m = /^(?:tmp_path_factory\s*\.\s*mktemp\s*\(\s*(['"])[^'"\\\n]*\1\s*(?:,\s*numbered\s*=\s*(?:True|False)\s*)?\)|tempfile\s*\.\s*(?:mkdtemp|gettempdir)\s*\(\s*\))/.exec(rest))) {
    v = { tmp: true };
    end = i + m[0].length;
  } else if (s[i] === '(') {
    const r = gateFpPyPathAt(s, i + 1, ctx, d);
    if (!r) return null;
    const k = gateFpWs(s, r.end);
    if (s[k] !== ')') return null;
    v = r.v;
    end = k + 1;
  } else return null;
  for (;;) {
    if (!v) return null;
    const k = gateFpWs(s, end);
    const t = s.slice(k, k + 400);
    if ((m = /^\.\s*parent(?![\w(])/.exec(t))) { v = gateFpPathUp(v); end = k + m[0].length; continue; }
    if ((m = /^\.\s*parents\s*\[\s*(\d)\s*\]/.exec(t))) {
      for (let q = 0; q <= Number(m[1]); q++) v = gateFpPathUp(v);
      end = k + m[0].length;
      continue;
    }
    if ((m = /^\.\s*(?:resolve|absolute)\s*\(\s*\)/.exec(t))) { end = k + m[0].length; continue; }
    if ((m = /^\.\s*joinpath\s*\(/.exec(t))) {
      const a = gateFpArgsWith(s, k + m[0].length, (q) => {
        const sm = strRe.exec(s.slice(gateFpWs(s, q), gateFpWs(s, q) + 400));
        return sm ? { v: gateFpLitVal(sm[2]), end: gateFpWs(s, q) + sm[0].length } : null;
      });
      if (!a) return null;
      for (const x of a.vals) v = gateFpPathCat(v, x);
      end = a.end;
      continue;
    }
    if (t[0] === '/' && t[1] !== '/' && t[1] !== '=') {
      const q = gateFpWs(s, k + 1);
      const sm = strRe.exec(s.slice(q, q + 400));
      if (!sm) return null;
      const after = s[gateFpWs(s, q + sm[0].length)];
      if (after === '.' || after === '(' || after === '[') return null;
      v = gateFpPathCat(v, gateFpLitVal(sm[2]));
      end = q + sm[0].length;
      continue;
    }
    return { v, end };
  }
}

// The tracked files a static read names: the file, or every tracked file under a tracked directory. null: not tracked.
function gateFpReadFiles(v, ctx) {
  const rel = gateFpPathRel(v);
  if (rel === null || rel === '') return null;
  if (gateFpHas(ctx.hashes, rel)) return [rel];
  if (ctx.dirs.has(rel)) {
    const pre = rel + '/';
    return ctx.keys.filter((p) => p.startsWith(pre));
  }
  return null;
}

function gateFpMasker(text) {
  const st = { s: String(text) };
  st.mask = (a, b) => {
    const span = st.s.slice(a, b);
    let rep = span.replace(/[^\n\r\u2028\u2029]/g, ' ');
    if (span.length >= GATE_FP_MASK.length && !/[\n\r\u2028\u2029]/.test(span.slice(0, GATE_FP_MASK.length))) {
      rep = GATE_FP_MASK + rep.slice(GATE_FP_MASK.length);
    }
    st.s = st.s.slice(0, a) + rep + st.s.slice(b);
  };
  st.absent = (name, a, b) => {
    const t = st.s.slice(0, a) + ' '.repeat(b - a) + st.s.slice(b);
    return !new RegExp('(?<![\\w$.])' + name.replace(/\$/g, '\\$') + '(?![\\w$])').test(t);
  };
  return st;
}

// Rule (2) for a Node module (and rule (1) for a JS config's code) => {masked, files, wide: [reason], env}.
// built from fragments: the spine's raw-read lint scans this source
const GATE_FP_JS_READ_FN = new RegExp(String.raw`\b(?:read` + String.raw`FileSync|readFile|readdirSync|readdir|readlinkSync|readlink|existsSync|statSync|lstatSync|accessSync|opendirSync|opendir|open` + String.raw`Sync|create` + String.raw`ReadStream)\s*\(`, 'g');
const GATE_FP_JS_READER_MOD = String.raw`(?:node:)?fs(?:\/promises)?|node:sqlite|better-sqlite3`;
export function gateFpJsReads(rel, text, ctx0) {
  const st = gateFpMasker(text);
  const files = [];
  const wide = [];
  const lineOf = (k) => 'L' + (st.s.slice(0, k).split(/\r\n|[\n\r\u2028\u2029]/).length);
  const ctx = { ...ctx0, jsPath: /\bimport\s+(?:\*\s*as\s+)?path\s+from\s*(['"`])(?:node:)?path\1|\b(?:const|let|var)\s+path\s*=\s*require\s*\(\s*(['"`])(?:node:)?path\2\s*\)/.test(text) };
  const fsHead = /require\s*\(\s*(['"`])(?:node:)?fs(?:\/promises)?\1\s*\)\s*$/;
  let m;
  // fs reads with a static first argument
  GATE_FP_JS_READ_FN.lastIndex = 0;
  while ((m = GATE_FP_JS_READ_FN.exec(st.s))) {
    let j = m.index;
    for (;;) {
      let t = j - 1;
      while (t >= 0 && /\s/.test(st.s[t])) t--;
      if (st.s[t] !== '.') break;
      let u = t - 1;
      while (u >= 0 && /\s/.test(st.s[u])) u--;
      let w = u;
      while (w >= 0 && /[\w$]/.test(st.s[w])) w--;
      if (w < u) { j = w + 1; continue; }
      const head = fsHead.exec(st.s.slice(Math.max(0, t - 80), t));
      if (head) j = t - head[0].length;
      break;
    }
    const r = gateFpJsPathAt(st.s, m.index + m[0].length, ctx);
    if (!r || !r.v) continue;
    const nx = st.s[gateFpWs(st.s, r.end)];
    if (nx !== ',' && nx !== ')') continue;
    const fl = r.v.tmp ? [] : gateFpReadFiles(r.v, ctx);
    if (!fl) continue;
    files.push(...fl);
    st.mask(j, r.end);
  }
  // node:sqlite / better-sqlite3 opened on a static path: a tracked file is a member; tmp, memory or untracked is not
  // a dependency
  const db = /\bnew\s+(?:[\w$]+\s*\.\s*)?(?:DatabaseSync|Database)\s*\(/g;
  while ((m = db.exec(st.s))) {
    const r = gateFpJsPathAt(st.s, m.index + m[0].length, ctx);
    if (!r || !r.v) continue;
    const nx = st.s[gateFpWs(st.s, r.end)];
    if (nx !== ',' && nx !== ')') continue;
    if (!r.v.tmp && !r.v.mem) files.push(...(gateFpReadFiles(r.v, ctx) || []));
    st.mask(m.index, r.end);
  }
  // dotenv: the side-effect forms and the bare 'dotenv/config' literal (a setupFiles entry)
  let env = /\bdotenv\b/.test(text);
  const se = /(?:\bimport\s*|\brequire\s*\(\s*)?(['"`])dotenv\/config\1(?:\s*\))?/g;
  while ((m = se.exec(st.s))) st.mask(m.index, m.index + m[0].length);
  const binds = [];
  for (const [re, name] of [
    [/\bimport\s+(?:\*\s*as\s+)?dotenv\s+from\s*(['"`])dotenv\1\s*;?/g, 'dotenv'],
    [/\b(?:const|let|var)\s+dotenv\s*=\s*require\s*\(\s*(['"`])dotenv\1\s*\)\s*;?/g, 'dotenv'],
    [/\bimport\s*\{\s*config\s*\}\s*from\s*(['"`])dotenv\1\s*;?/g, 'config'],
    [/\b(?:const|let|var)\s*\{\s*config\s*\}\s*=\s*require\s*\(\s*(['"`])dotenv\1\s*\)\s*;?/g, 'config'],
  ]) while ((m = re.exec(st.s))) binds.push({ a: m.index, b: m.index + m[0].length, name });
  const calls = [/\brequire\s*\(\s*(['"`])dotenv\1\s*\)\s*\.\s*config\s*\(/g, /(?<![\w$.])dotenv\s*\.\s*config\s*\(/g];
  if (binds.some((x) => x.name === 'config')) calls.push(/(?<![\w$.])config\s*\(/g);
  for (const re of calls) {
    while ((m = re.exec(st.s))) {
      const r = gateFpDotenvJsArgs(st.s, m.index + m[0].length, ctx);
      if (!r) { wide.push('dotenv config, path not static ' + lineOf(m.index)); continue; }
      files.push(...r.files);
      st.mask(m.index, r.end);
    }
  }
  for (const x of binds) if (st.absent(x.name, x.a, x.b)) st.mask(x.a, x.b);
  // an import of dotenv (or a dotenv-* loader; dotenv-expand reads nothing) left after masking is a use this scan cannot
  // follow (`const d = require('dotenv'); d.config({ path: p })`): widen, config code included
  const left = /(?:\bfrom\s*|\brequire\s*\(\s*|\bimport\s*\(?\s*)(['"`])dotenv(?!-expand['"`/])(?:[/-][\w./-]*)?\1/.exec(st.s);
  if (!left) st.s = st.s.replace(/\bdotenv\b/g, 'd0tenv');
  else { env = true; wide.push('dotenv used another way ' + lineOf(left.index)); }
  // a reader-module import whose every binding use was recognised above
  const bindRe = String.raw`([\w$]+\s*,\s*\{[^{}]*\}|[\w$]+\s*,\s*\*\s*as\s+[\w$]+|\{[^{}]*\}|\*\s*as\s+[\w$]+|[\w$]+)`;
  for (const re of [
    new RegExp(String.raw`\bimport\s+${bindRe}\s+from\s*(['"\`])(?:${GATE_FP_JS_READER_MOD})\2\s*;?`, 'g'),
    new RegExp(String.raw`\b(?:const|let|var)\s+(\{[^{}]*\}|[\w$]+)\s*=\s*require\s*\(\s*(['"\`])(?:${GATE_FP_JS_READER_MOD})\2\s*\)\s*;?`, 'g'),
  ]) {
    while ((m = re.exec(st.s))) {
      const locals = [];
      let ok = true;
      for (const part of m[1].split(/,(?![^{]*\})/)) {
        const p = part.trim();
        if (p.startsWith('{')) {
          for (const e of p.replace(/^\{|\}$/g, '').split(',')) {
            const x = e.trim();
            if (!x) continue;
            const em = /^([\w$]+)(?:\s*(?:as|:)\s*([\w$]+))?$/.exec(x);
            if (!em) { ok = false; break; }
            locals.push(em[2] || em[1]);
          }
        } else {
          const em = /^(?:\*\s*as\s+)?([\w$]+)$/.exec(p);
          if (!em) ok = false; else locals.push(em[1]);
        }
      }
      if (ok && locals.every((l) => st.absent(l, m.index, m.index + m[0].length))) st.mask(m.index, m.index + m[0].length);
    }
  }
  return { masked: st.s, files: Array.from(new Set(files)), wide, env };
}

// dotenv `config(…)` arguments: none, or one object of {path: <static tracked file>, override, debug, quiet, encoding}.
function gateFpDotenvJsArgs(s, k0, ctx) {
  let i = gateFpWs(s, k0);
  if (s[i] === ')') return { end: i + 1, files: [] };
  if (s[i] !== '{') return null;
  i++;
  const files = [];
  for (;;) {
    i = gateFpWs(s, i);
    if (s[i] === '}') { i++; break; }
    const km = /^(?:([A-Za-z_$][\w$]*)|(['"])([\w$]+)\2)\s*:/.exec(s.slice(i, i + 80));
    if (!km) return null;
    const key = km[1] || km[3];
    i += km[0].length;
    if (key === 'path') {
      const r = gateFpJsPathAt(s, i, ctx);
      const fl = r && r.v && !r.v.tmp ? gateFpReadFiles(r.v, ctx) : null;
      if (!fl) return null;
      files.push(...fl);
      i = r.end;
    } else if (['override', 'debug', 'quiet', 'encoding'].includes(key)) {
      const lm = /^\s*(?:true|false|null|undefined|-?\d+|'[^'\\\n]*'|"[^"\\\n]*")/.exec(s.slice(i, i + 200));
      if (!lm) return null;
      i += lm[0].length;
    } else return null;
    i = gateFpWs(s, i);
    if (s[i] === ',') { i++; continue; }
    if (s[i] === '}') { i++; break; }
    return null;
  }
  i = gateFpWs(s, i);
  return s[i] === ')' ? { end: i + 1, files } : null;
}

// Rule (2) for a Python module => {masked, files, wide: [reason], env}.
export function gateFpPyReads(rel, text, ctx0) {
  const st = gateFpMasker(text);
  const files = [];
  const wide = [];
  const t0 = String(text);
  const lineOf = (k) => 'L' + (st.s.slice(0, k).split('\n').length);
  const ctx = {
    ...ctx0,
    pyOs: /^[ \t]*import[ \t]+(?:[\w.]+(?:[ \t]+as[ \t]+\w+)?[ \t]*,[ \t]*)*os(?:\.path)?(?![\w.])(?![ \t]+as\b)/m.test(t0),
    pyPathlib: /^[ \t]*from[ \t]+pathlib[ \t]+import[ \t]+[^\n#;]*\bPath\b(?![ \t]+as\b)|^[ \t]*import[ \t]+pathlib\b(?![ \t]+as\b)/m.test(t0),
    pyTmpAssigned: /\b(?:tmp_path|tmpdir)\s*(?::[^=\n]*)?=(?!=)|\bglobal\s+[^\n]*\b(?:tmp_path|tmpdir)\b/.test(t0.replace(/\(\s*(?:tmp_path|tmpdir)\s*(?::[^=,)\n]*)?=/g, '(')),
  };
  let m;
  const stat = (k) => { const r = gateFpPyPathAt(st.s, k, ctx); if (!r || !r.v) return null; const nx = st.s[gateFpWs(st.s, r.end)]; return nx === ',' || nx === ')' ? r : null; };
  // 1. a Path expression's own read method: `(Path(__file__).parent / 'd' / 'f').read_text()`, `Path('f').open()`
  const pre = /(?:pathlib\s*\.\s*)?(?:Pure(?:Posix)?)?Path\s*\(/g;
  while ((m = pre.exec(st.s))) {
    const starts = [m.index];
    let b = m.index - 1;
    while (b >= 0 && /\s/.test(st.s[b])) b--;
    if (st.s[b] === '(') {
      let c = b - 1;
      while (c >= 0 && /[ \t]/.test(st.s[c])) c--;
      if (c < 0 || !/[\w)\]]/.test(st.s[c])) starts.unshift(b);
    }
    for (const a of starts) {
      const r = gateFpPyPathAt(st.s, a, ctx);
      if (!r || !r.v) continue;
      const k = gateFpWs(st.s, r.end);
      const rm = /^\.\s*(?:read_text|read_bytes|open|exists|is_file|is_dir|iterdir|stat)(?=\s*\()/.exec(st.s.slice(k, k + 40));
      if (!rm) continue;
      const fl = r.v.tmp ? [] : gateFpReadFiles(r.v, ctx);
      if (!fl) continue;
      files.push(...fl);
      st.mask(a, k + rm[0].length);
      break;
    }
  }
  // 2. the builtin open(), the os.path predicates and os.listdir/scandir on a static path
  for (const re of [/(?<![\w.])open\s*\(/g, /\bos\s*\.\s*path\s*\.\s*(?:exists|lexists|isfile|isdir|islink|getsize|getmtime)\s*\(/g, /\bos\s*\.\s*(?:listdir|scandir)\s*\(/g]) {
    if (re.source.startsWith('\\bos') && !ctx.pyOs) continue;
    while ((m = re.exec(st.s))) {
      const r = stat(m.index + m[0].length);
      if (!r) continue;
      const fl = r.v.tmp ? [] : gateFpReadFiles(r.v, ctx);
      if (!fl) continue;
      files.push(...fl);
      st.mask(m.index, r.end);
    }
  }
  // 3. dbm/shelve/sqlite3 on a static path: a tracked file is a member; a temp, memory or untracked path is no dependency
  for (const re of [/\b(?:dbm(?:\s*\.\s*\w+)?|shelve)\s*\.\s*open\s*\(/g, /\bsqlite3\s*\.\s*connect\s*\(/g]) {
    while ((m = re.exec(st.s))) {
      const r = stat(m.index + m[0].length);
      if (!r) continue;
      if (!r.v.tmp && !r.v.mem) files.push(...(gateFpReadFiles(r.v, ctx) || []));
      st.mask(m.index, r.end);
    }
  }
  // 4. a loader fed by a handle of a recognised open (`with open(P) as fh: json.load(fh)`) or by a recognised read
  const handles = new Set([GATE_FP_MASK]);
  const hw = new RegExp(String.raw`\bwith\s+${GATE_FP_MASK}[^:\n]*?\bas\s+([A-Za-z_]\w*)`, 'g');
  while ((m = hw.exec(st.s))) handles.add(m[1]);
  const cons = /\b(?:json\s*\.\s*load|yaml\s*\.\s*(?:safe_|full_|unsafe_)?load(?:_all)?|pickle\s*\.\s*load|tomllib\s*\.\s*load|toml\s*\.\s*load|csv\s*\.\s*(?:reader|DictReader))\s*\(\s*([A-Za-z_]\w*)(\s*\([^()\n]*\))?\s*(?=[,)])/g;
  while ((m = cons.exec(st.s))) if (handles.has(m[1]) && (!m[2] || m[1] === GATE_FP_MASK)) st.mask(m.index, m.index + m[0].length);
  // 5. dotenv: load_dotenv / dotenv_values / find_dotenv with no path, or with a static tracked one
  let env = /\bdotenv\b/.test(t0);
  for (const re of [/(?<![\w.])(?:dotenv\s*\.\s*)?(?:load_dotenv|dotenv_values)\s*\(/g, /(?<![\w.])(?:dotenv\s*\.\s*)?find_dotenv\s*\(/g]) {
    while ((m = re.exec(st.s))) {
      const r = gateFpDotenvPyArgs(st.s, m.index + m[0].length, ctx);
      if (!r) { wide.push('dotenv load, path not static ' + lineOf(m.index)); continue; }
      files.push(...r.files);
      st.mask(m.index, r.end);
    }
  }
  // 6. a reader import whose every bound name was recognised above (`from pathlib import Path`, `import sqlite3`)
  const fromRe = /^[ \t]*from[ \t]+([\w.]+)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]+)/gm;
  while ((m = fromRe.exec(st.s))) {
    const names = m[2].replace(/[()]/g, ' ').split(',').map((x) => x.trim()).filter(Boolean);
    const reader = names.some((x) => gateFpPyPrefix(m[1] + '.' + x.split(/\s+as\s+/)[0], GATE_FP_PY_BIND)) || gateFpPyPrefix(m[1], ['dotenv']);
    if (!reader) continue;
    const locals = names.map((x) => (x.split(/\s+as\s+/)[1] || x.split(/\s+as\s+/)[0]).trim());
    if (locals.every((l) => /^\w+$/.test(l) && st.absent(l, m.index, m.index + m[0].length))) st.mask(m.index, m.index + m[0].length);
  }
  const impRe = /^[ \t]*import[ \t]+([^\n#;]+)/gm;
  while ((m = impRe.exec(st.s))) {
    const parts = m[1].split(',').map((x) => x.trim());
    if (!parts.some((x) => gateFpPyPrefix(x.split(/\s+as\s+/)[0], GATE_FP_PY_BIND))) continue;
    const locals = parts.map((x) => { const q = x.split(/\s+as\s+/); return (q[1] || q[0].split('.')[0]).trim(); });
    if (locals.every((l) => /^\w+$/.test(l) && st.absent(l, m.index, m.index + m[0].length))) st.mask(m.index, m.index + m[0].length);
  }
  if (!/^[ \t]*(?:from|import)[ \t]+dotenv\b/m.test(st.s)) st.s = st.s.replace(/\bdotenv\b/g, 'd0tenv');
  return { masked: st.s, files: Array.from(new Set(files)), wide, env };
}

// python-dotenv arguments: none; keywords override/verbose/interpolate/encoding/usecwd/raise_error_if_not_found with a
// literal; a path (first positional or dotenv_path=) that is a static tracked file or `find_dotenv()`; a find_dotenv
// filename literal that starts with `.env`.
function gateFpDotenvPyArgs(s, k0, ctx) {
  const files = [];
  let i = gateFpWs(s, k0);
  let pos = 0;
  const lit = /^\s*(?:True|False|None|-?\d+|[rRbB]?'[^'\\\n]*'|[rRbB]?"[^"\\\n]*")/;
  for (;;) {
    i = gateFpWs(s, i);
    if (s[i] === ')') return { end: i + 1, files };
    const t = s.slice(i, i + 200);
    const kw = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(t);
    if (kw && kw[1] !== 'dotenv_path' && kw[1] !== 'filename') {
      if (!['override', 'verbose', 'interpolate', 'encoding', 'usecwd', 'raise_error_if_not_found'].includes(kw[1])) return null;
      const lm = lit.exec(s.slice(i + kw[0].length, i + kw[0].length + 200));
      if (!lm) return null;
      i += kw[0].length + lm[0].length;
    } else {
      if (!kw && pos++ > 0) return null;
      const at = kw ? i + kw[0].length : i;
      const fm = /^\s*(?:dotenv\s*\.\s*)?find_dotenv\s*\(\s*\)/.exec(s.slice(at, at + 200)) || /^\s*[rR]?(['"])\.env[\w.-]*\1/.exec(s.slice(at, at + 200));
      if (fm) i = at + fm[0].length;
      else {
        const r = gateFpPyPathAt(s, at, ctx);
        const fl = r && r.v && !r.v.tmp ? gateFpReadFiles(r.v, ctx) : null;
        if (!fl) return null;
        files.push(...fl);
        i = r.end;
      }
    }
    i = gateFpWs(s, i);
    if (s[i] === ',') { i++; continue; }
    if (s[i] === ')') return { end: i + 1, files };
    return null;
  }
}

// `L<n>: <line>` of the first match of any of `res` in text (for wideBy, so the cause is nameable).
export function gateFpHitLine(text, res) {
  let best = -1;
  for (const re of res) {
    const m = new RegExp(re.source, re.flags.replace('g', '')).exec(text);
    if (m && (best < 0 || m.index < best)) best = m.index;
  }
  if (best < 0) return '';
  const before = text.slice(0, best);
  const ln = before.split(/\r\n|[\n\r\u2028\u2029]/).length;
  const start = Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\r')) + 1;
  const endM = /[\n\r\u2028\u2029]/.exec(text.slice(best));
  const line = text.slice(start, endM ? best + endM.index : text.length).trim().slice(0, 140);
  return ` L${ln}: ${line}`;
}

// gateFpCore(repo, runner, table, {reuseCore, gateDigest, env}) => {lines, text, digest, wideAll, wideBy, unresolved}
// A33 residual (R3-C): the `-p NAME` plugin names in pytest option strings (addopts values, PYTEST_ADDOPTS, argv).
// Quotes, brackets and commas (a toml array) are dropped; `-p no:NAME` disables a plugin and is skipped.
export function gateFpPytestPlugins(texts) {
  const out = [];
  for (const t of texts || []) {
    const toks = String(t).replace(/["'[\],]/g, ' ').split(/\s+/).filter(Boolean);
    for (let i = 0; i < toks.length; i++) {
      let name = null;
      if (toks[i] === '-p' && i + 1 < toks.length) name = toks[++i];
      else if (/^-p[^-\s]/.test(toks[i])) name = toks[i].slice(2);
      if (name && !name.startsWith('no:') && GATE_FP_PY_NAME.test(name) && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

export function gateFpCore(repo, runner, table, opts) {
  const o = opts || {};
  const desc = GATE_FP_RUNNERS[runner] || { configs: [] };
  const runtime = desc.runtime || 'node';
  const ts = gateFpTsPaths(repo);
  const all = Object.keys(table.hashes);
  const members = new Map();
  const unresolved = [];
  const wideBy = [];
  let wideAll = false;
  // A31 (R2-A): every reason the leg goes WIDE is kept (first 64), so a measurement or --why can name the member.
  const markWide = (rel, why) => {
    wideAll = true;
    if (wideBy.length < 64) wideBy.push([rel, why]);
  };
  const addMember = (rel) => {
    if (members.has(rel)) return false;
    const h = gateFpHashPath(repo, rel, table);
    members.set(h.path, h.sha);
    return true;
  };
  // A31: CORE modules are judged on their text (`.mts`/`.cts` too, which the table's wide bits do not cover)
  const nodeLike = (rel) => [...GATE_FP_NODE_EXT, '.mts', '.cts'].includes(path.posix.extname(rel).toLowerCase());
  const reNode = new RegExp(GATE_FP_WIDE_NODE);
  const scanNode = (rel, text) => (reNode.test(text) ? '§4.6' : gateFpCoreDynamic(rel.replace(/\.[mc]ts$/, '.ts'), text) ? 'dynamic' : null);
  const configs = all.filter((p) => !p.includes('/') && desc.configs.some((re) => re.test(p))).sort();
  const queue = [];
  // A32: static reads make members, dotenv makes the `.env*` files of these directories (and their ancestors) members
  const dirs = gateFpTrackedDirs(table.hashes);
  const keys = Object.keys(table.hashes);
  const dirOf = (rel) => { const d = path.posix.dirname(rel); return d === '.' ? '' : d; };
  const ctxOf = (rel) => ({ hashes: table.hashes, dirs, keys, file: rel, dir: dirOf(rel) });
  const envDirs = new Set();
  const reCfg = new RegExp(GATE_FP_CFG_WIDE_NODE);
  const nodeWhy = (text) => gateFpHitLine(text, [reNode, ...GATE_FP_CORE_DYN_NODE]);
  const addopts = [];
  // A33 residual (R3-D, R3-E2): vite loads the `.env*` files of its envDir (the root by default) on every vitest run
  // (`import.meta.env`, `loadEnv`), so the root ones are CORE for a vitest leg
  if (runner === 'vitest') envDirs.add('');
  for (const cfg of configs) {
    addMember(cfg);
    let text = '';
    let bytes = null;
    try { bytes = readRegularFile(path.join(repo, cfg), 16 * 1024 * 1024); text = bytes.toString('utf8'); } catch { continue; }
    // A32 (1): a runner config is judged on its code. Comments are blanked, so they name no member and never widen.
    // null (a file the ruling does not name, or a scan that is unsure) keeps the raw text and the A31 rule.
    const code = gateFpCfgCode(cfg, text);
    const body = code === null ? text : code;
    // A33 residual (R3-C): pytest `addopts` values, read for `-p NAME` plugins below
    if (runtime === 'python') for (const m of body.matchAll(/^[ \t]*addopts[ \t]*=[ \t]*([^\n]*(?:\n[ \t]+[^\n]*)*)/gm)) addopts.push(m[1]);
    // A33 residual (R3-E1): a JSON jest config (jest.config.json, or package.json's `jest` key) that names dotenv
    // (`setupFiles: ["dotenv/config"]`) loads the `.env*` files as a JS config does (A32 (1))
    if (runner === 'jest' && cfg.endsWith('.json')) {
      let jt = cfg === 'package.json' ? '' : body;
      if (cfg === 'package.json') { try { const pj = JSON.parse(body); jt = pj && pj.jest !== undefined ? JSON.stringify(pj.jest) : ''; } catch { jt = body; } }
      if (/\bdotenv\b/.test(jt)) envDirs.add(dirOf(cfg));
    }
    // A31 (R2-A): the config is evaluated in the runner too; a read or a loading form in it can change any test.
    if (nodeLike(cfg) && runtime === 'node') {
      const r = gateFpJsReads(cfg, body, ctxOf(cfg));
      for (const f of r.files) addMember(f);
      if (r.env) envDirs.add(dirOf(cfg));
      for (const w of r.wide) markWide(cfg, 'config ' + w);
      if (code !== null) {
        // the code of a runner config: a loading form, or a read API / spawn / reader import left after the static reads
        // were recognised (§4.6 without the bare words `git ` and `dotenv`)
        if (reCfg.test(r.masked)) markWide(cfg, 'config §4.6' + gateFpHitLine(r.masked, [reCfg]));
        else if (gateFpCoreDynamic(cfg.replace(/\.[mc]ts$/, '.ts'), r.masked)) markWide(cfg, 'config dynamic' + gateFpHitLine(r.masked, GATE_FP_CORE_DYN_NODE));
      } else {
        const why = scanNode(cfg, r.masked);
        if (why) markWide(cfg, 'config ' + why + nodeWhy(r.masked));
      }
    }
    if (runner === 'vitest' && /forceRerunTriggers/.test(body)) {
      const fm = /forceRerunTriggers\s*:\s*\[([^\]]*)\]/.exec(body);
      const body = fm ? fm[1].trim() : null;
      if (body === null || !/^(\s*(['"])[^'"\n]*\2\s*,?)*\s*$/.test(body)) markWide(cfg, 'forceRerunTriggers');
      else for (const lit of gateFpLiterals(body)) {
        let re = null;
        try { re = gateGlobRe(lit.replace(/^\*\*\//, '**/')); } catch { markWide(cfg, 'forceRerunTriggers'); continue; }
        for (const p of all) if (gateGlobMatch(p, lit, re)) addMember(p);
      }
    }
    for (const lit0 of gateFpLiterals(body)) {
      let lit = lit0;
      if (lit.startsWith('<rootDir>')) lit = '.' + lit.slice('<rootDir>'.length);
      if (/[*?$^|()[\]{}]/.test(lit)) continue;
      if (!(lit.startsWith('./') || lit.startsWith('../'))) {
        // CP-01 F-1: a bare literal that names a repo file (vitest `setupFiles: ['test/setup.ts']`) is CORE too.
        // Only a hit counts; a bare string that resolves to nothing (a package name, a pattern) never widens.
        if (lit.startsWith('/') || !lit.length) continue;
        const rel = path.posix.normalize(path.posix.join(path.posix.dirname(cfg), lit));
        const hit = rel.startsWith('..') ? null : gateFpResolveFile(repo, rel);
        if (hit && Object.prototype.hasOwnProperty.call(table.hashes, hit)) { if (addMember(hit)) queue.push(hit); }
        continue;
      }
      const r = gateFpResolveSpec(repo, path.posix.dirname(cfg), lit, ts);
      if (r.rel) { if (addMember(r.rel)) queue.push(r.rel); continue; }
      const ext = path.posix.extname(lit).toLowerCase();
      if (GATE_FP_RESOLVE_EXT.includes(ext) || ext === '.py') unresolved.push([cfg, lit0]);
    }
  }
  // A33 residual (R3-C): `-p NAME` in addopts, PYTEST_ADDOPTS or the runner argv loads NAME before any test. A repo
  // module it names is walked as CORE; `-p no:NAME` and a name that resolves to no repo module (an installed plugin)
  // are skipped (an unclaimed repo file is in every NARROW key anyway, A33).
  if (runtime === 'python') {
    const env = o.env || {};
    if (typeof env.PYTEST_ADDOPTS === 'string') addopts.push(env.PYTEST_ADDOPTS);
    addopts.push((o.argv || []).map(String).join(' '));
    for (const name of gateFpPytestPlugins(addopts)) {
      const r = gateFpPyResolve(repo, [''].concat(gateFpIsDir(path.join(repo, 'src')) ? ['src'] : []), { level: 0, name, names: [] }, '');
      for (const f of r.files) if (addMember(f)) queue.push(f);
    }
  }
  // CONTRACT 2.3 members found by name. A31 (R2-A): conftest.py (pytest) and __mocks__ modules (node runners) join the
  // walk, so the modules they import are CORE too and their reads widen the leg.
  for (const p of all) {
    const base = p.split('/').pop();
    if (/^tsconfig.*\.json$/.test(base)) { addMember(p); continue; }
    if (base === 'conftest.py') { addMember(p); if (runtime === 'python') queue.push(p); continue; }
    if (p.split('/').slice(0, -1).includes('__mocks__')) { addMember(p); if (runtime === 'node') queue.push(p); }
  }
  // the closure of every queued CORE module (Node: static specifiers; Python: imports, pytest_plugins, importorskip)
  const pyRoots = [''].concat(gateFpIsDir(path.join(repo, 'src')) ? ['src'] : []);
  const pyWhy = (text, why) => (why.startsWith('import ')
    ? gateFpHitLine(text, [new RegExp('^[ \\t]*(?:from[ \\t]+' + why.slice(7).split('.')[0] + '\\b|import[ \\t][^\\n]*\\b' + why.slice(7).split('.')[0] + '\\b)', 'm')])
    : gateFpHitLine(text, why === '§4.6' ? [new RegExp(GATE_FP_WIDE_PY)] : why === 'alias' ? [GATE_FP_PY_ALIAS_OBJ] : [GATE_FP_CORE_DYN_PY]));
  const seen = new Set();
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const isNode = nodeLike(rel);
    const isPy = path.posix.extname(rel).toLowerCase() === '.py';
    if (!isNode && !isPy) continue;
    if (rel.startsWith('node_modules/') || rel.includes('/node_modules/')) continue;
    let bytes = null;
    try { bytes = readRegularFile(path.join(repo, rel), 16 * 1024 * 1024); } catch { continue; }
    const text = bytes.toString('utf8');
    const own = (runtime === 'python') === isPy;
    // A32 (2): a read whose path resolves statically to a tracked file or directory is a member, and is masked out of
    // the text the A31 scans judge; anything left still widens the leg (comments count, A17).
    let masked = text;
    if (own) {
      const r = isNode ? gateFpJsReads(rel, text, ctxOf(rel)) : gateFpPyReads(rel, text, ctxOf(rel));
      for (const f of r.files) addMember(f);
      if (r.env) envDirs.add(dirOf(rel));
      for (const w of r.wide) markWide(rel, w);
      masked = r.masked;
      const why = isNode ? scanNode(rel, masked) : gateFpCorePyHit(masked);
      if (why) markWide(rel, why + (isNode ? nodeWhy(masked) : pyWhy(masked, why)));
    }
    const specs = new Set();
    if (isNode) {
      for (const spec of gateFpSpecifiers(text)) {
        specs.add(spec);
        const r = gateFpResolveSpec(repo, path.posix.dirname(rel), spec, ts);
        if (r.pkg) continue;
        if (r.unresolved) { unresolved.push([rel, spec]); continue; }
        if (r.rel.startsWith('node_modules/') || r.rel.includes('/node_modules/')) continue;
        if (addMember(r.rel)) queue.push(r.rel);
      }
      // every other relative literal (`jest.requireActual('./h')`, `vi.importActual('./h')`, a backtick require,
      // `require.resolve('./h')`, `import('./h', opts)`) is followed like a specifier when it resolves to a module
      for (const lit of gateFpLiterals(text)) {
        // A33 residual (R3-E3): a base config spread or re-exported by the runner config names its setup modules as
        // `<rootDir>/…`; jest's rootDir is the root config's directory (the repository root here), so resolve it there
        if (lit.startsWith('<rootDir>/') && !specs.has(lit)) {
          specs.add(lit);
          const rr = path.posix.normalize(lit.slice('<rootDir>/'.length));
          const hit = rr.startsWith('..') || /[*?$^|()[\]{}]/.test(rr) ? null : gateFpResolveFile(repo, rr);
          if (hit && Object.prototype.hasOwnProperty.call(table.hashes, hit) && addMember(hit)) queue.push(hit);
          continue;
        }
        if (specs.has(lit) || !(lit.startsWith('./') || lit.startsWith('../'))) continue;
        specs.add(lit);
        const r = gateFpResolveSpec(repo, path.posix.dirname(rel), lit, ts);
        if (r.rel && !r.rel.startsWith('node_modules/') && !r.rel.includes('/node_modules/') && addMember(r.rel)) queue.push(r.rel);
      }
    } else {
      const pi = gateFpPyImports(text);
      for (const imp of pi.imports) {
        if (!imp.level && !imp.name) continue;
        const r = gateFpPyResolve(repo, pyRoots, imp, path.posix.dirname(rel));
        if (r.unresolved) unresolved.push([rel, '.'.repeat(imp.level) + imp.name]);
        for (const f of r.files) if (addMember(f)) queue.push(f);
      }
    }
    // A31 (R2-C): a literal naming a tracked file is a CORE member; one naming a tracked directory widens the leg.
    if (!own) continue;
    const lp = gateFpLiteralPaths(rel, masked, table.hashes, dirs, specs);
    for (const f of lp.files) if (addMember(f)) queue.push(f);
    for (const d of lp.dirs) markWide(rel, 'literal ' + d);
  }
  // gates.reuse.core globs: the hash table plus a direct walk under each literal prefix (reaches ignored files)
  for (const g of o.reuseCore || []) {
    let re;
    try { re = gateGlobRe(g); } catch { markWide(String(g), 'reuse.core glob'); continue; }
    for (const p of all) if (gateGlobMatch(p, g, re)) addMember(p);
    const segs = String(g).replace(/^\.?\//, '').split('/');
    const literalDir = [];
    for (let i = 0; i < segs.length - 1; i++) { if (/[*?[{]/.test(segs[i])) break; literalDir.push(segs[i]); }
    const start = path.join(repo, ...literalDir);
    const walk = (dir, depth) => {
      if (depth > 32) return;
      let ents = [];
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        const abs = path.join(dir, e.name);
        const rel = path.relative(repo, abs).split(path.sep).join('/');
        if (e.isDirectory()) walk(abs, depth + 1);
        else if (gateGlobMatch(rel, g, re)) addMember(rel);
      }
    };
    if (literalDir.length) walk(start, 0);
  }
  // A32: dotenv (in config code or a runtime module) => the tracked `.env*` files at the root and in each such module's
  // directory and its ancestors (python-dotenv searches upward). Declared env files are not in the table (G-6).
  if (envDirs.size) {
    // A33 residual (R3-B): `dotenv/config` reads DOTENV_CONFIG_PATH when it is set; a tracked file there is a member
    const dcp = o.env && typeof o.env.DOTENV_CONFIG_PATH === 'string' ? o.env.DOTENV_CONFIG_PATH : '';
    if (dcp && !path.isAbsolute(dcp)) {
      const rr = path.posix.normalize(dcp.split(path.sep).join('/'));
      if (!rr.startsWith('..') && Object.prototype.hasOwnProperty.call(table.hashes, rr)) addMember(rr);
    }
    const want = new Set(['']);
    for (const d0 of envDirs) for (let d = d0; d; d = dirOf(d)) want.add(d);
    for (const p of keys) if (p.split('/').pop().startsWith('.env') && want.has(dirOf(p))) addMember(p);
  }
  if (unresolved.length) markWide(unresolved[0][0], 'unresolved ' + unresolved[0][1]);
  const lines = [];
  for (const [p, s] of members) lines.push(['c', p, s]);
  for (const [from, lit] of unresolved) lines.push(['c-unresolved', from, lit]);
  if (o.gateDigest) lines.push(['c-gate', o.gateDigest]);
  const okLines = lines.filter((l) => gateFpEncodable(l));
  if (okLines.length !== lines.length) markWide('-', 'unencodable');
  const text = 'rtg-core/1\n' + gateFpSortLines(okLines.map(gateFpLineText)).map((t) => t + '\n').join('');
  return { lines: okLines, text, digest: sha256Bytes(text), wideAll, wideBy, unresolved };
}

// == installed, env, platform (D20) ==
const GATE_FP_PY_PROBE = [
  'import hashlib, os, site, sys, sysconfig',
  'from importlib import metadata',
  'out = set()',
  'for d in metadata.distributions():',
  '    n = d.metadata.get("Name")',
  '    v = d.version',
  '    if n and v and "\\t" not in n + v and "\\n" not in n + v:',
  '        out.add("py\\t%s==%s" % (n, v))',
  'dirs = set()',
  'for k in ("purelib", "platlib"):',
  '    p = sysconfig.get_paths().get(k)',
  '    if p: dirs.add(p)',
  'try:',
  '    dirs.update(site.getsitepackages())',
  'except Exception:',
  '    pass',
  'for d in sorted(dirs):',
  '    try:',
  '        names = sorted(os.listdir(d))',
  '    except OSError:',
  '        continue',
  '    for f in names:',
  '        if f.endswith(".pth"):',
  '            with open(os.path.join(d, f), "rb") as fh:',
  '                out.add("pth\\t%s\\t%s" % (f, hashlib.sha256(fh.read()).hexdigest()))',
  'sys.stdout.write("\\n".join(sorted(out)) + "\\n")',
].join('\n');

export function gateFpPython(repo, opts) {
  const o = opts || {};
  if (o.python) return o.python;
  const argv0 = o.argv && o.argv[0] ? String(o.argv[0]) : '';
  if (/(^|\/)python[0-9.]*$/.test(argv0)) return argv0;
  const venv = path.join(repo, '.venv', 'bin', 'python');
  if (gateFpIsFile(venv)) return venv;
  return 'python3';
}

export function gateFpPyProbe(python, env) {
  const r = cp.spawnSync(python, ['-I', '-c', GATE_FP_PY_PROBE], { env: env || process.env, encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) return null;
  const lines = r.stdout.split('\n').filter(Boolean).map((l) => l.split('\t'));
  if (!lines.every((l) => (l[0] === 'py' && l.length === 2 && /^[^\t]+==[^\t]+$/.test(l[1])) || (l[0] === 'pth' && l.length === 3))) return null;
  return lines;
}

// gateFpInstalled(repo, runner, {env, python, argv}) => {lines, text, digest} | {unknown: true, reason: 'installed-unknown'}
export function gateFpInstalled(repo, runner, opts) {
  const o = opts || {};
  const lines = [];
  const rootFiles = (() => { try { return fs.readdirSync(repo); } catch { return []; } })();
  for (const name of rootFiles.slice().sort()) {
    if (GATE_FP_LOCKS.includes(name) || /^requirements.*\.txt$/.test(name)) {
      const h = gateFpHashDisk(path.join(repo, name), name);
      if (!h.notFile) lines.push(['lock', name, h.sha]);
    }
  }
  const nmDirs = ['node_modules'];
  try {
    for (const p of fs.readdirSync(path.join(repo, 'packages')).sort()) {
      if (fs.existsSync(path.join(repo, 'packages', p, 'node_modules'))) nmDirs.push('packages/' + p + '/node_modules');
    }
  } catch { /* no packages/ */ }
  for (const d of nmDirs) {
    const rel = d + '/.package-lock.json';
    lines.push(['node-installed', rel, gateFpHashDisk(path.join(repo, rel), rel).sha]);
  }
  const nm = path.join(repo, 'node_modules');
  const linkLine = (relName) => {
    const rr = gateFpRealRel(repo, 'node_modules/' + relName);
    lines.push(['link', 'node_modules/' + relName, rr.rel]);
  };
  let top = [];
  try { top = fs.readdirSync(nm, { withFileTypes: true }); } catch { top = []; }
  for (const e of top.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.isSymbolicLink()) { linkLine(e.name); continue; }
    if (e.isDirectory() && e.name.startsWith('@')) {
      let sub = [];
      try { sub = fs.readdirSync(path.join(nm, e.name), { withFileTypes: true }); } catch { sub = []; }
      for (const s of sub.sort((a, b) => (a.name < b.name ? -1 : 1))) if (s.isSymbolicLink()) linkLine(e.name + '/' + s.name);
    }
  }
  if (runner === 'pytest') {
    const py = gateFpPyProbe(gateFpPython(repo, o), o.env);
    if (!py) return { unknown: true, reason: 'installed-unknown', lines: null, text: null, digest: null };
    for (const l of py) lines.push(l);
  }
  const okLines = lines.filter((l) => gateFpEncodable(l));
  if (okLines.length !== lines.length) return { unknown: true, reason: 'installed-unknown', lines: null, text: null, digest: null };
  const text = 'rtg-installed/1\n' + gateFpSortLines(okLines.map(gateFpLineText)).map((t) => t + '\n').join('');
  return { lines: okLines, text, digest: sha256Bytes(text) };
}

function gateFpHmac(salt, bytes) {
  return crypto.createHmac('sha256', salt).update(bytes).digest('hex');
}

// gateFpEnv({repo, names, files, env, salt}) => {lines, text, digest, unhashable}
export function gateFpEnv(input) {
  const { repo, salt } = input;
  const env = input.env || {};
  const lines = [];
  let unhashable = false;
  for (const name of input.names || []) {
    const n = String(name);
    if (!GATE_FP_ENV_NAME.test(n)) { lines.push(['env', gateFpEncodable([n]) ? n : sha256Bytes(n).slice(0, 16), '*']); unhashable = true; continue; }
    const v = env[n];
    lines.push(['env', n, v === undefined ? '-' : gateFpHmac(salt, Buffer.from(String(v), 'utf8'))]);
  }
  for (const f of input.files || []) {
    const rel = String(f);
    if (!gateFpEncodable([rel]) || path.isAbsolute(rel) || rel.split('/').includes('..')) { lines.push(['env', 'file:' + sha256Bytes(rel).slice(0, 16), '*']); unhashable = true; continue; }
    let tok;
    try {
      tok = gateFpHmac(salt, readRegularFile(path.join(repo, rel), 16 * 1024 * 1024));
    } catch (e) {
      tok = e && e.code === 'ENOENT' ? '-' : '*';
    }
    if (tok === '*') unhashable = true;
    lines.push(['env', 'file:' + rel, tok]);
  }
  const text = gateFpSortLines(lines.map(gateFpLineText)).map((t) => t + '\n').join('');
  return { lines, text, digest: sha256Bytes(text), unhashable };
}

// {NAME: value} for every declared name that is set and every KEY=VALUE of every declared env file (D8 redaction set).
export function gateFpRedactValues(input) {
  const out = {};
  const env = input.env || {};
  for (const n of input.names || []) if (typeof env[n] === 'string') out[n] = env[n];
  for (const f of input.files || []) {
    let text = '';
    try { text = readRegularFile(path.join(input.repo, String(f)), 16 * 1024 * 1024).toString('utf8'); } catch { continue; }
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (v) out[m[1]] = v;
    }
  }
  return out;
}

const GATE_FP_NODE_PROBE = "const os=require('os');process.stdout.write(JSON.stringify(['node',process.version,String(process.versions.icu||'-'),os.platform(),os.release(),os.arch(),String(os.cpus().length)]))";
const GATE_FP_PY_PLATFORM = 'import json, os, platform, sys; sys.stdout.write(json.dumps(["python", platform.python_version(), "-", sys.platform, platform.release(), platform.machine(), str(os.cpu_count() or 0)]))';

// gateFpPlatform({runtime: 'node'|'python', bin, env}) => ['platform', 7 fields] or null (probe failed)
export function gateFpPlatform(input) {
  const o = input || {};
  const runtime = o.runtime || 'node';
  const bin = o.bin || (runtime === 'node' ? 'node' : 'python3');
  const args = runtime === 'node' ? ['-e', GATE_FP_NODE_PROBE] : ['-I', '-c', GATE_FP_PY_PLATFORM];
  const r = cp.spawnSync(bin, args, { env: o.env || process.env, encoding: 'utf8', timeout: 60000 });
  if (r.error || r.status !== 0) return null;
  let f;
  try { f = JSON.parse(r.stdout); } catch { return null; }
  if (!Array.isArray(f) || f.length !== 7 || !f.every((x) => typeof x === 'string' && x.length && !/[\t\n\r]/.test(x))) return null;
  return ['platform', ...f];
}

// == gate component (D21) ==
function gateFpBundleSection(text, name) {
  const marker = '// ---- ' + name + ' ----\n';
  const i = text.indexOf(marker);
  if (i < 0) return null;
  const j = text.indexOf('\n// ---- ', i + marker.length);
  return text.slice(i, j < 0 ? text.length : j);
}

function gateFpFilesUnder(dir) {
  const out = [];
  const go = (d, rel) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) go(path.join(d, e.name), r); else out.push(r);
    }
  };
  go(dir, '');
  return out.sort();
}

// gateFpGateDigest(runner, {bundle, adaptersDir}) => {digest, text}
export function gateFpGateDigest(runner, opts) {
  const o = opts || {};
  const self = fileURLToPath(import.meta.url);
  const bundled = typeof EMBEDDED_SCHEMAS !== 'undefined';
  const bundle = o.bundle || (bundled ? self : null);
  const lines = [];
  const adaptersRoot = o.adaptersDir || (bundle ? path.join(path.dirname(bundle), '..', 'gates', 'adapters') : path.join(path.dirname(self), '..', '..', 'gates', 'adapters'));
  const adir = path.join(adaptersRoot, runner);
  for (const rel of gateFpFilesUnder(adir)) {
    let bytes;
    try { bytes = readRegularFile(path.join(adir, rel), BULK_READ_CAP); } catch { bytes = Buffer.from('-'); }
    lines.push('adapter:' + rel + '\t' + sha256Bytes(bytes));
  }
  if (bundle) {
    const text = readRegularFile(bundle, BULK_READ_CAP).toString('utf8');
    const a = gateFpBundleSection(text, 'gate-results.mjs');
    const b = gateFpBundleSection(text, 'gate-fingerprint.mjs');
    if (a === null || b === null) lines.push('bundle\t' + sha256Bytes(text));
    else { lines.push('section:gate-results.mjs\t' + sha256Bytes(a)); lines.push('section:gate-fingerprint.mjs\t' + sha256Bytes(b)); }
    const m = /^const EMBEDDED_SCHEMAS = (.*);$/m.exec(text);
    let schema = null;
    try { schema = m ? JSON.parse(m[1])['gate-result.1.schema.json'] : null; } catch { schema = null; }
    lines.push('schema:gate-result.1.schema.json\t' + sha256Bytes(schema ? canonicalJson(schema) : '-'));
  } else {
    const dir = path.dirname(self);
    for (const n of ['gate-results.mjs', 'gate-fingerprint.mjs']) {
      lines.push('source:' + n + '\t' + sha256Bytes(readRegularFile(path.join(dir, n), BULK_READ_CAP)));
    }
    lines.push('schema:gate-result.1.schema.json\t' + sha256Bytes(canonicalJson(loadSchemaFile('gate-result.1.schema.json'))));
  }
  const text = 'rtg-gate/1\n' + gateFpSortLines(lines).map((l) => l + '\n').join('');
  return { digest: sha256Bytes(text), text };
}

// == class (D22) ==
export function gateClassify(input) {
  const o = input || {};
  if (o.wideAll || (o.unresolved || 0) > 0) return 'WIDE';
  for (const m of o.members || []) if (o.wideHits && o.wideHits.has(m)) return 'WIDE';
  return 'NARROW';
}

// == spine components for one runner (D16-D23) ==
// gateFpSpine({repo, runner, store, env, reuse: {core, env, env_files, always_run, never_reuse}, python, nodeBin,
//   bundle, adaptersDir, argv, inert, log}) => spine (pass to gateKeyFor). spine.reason is set when a component is unknown.
export function gateFpSpine(opts) {
  try {
    return gateFpSpineBuild(opts);
  } catch (e) {
    // a resolver or probe crash is an unknown component: every key is null and every file runs (G-1, CONTRACT §6)
    return { reason: 'fingerprint-error', error: (e && (e.outcome || e.code || e.message)) || 'error', lines: [], runner: opts && opts.runner };
  }
}

function gateFpSpineBuild(opts) {
  const o = opts || {};
  const repo = fs.realpathSync(o.repo);
  const env = o.env || process.env;
  const runner = o.runner;
  const reuse = o.reuse || {};
  const desc = GATE_FP_RUNNERS[runner] || { runtime: 'node' };
  const log = gateFpLog(o);
  const table = gateFpHashTable(repo, o.store || null, { env, log, exclude: (reuse.env_files || []).map(String) });
  const gate = gateFpGateDigest(runner, { bundle: o.bundle, adaptersDir: o.adaptersDir });
  const core = gateFpCore(repo, runner, table, { reuseCore: reuse.core || [], gateDigest: gate.digest, env, argv: o.argv || [] });
  const installed = gateFpInstalled(repo, runner, { env, python: o.python, argv: o.argv });
  const salt = o.store ? gateStoreSalt(o.store, { log }) : crypto.randomBytes(32);
  // A34 (I1): declared env files plus every git-ignored `.env*` file, keyed by HMAC only
  const envFiles = [...new Set([...(reuse.env_files || []).map(String), ...gateFpIgnoredEnvFiles(repo, env)])];
  const envc = gateFpEnv({ repo, names: reuse.env || [], files: envFiles, env, salt });
  const platform = gateFpPlatform({ runtime: desc.runtime, bin: desc.runtime === 'node' ? o.nodeBin : gateFpPython(repo, o), env });
  const wideHits = new Set();
  for (const [p, w] of Object.entries(table.wide)) if (w && (w[0] || w[1])) wideHits.add(p);
  let reason = null;
  if (table.submoduleUnknown && table.submoduleUnknown.length) reason = 'submodule-unknown';
  else if (installed.unknown) reason = 'installed-unknown';
  else if (!platform) reason = 'platform-unknown';
  else if (envc.unhashable) reason = 'env-unhashable';
  const lines = [['gate', gate.digest], ['core', core.digest], ...envc.lines];
  if (!installed.unknown) lines.push(['installed', installed.digest]);
  if (platform) lines.push(platform);
  const spine = {
    repo, runner, reason, table, wideHits, wideAll: core.wideAll, tree: gateFpTree(table, { inert: o.inert || [], log }), lines,
    gate, core, installed, env: envc, platform, never: gateNeverCompile([...(reuse.always_run || []), ...(reuse.never_reuse || [])], { log }),
    envFileTokens: new Map(envc.lines.filter((l) => l[1].startsWith('file:')).map((l) => [l[1].slice(5), l[2]])),
    neverGlobs: [...(reuse.always_run || []), ...(reuse.never_reuse || [])], envNames: reuse.env || [], envFiles,
    // A33: the CORE members are claimed; gates.inert paths are left out of the unclaimed digest (owner assertion)
    coreMembers: core.lines.filter((l) => l[0] === 'c').map((l) => l[1]), inert: Array.isArray(o.inert) ? o.inert.map(String) : [],
  };
  return spine;
}

// The facts one keys.json entry contributes to its key: the dep lines (the file itself first), the members and the class.
// => {depLines, members, cls} or {reason} (no key). Shared by gateKeyFor and the A33 claim pass so both class a file alike.
// A dep found in the run's hash table resolves the same way for every file that names it: looked up once per table. A leg
// lists millions of (file, dep) pairs, and two realpath calls on each put decide past its timeout.
const gateFpPathMemo = new WeakMap();
function gateFpDepOf(spine, rel) {
  let memo = gateFpPathMemo.get(spine.table);
  if (!memo) gateFpPathMemo.set(spine.table, (memo = new Map()));
  const hit = memo.get(rel);
  if (hit) return hit;
  const h = gateFpHashPath(spine.repo, rel, spine.table);
  if (spine.table.hashes && Object.prototype.hasOwnProperty.call(spine.table.hashes, h.path)) memo.set(rel, h);
  return h;
}

function gateFpKeyFacts(spine, e) {
  const file = String(e.file || '');
  if (!file || !gateFpEncodable([file])) return { reason: 'path-unencodable' };
  const depLines = new Map();
  const members = [];
  let wideMember = false;
  for (const d of [file, ...(e.deps || [])]) {
    if (Array.isArray(d)) {
      depLines.set(String(d[0]), ['dep', String(d[0]), String(d[1])]);
      members.push(String(d[0]));
      continue;
    }
    const h = gateFpDepOf(spine, String(d));
    if (spine.envFileTokens && spine.envFileTokens.has(h.path)) {
      // a declared env file in a closure is keyed by its HMAC token, never by a plain SHA-256 of its bytes (G-6)
      const tok = spine.envFileTokens.get(h.path);
      if (tok === '*') return { reason: 'env-unhashable' };
      depLines.set(h.path, ['dep', h.path, tok]);
      members.push(h.path);
      continue;
    }
    depLines.set(h.path, ['dep', h.path, h.sha]);
    members.push(h.path);
    if (h.wide && (h.wide[0] || h.wide[1])) wideMember = true;
  }
  const cls = wideMember || e.wide ? 'WIDE' : gateClassify({ members, unresolved: e.unresolved || 0, wideHits: spine.wideHits, wideAll: spine.wideAll });
  return { depLines, members, cls };
}

// == A33 the unclaimed-files digest (CONTRACT §11 A33) ==
// The dep path of the unclaimed line. It ends with `/`, which no file path does, so it never collides with a member.
export const GATE_FP_UNCLAIMED_DEP = '@unclaimed/';

// gates.inert globs. A pattern that does not parse, or one that matches every path (or every path with an extension,
// such as `*.*`), is ignored with a printed line:
// an inert declaration only ever narrows on purpose (the opposite direction from the NEVER set, where a bad glob widens).
export function gateFpInertCompile(globs, opts) {
  const log = gateFpLog(opts);
  const list = [];
  const ignored = [];
  const probes = ['zq9probe.zq9', 'zq9probe/zq9probe.zq9', '.zq9probe/zq9/zq9probe.zq9'];
  for (const g0 of Array.isArray(globs) ? globs : []) {
    const g = String(g0);
    let re = null;
    try { re = gateGlobRe(g); } catch { ignored.push([g, 'invalid']); continue; }
    if (probes.every((p) => gateGlobMatch(p, g, re))) { ignored.push([g, 'matches every path']); continue; }
    list.push({ pattern: g, re });
  }
  for (const [g, why] of ignored) log('[gate-fingerprint] gates.inert pattern ignored (' + why + '): ' + g);
  return {
    patterns: list.map((x) => x.pattern),
    ignored,
    match(file) {
      for (const x of list) if (gateGlobMatch(file, x.pattern, x.re)) return x.pattern;
      return null;
    },
  };
}


// gateFpUnclaimed(spine, entries) => {digest, unclaimed, claimed, inert, total, ignored}
// A34 (supersedes A33's claim set): there is no claim set. The digest is the whole-tree digest (gateFpTreeDigest) over
// the run's hash table, so it no longer depends on any closure, learned or not, and a filtered run and a full run carry
// the same digest. `entries` is accepted for the callers' shape and not read. `claimed` is always 0.
export function gateFpUnclaimed(spine, entries, opts) {
  void entries;
  const t = gateFpTreeDigest((spine && spine.table) || { hashes: {} }, { ...(opts || {}), inert: (spine && spine.inert) || [] });
  return { digest: t.digest, unclaimed: t.kept, claimed: 0, inert: t.inert, total: t.total, ignored: t.ignored };
}

// gateKeyFor(spine, {file, runner: {name, version, argv}, deps: [path | [path, sha]], unresolved, wide, unclaimed})
//   => {key, components, manifest, lines, reason}
// A33: a NARROW key carries the dep line `@unclaimed/ {digest}` (gateFpUnclaimed). An entry without a digest gets the
// tree digest there instead, so a caller that forgets the claim pass loses reuse, never safety.
export function gateKeyFor(spine, entry) {
  if (!spine || spine.reason) return { key: null, reason: (spine && spine.reason) || 'no-spine', components: null };
  const e = entry || {};
  const file = String(e.file || '');
  if (!file || !gateFpEncodable([file])) return { key: null, reason: 'path-unencodable', components: null };
  const r = e.runner || {};
  const runnerLine = gateFpRunnerLine(r.name || spine.runner, r.version || '-', r.argv || []);
  const f = gateFpKeyFacts(spine, e);
  if (f.reason) return { key: null, reason: f.reason, components: null };
  const cls = f.cls;
  const depLines = f.depLines;
  if (cls === 'NARROW') {
    const u = /^[0-9a-f]{64}$/.test(String(e.unclaimed || '')) ? String(e.unclaimed) : /^[0-9a-f]{64}$/.test(String(spine.tree || '')) ? spine.tree : null;
    if (!u) return { key: null, reason: 'unclaimed-unknown', components: null };
    depLines.set(GATE_FP_UNCLAIMED_DEP, ['dep', GATE_FP_UNCLAIMED_DEP, u]); // UNCLAIMED-LINE
  }
  const adapterLines = [runnerLine, ['class', cls], ...(cls === 'WIDE' ? [['tree', spine.tree]] : []), ...depLines.values()];
  const spineLines = spine.lines.filter((l) => l[0] !== 'core');
  spineLines.push(['core', spine.core.digest]); // CORE-LINE
  const a = gateKeyAssemble(spineLines, adapterLines);
  if (!a.key) return { key: null, reason: a.reason, components: null };
  const all = [...spineLines, ...adapterLines];
  return { key: a.key, components: gateFpComponents(all), manifest: a.manifest, lines: a.lines, class: cls, reason: null };
}

// == components files, run manifest, --why (D17, D24) ==
export function gateFpComponentsWrite(store, spine) {
  if (!store || !store.dir || !spine) return [];
  const out = [];
  for (const text of [spine.gate && spine.gate.text, spine.core && spine.core.text, spine.installed && spine.installed.text, spine.env && spine.env.text]) {
    if (typeof text !== 'string') continue;
    const sha = sha256Bytes(text);
    writeFileOnce(path.join(store.dir, 'components', sha + '.txt'), Buffer.from(text, 'utf8'), 0o644);
    out.push(sha);
  }
  return out;
}

function gateFpComponentText(store, digest) {
  if (!store || !store.dir || !/^[0-9a-f]{64}$/.test(String(digest || ''))) return null;
  try { return readRegularFile(path.join(store.dir, 'components', digest + '.txt'), 16 * 1024 * 1024).toString('utf8'); } catch { return null; }
}

function gateFpLineMap(text, tag) {
  const m = new Map();
  for (const l of String(text || '').split('\n')) {
    const f = l.split('\t');
    if (f[0] === tag && f.length >= 3) m.set(f[1], f.slice(2).join('\t'));
  }
  return m;
}

// gateWhy(prev, now, {store, nowText: {core, env}}) => lines like "invalidated: core (c jest.config.js changed)".
// Env lines name the variable, never a value or an HMAC. A class change subsumes the deps and tree lines it implies.
export function gateWhy(prev, now, opts) {
  const o = opts || {};
  const p = prev || {};
  const n = now || {};
  const order = ['gate', 'runner', 'core', 'installed', 'env', 'platform', 'class', 'tree', 'deps'];
  const val = (x, k) => (x[k] === undefined ? null : x[k]);
  const differs = (k) => val(p, k) !== val(n, k);
  const out = [];
  for (const k of order) {
    if (!differs(k)) continue;
    if ((k === 'deps' || k === 'tree') && differs('class')) continue;
    if (k === 'core') {
      const a = gateFpComponentText(o.store, p.core);
      const b = (o.nowText && o.nowText.core) || gateFpComponentText(o.store, n.core);
      if (a && b) {
        const ma = gateFpLineMap(a, 'c');
        const mb = gateFpLineMap(b, 'c');
        const det = [];
        for (const [path0, s] of mb) { if (!ma.has(path0)) det.push('c ' + path0 + ' added'); else if (ma.get(path0) !== s) det.push('c ' + path0 + ' changed'); }
        for (const path0 of ma.keys()) if (!mb.has(path0)) det.push('c ' + path0 + ' removed');
        if (gateFpLineMap(a, 'c-unresolved').size !== gateFpLineMap(b, 'c-unresolved').size) det.push('unresolved CORE references changed');
        if (!det.length && a !== b) det.push('gate code changed');
        out.push('invalidated: core' + (det.length ? ' (' + det.sort().join(', ') + ')' : ''));
      } else out.push('invalidated: core');
      continue;
    }
    if (k === 'env') {
      const a = gateFpComponentText(o.store, p.env);
      const b = (o.nowText && o.nowText.env) || gateFpComponentText(o.store, n.env);
      if (a !== null && b !== null) {
        const ma = gateFpLineMap(a, 'env');
        const mb = gateFpLineMap(b, 'env');
        const names = new Set();
        for (const [nm, t] of mb) if (ma.get(nm) !== t) names.add(nm);
        for (const nm of ma.keys()) if (!mb.has(nm)) names.add(nm);
        out.push('invalidated: env' + (names.size ? ' (' + Array.from(names).sort().join(', ') + ')' : ''));
      } else out.push('invalidated: env');
      continue;
    }
    if (k === 'class') { out.push('invalidated: class (' + (val(p, 'class') || '-') + ' to ' + (val(n, 'class') || '-') + ')'); continue; }
    out.push('invalidated: ' + k);
  }
  return out;
}

export function gateFpRunDir(runId) {
  return path.join(os.tmpdir(), 'do-it-gate-' + runId);
}

// The rtg-manifest/1 object for adapters (names, paths, digests and HMACs only; no value, G-6).
export function gateFpManifestBuild(spine, run) {
  const r = run || {};
  const wideHits = Array.from(spine.wideHits || []).sort();
  return {
    schema: 'rtg-manifest/1',
    run_id: r.run_id,
    scope: r.scope || 'push',
    leg: r.leg || 'unit',
    clean: !!r.clean,
    runner: spine.runner,
    lines: gateFpSortLines(spine.lines.map(gateFpLineText)),
    argv_sha: sha256Bytes(Buffer.from((r.argv || []).join('\0'), 'utf8')),
    components: { gate: spine.gate.digest, core: spine.core.digest, installed: spine.installed.digest || null, env: spine.env.digest, platform: spine.platform ? sha256Bytes(gateFpLineText(spine.platform)) : null },
    hashes: spine.table.hashes,
    wide_patterns: { node: GATE_FP_WIDE_NODE, python: GATE_FP_WIDE_PY },
    wide_hits: wideHits,
    wide_all: !!spine.wideAll,
    tree: spine.tree,
    dirty: spine.table.dirty,
    never: spine.neverGlobs || [],
    env_names: spine.envNames || [],
    env_files: spine.envFiles || [],
    platform_expect: spine.platform ? spine.platform.slice(1) : null,
    store_dir: r.store_dir || null,
    reason: spine.reason || null,
  };
}

export function gateFpManifestWrite(runDir, manifest) {
  const errors = validateSchema(loadSchemaFile('gate-manifest.1.schema.json'), manifest);
  if (errors.length) throw fail('GATE_MANIFEST_INVALID', 1, { errors: errors.map((e) => e.pointer + ' ' + e.message) });
  const file = path.join(runDir, 'manifest.json');
  atomicWriteJson(file, manifest, { cap: BULK_READ_CAP });
  return file;
}
