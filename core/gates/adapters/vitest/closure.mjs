// Forward closure of a vitest test module, read from the module graph the run actually used, and the closure sidecar
// (epic A3, PRD-3 D6, D10, D12, D25). The graph is vite's own (`moduleGraph.getModuleById(id).importedModules`, dynamic
// imports included, the same idea vitest's `related` machinery uses). The walk stops at node_modules. Anything the walk
// cannot see throws, and the reporter turns a throw into a never-reusable SKIPPED row (D12).
import fs from 'node:fs';
import path from 'node:path';
import * as common from './common.mjs';

const NM = path.sep + 'node_modules' + path.sep;

// Fail closed (G-7): a construct the graph cannot resolve to a static repo path makes the file WIDE (the tree digest is in
// its key, so any tracked edit reruns it). Aliased or indirect require, eval, new Function, createRequire, an import() or a
// vi.mock / vi.importActual argument that is not a plain literal, and every async or streaming fs read. Exempt (they load
// nothing): the `require.main === module` guard and a lint-rule name glued to a hyphen (`global-require`,
// `no-require-imports`), as in the jest scan. Comments and strings are not stripped (A17; the A22 `//`-line drop and
// prose exemption were withdrawn after CP-04: a regex line is not a JS line). The residual forms (A22): `vi` reached by
// brackets, destructured, aliased or passed around; `Module._load`; an import of `module`, `vm` or `worker_threads`.
// CP-04 (A29): any `\u` escape, `arguments`, a computed member of `module`/`require`/`vi`/`globalThis`/`global`/
// `process`/`window`/`self` (any key, through a TS cast, `!`, parentheses or a block comment), and those objects
// (not `process`) aliased or destructured.
const DYNAMIC_RES = [
  // a call is judged before the hyphen rule (as in jest): `-require(p)` is a call
  /\brequire\s*\(\s*(?!(['"`])[^'"`$\n]*\1\s*\))/,
  /(?<!-)\brequire\b(?!-)(?!\s*\()(?!\s*\.\s*resolve\s*\(\s*(['"])[^'"\n]+\1\s*[,)])(?!\s*\.\s*main\s*[!=]==?)/,
  /\bvi\s*\[/,
  /=\s*vi\b(?!\s*\.)/,
  /\bvi\s+as\b/,
  /\b_load\s*\(/,
  /(?:\brequire\s*\(|\bfrom|\bimport\s*\(?)\s*['"`](?:node:)?(?:module|vm|worker_threads)['"`]/,
  /\beval\s*\(/,
  /\bnew\s+Function\b|\bFunction\s*\(/,
  /\bcreateRequire\b/,
  /\bimport\s*\(\s*(?!(['"`])[^'"`$\n]*\1\s*\))/,
  /\bvi\s*\.\s*(?:mock|doMock|unmock|doUnmock|importActual|importMock|hoisted)\s*\(\s*(?!(['"`])[^'"`$\n]*\1|import\s*\(\s*(['"`])[^'"`$\n]*\2)/,
  /\b(?:readFile|readdir|opendir|createReadStream|readlink)\b|\bfs\s*\.\s*promises\b|['"](?:node:)?fs\/promises['"]/,
  /\\u[0-9a-fA-F{]/,
  /\barguments\b/,
  /\b(?:module|require|vi|globalThis|global|process|window|self)(?:\s|\/\*[\s\S]*?\*\/|!|\)|\b(?:as|satisfies)\s+[^)[\n]{1,80}\))*(?:\?\.\s*)?\[/,
  /(?<![=!<>])=\s*(?:module|globalThis|global|window|self)\b(?!\s*(?:\.|\?\.|\[))/,
  /\bmodule\s*\.\s*constructor\b|\bmainModule\b/,
  // CP-04 r2 (A31): a function's constructor used as Function, indirect or aliased eval (any `eval` word),
  // `process.getBuiltinModule(x)`, `process.binding(x)`, and a computed or aliased `import.meta`.
  /\.\s*constructor\s*\(|\)\s*\.\s*constructor\b/,
  /\beval\b/,
  /\bgetBuiltinModule\b/,
  /\bprocess\s*\.\s*_?(?:linkedB|b)inding\b/,
  /\bimport\s*\.\s*meta\s*(?:\?\.\s*)?\[|=\s*import\s*\.\s*meta\b(?!\s*\.)/,
];

// A31 (R2-B): `toMatchFileSnapshot` with a literal path names a closure member (resolved against the test file's
// directory, as vitest does); any other argument makes the file WIDE.
const FILE_SNAP_RE = /\btoMatchFileSnapshot\b/g;
const FILE_SNAP_LIT_RE = /\btoMatchFileSnapshot\s*\(\s*(['"`])([^'"`$\n]+)\1\s*[,)]/g;
// A31 (R2-B): a snapshot matcher names the module's `.snap` file (vitest's resolveSnapshotPath, else its default layout).
const SNAPSHOT_RE = /Snapshot/;

// The literal specifiers the graph already follows (never judged by the R2-C literal rule: `'./utils'` may name a
// directory with an index module).
const SPEC_RES = [
  /\bimport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"\n]+)['"]/g,
  /\bexport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+)?from\s+['"]([^'"\n]+)['"]/g,
  /\brequire\s*\(\s*['"`]([^'"`$\n]+)['"`]\s*\)/g,
  /\brequire\s*\.\s*resolve\s*\(\s*['"]([^'"\n]+)['"]\s*[,)]/g,
  /\bimport\s*\(\s*['"`]([^'"`$\n]+)['"`]\s*[,)]/g,
  /\bvi\s*\.\s*(?:mock|doMock|unmock|doUnmock|importActual|importMock)\s*\(\s*(?:import\s*\(\s*)?['"`]([^'"`$\n]+)['"`]/g,
];
export function specifiersOf(text) {
  const out = new Set();
  for (const re of SPEC_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) out.add(m[1]);
  }
  return out;
}

export function snapshotDefault(testPath) {
  return path.join(path.dirname(testPath), '__snapshots__', path.basename(testPath) + '.snap');
}

// `vi` handed to a call as a value. Judged with import/export name lists removed (`import { expect, vi, it }` is static).
const VI_ARG_RE = /[(,]\s*vi\s*(?:,|\)(?!\s*=>))/; // `(vi) =>` declares a parameter, it passes nothing
const NAME_LIST_RE = /\b(?:import|export)\s+(?:type\s+)?\{[^}]*\}/g;

export function dynamicHit(text) {
  const t = String(text || '');
  return DYNAMIC_RES.some((re) => re.test(t)) || VI_ARG_RE.test(t.replace(NAME_LIST_RE, ''));
}

// The module graph of the environment the module ran in (vitest 4: `viteEnvironment`; older shape: the ssr environment).
export function graphOf(testModule) {
  const env = testModule && testModule.viteEnvironment;
  if (env && env.moduleGraph) return env.moduleGraph;
  const vite = testModule && testModule.project && testModule.project.vite;
  const envs = vite && vite.environments;
  const e = envs && (envs.ssr || envs.client);
  if (e && e.moduleGraph) return e.moduleGraph;
  throw new Error('no module graph');
}

function fileOf(mod) {
  const raw = String((mod && (mod.file || mod.id)) || '');
  const f = raw.includes('?') ? raw.slice(0, raw.indexOf('?')) : raw;
  if (!f || f.includes('\0') || !path.isAbsolute(f)) return null;
  return f;
}

// The seam of T-A3-04: DO_IT_FAULT=graph_throw (optionally DO_IT_FAULT_FILE=<substring of the test path>) makes the walk throw.
function faultHit(env, testPath) {
  const e = env || process.env;
  if (e.DO_IT_FAULT !== 'graph_throw') return false;
  return !e.DO_IT_FAULT_FILE || testPath.includes(e.DO_IT_FAULT_FILE);
}

// o: {repo, manifest, graph, env, snapshotPath(fn)}
// => {members: [abs], wide: bool, unresolved: 0}. Throws when the graph cannot give the module's imports.
export function closureOf(testPath, o) {
  if (faultHit(o.env, testPath)) throw new Error('graph_throw fault');
  const graph = o.graph;
  const root = graph.getModuleById(testPath);
  if (!root) throw new Error('module not in the graph: ' + testPath);
  const wideRe = common.wideRegex(o.manifest || {});
  const wideHits = new Set((o.manifest && o.manifest.wide_hits) || []);
  const members = [];
  const seen = new Set([testPath]);
  const queue = [root];
  let wide = !!(o.manifest && o.manifest.wide_all);
  const textOf = new Map();
  const noteWide = (abs) => {
    const rr = common.realRel(o.repo, abs);
    if (wideHits.has(rr.rel)) wide = true;
    if (!textOf.has(abs)) {
      const h = common.hashFileBytes(rr.abs);
      textOf.set(abs, h.bytes ? h.bytes.toString('utf8') : '');
    }
    const text = textOf.get(abs);
    if (wideRe && wideRe.test(text)) wide = true;
    if (dynamicHit(text)) wide = true;
    // A31 (R2-C): a literal naming a tracked file joins the closure; one naming a tracked directory makes the file WIDE
    if (!rr.rel.startsWith('@outside/')) {
      const lp = common.literalPaths(rr.rel, text, o.manifest || {}, specifiersOf(text));
      for (const rel of lp.files) extra.push(path.join(o.repo, rel));
      if (lp.dirs.length) wide = true;
    }
    // A31 (R2-B): toMatchFileSnapshot targets, resolved against the test file's directory
    const all = (text.match(FILE_SNAP_RE) || []).length;
    if (all) {
      let lit = 0;
      FILE_SNAP_LIT_RE.lastIndex = 0;
      let m;
      while ((m = FILE_SNAP_LIT_RE.exec(text))) { lit++; extra.push(path.resolve(path.dirname(testPath), m[2])); }
      if (lit < all) wide = true;
    }
  };
  const extra = [];
  noteWide(testPath);
  while (queue.length) {
    const mod = queue.shift();
    const imported = mod.importedModules;
    if (!imported) throw new Error('importedModules unavailable');
    for (const child of imported) {
      const f = fileOf(child);
      if (!f || f.includes(NM) || seen.has(f)) continue;
      seen.add(f);
      members.push(f);
      noteWide(f);
      queue.push(child);
    }
  }
  // A31 (R2-B): the module's snapshot file, as jest's closure adds its `.snap` (a resolver that throws, with a snapshot
  // matcher in the file, fails closed)
  let snap = null;
  try { snap = (o.snapshotPath || snapshotDefault)(testPath); } catch { snap = null; }
  if (!snap && SNAPSHOT_RE.test(textOf.get(testPath) || '')) wide = true;
  if (snap && (SNAPSHOT_RE.test(textOf.get(testPath) || '') || fs.existsSync(snap))) extra.push(snap);
  for (const f of extra) {
    if (f.includes(NM) || seen.has(f)) continue;
    seen.add(f);
    members.push(f);
    // the spine classes a file by every member: a wide-hit member named only by a literal widens here too
    if (wideHits.has(common.realRel(o.repo, f).rel)) wide = true;
  }
  return { members, wide, unresolved: 0 };
}

// The keys.json entry of a finished module: the test file first, then every member, each with the sha256 of its bytes.
export function entryOf(testPath, c, o) {
  const tokens = common.envFileTokens(o.manifest);
  const rel = common.realRel(o.repo, testPath).rel;
  const deps = [common.depHash(o.repo, testPath, tokens)];
  for (const m of c.members) deps.push(common.depHash(o.repo, m, tokens));
  return { file: rel, class: c.wide ? 'WIDE' : 'NARROW', deps, unknown: false, unresolved: c.unresolved || 0 };
}

export function sidecarName(manifest, file) {
  return common.sha256(manifest.leg + ':' + file) + '.json';
}

// The closure sidecar of one finished file (D10). Never authoritative: a missing or stale sidecar only costs a re-run.
export function sidecarOf(manifest, entry, key) {
  const members = entry.deps.map((d) => d.path).filter((p, i, a) => a.indexOf(p) === i);
  return {
    schema: 'rtg-closure/1', file: entry.file, leg: manifest.leg, key, class: entry.class, members, unresolved: entry.unresolved || 0, deps: entry.deps,
  };
}

// A sidecar read back by select.mjs => {entry} | {unknown: reason}. Any shape problem is `unknown`.
export function readSidecar(storeDir, manifest, file) {
  const f = path.join(storeDir, 'closures', sidecarName(manifest, file));
  let raw;
  try {
    const st = fs.statSync(f);
    if (!st.isFile() || st.size > 16 * 1024 * 1024) return { unknown: 'sidecar unreadable' };
    raw = JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    return { unknown: e && e.code === 'ENOENT' ? 'no sidecar' : 'sidecar corrupt' };
  }
  if (!raw || typeof raw !== 'object' || raw.schema !== 'rtg-closure/1' || raw.file !== file || raw.leg !== manifest.leg) return { unknown: 'sidecar mismatched' };
  if (!Array.isArray(raw.deps) || raw.deps.length === 0) return { unknown: 'sidecar has no deps' };
  const deps = [];
  for (const d of raw.deps) {
    if (!d || typeof d.path !== 'string' || typeof d.sha256 !== 'string') return { unknown: 'sidecar corrupt' };
    deps.push({ path: d.path, sha256: d.sha256 });
  }
  if (!deps.some((d) => d.path === file)) return { unknown: 'sidecar lacks the test file' };
  return { entry: { file, class: raw.class === 'WIDE' ? 'WIDE' : 'NARROW', deps, unknown: false, unresolved: Number.isInteger(raw.unresolved) ? raw.unresolved : 0 } };
}
