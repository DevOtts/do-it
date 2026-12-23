'use strict';
// Forward closure of a jest test file and the keys.json writer (epic A1, PRD-3 D6, D10, D17).
// The closure is a superset of jest's own `--findRelatedTests` set: it keeps `import type` edges, adds the literals of
// jest.mock / doMock / unmock / requireActual, and the snapshot path. Anything it cannot see fails toward WIDE
// (unresolved repo-local specifier, any loading form it cannot resolve statically — see dynamicLoads) or toward running
// (a resolver crash is `unknown`).
const fs = require('node:fs');
const path = require('node:path');
const nodeModule = require('node:module');
const common = require('./common.cjs');

const SPEC_RES = [
  /\bimport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"\n]+)['"]/g,
  /\bexport\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+)?from\s+['"]([^'"\n]+)['"]/g,
  /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
  /\brequire\s*\(\s*`([^`$\n]+)`\s*\)/g,
  /\brequire\s*\.\s*resolve\s*\(\s*['"]([^'"\n]+)['"]\s*[,)]/g,
  /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*[,)]/g,
  /\bimport\s*\(\s*`([^`$\n]+)`\s*[,)]/g,
  /\bjest\s*\.\s*(?:mock|doMock|unmock|dontMock|requireActual|requireMock|setMock|createMockFromModule|genMockFromModule)\s*\(\s*['"]([^'"\n]+)['"]/g,
];
const IMPORT_CALL_RE = /\bimport\s*\(/g;
const IMPORT_STATIC_RE = /^\s*(?:['"][^'"\n]+['"]|`[^`$\n]+`)\s*[,)]/;
// The static forms are exactly the ones SPEC_RES captures (anything looser would count a form as seen that is not):
// require: a quoted or substitution-free template literal, then `)`; jest loaders: a quoted literal first argument.
const REQUIRE_STATIC_RE = /^\s*\(\s*(?:['"][^'"\n]+['"]|`[^`$\n]+`)\s*\)/;
// `require.resolve('lit')` loads nothing but depends on the file existing, so its literal joins the closure (SPEC_RES).
const REQUIRE_RESOLVE_RE = /^\s*\.\s*resolve\s*\(\s*['"][^'"\n]+['"]\s*[,)]/;
// `require.main === module` (the run-as-script guard) compares; it loads nothing. `require.main.require(x)` stays dynamic.
const REQUIRE_MAIN_CMP_RE = /^\s*\.\s*main\s*[!=]==?/;
const JEST_LOADERS = 'mock|doMock|unmock|dontMock|requireActual|requireMock|setMock|createMockFromModule|genMockFromModule';
const JEST_LOADER_RE = new RegExp(String.raw`\bjest\s*\.\s*(?:` + JEST_LOADERS + String.raw`)\b`, 'g');
const JEST_LOADER_STATIC_RE = /^\s*\(\s*['"][^'"\n]+['"]/;
const BARE_LOADER_RE = /\b(?:requireActual|requireMock|doMock|setMock|createMockFromModule|genMockFromModule)\b/g;
// Loading the scan can never follow (CP-02 F-1): a require factory, code built from strings, the module loader itself,
// jest's loaders reached by brackets or destructuring.
const OPAQUE_RES = [
  /\bcreateRequire\b/g,
  /\beval\s*\(/g,
  /\bFunction\s*\(/g,
  /\b_load\s*\(/g,
  /(?:\brequire\s*\(|\bfrom|\bimport\s*\(?)\s*['"`](?:node:)?(?:module|vm|worker_threads)['"`]/g,
  /\bjest\s*\[/g,
  /=\s*jest\b(?!\s*\.)/g,
  // CP-04 (A29): forms that reach the loader without a `require` token. Any `\u` escape (an identifier escape spells
  // `require`; a regex cannot tell it from a string escape, so every one counts), `arguments` (the module wrapper passes
  // `require` as argument 2), a computed member of the objects that lead to a loader, whatever the key
  // (`module['req' + 'uire']`, `module['\x72equire']`, `globalThis['ev' + 'al']`, `(module as any)[k]`), and those
  // objects aliased or destructured.
  /\\u[0-9a-fA-F{]/g,
  /\barguments\b/g,
  // between the name and `[`: spaces, a block comment, `!`, `)`, or a TS `as T)` / `satisfies T)` cast
  /\b(?:module|require|globalThis|global|process|window|self)(?:\s|\/\*[\s\S]*?\*\/|!|\)|\b(?:as|satisfies)\s+[^)[\n]{1,80}\))*(?:\?\.\s*)?\[/g,
  // the loader objects aliased or destructured (`const g = globalThis; g[k]`, `const { [k]: r } = module`)
  /(?<![=!<>])=\s*(?:module|globalThis|global|window|self)\b(?!\s*(?:\.|\?\.|\[))/g,
  /\bmodule\s*\.\s*constructor\b/g,
  /\bmainModule\b/g,
  // CP-04 r2 (A31): a function's constructor used as Function (`(() => 0).constructor(src)`), indirect or aliased eval
  // (`(0, eval)(src)`, `const e = eval`: any `eval` word), `process.getBuiltinModule(x)`, `process.binding(x)`, and a
  // computed or aliased `import.meta`.
  /\.\s*constructor\s*\(|\)\s*\.\s*constructor\b/g,
  /\beval\b(?!\s*\()/g,
  /\bgetBuiltinModule\b/g,
  /\bprocess\s*\.\s*_?(?:linkedB|b)inding\b/g,
  /\bimport\s*\.\s*meta\s*(?:\?\.\s*)?\[|=\s*import\s*\.\s*meta\b(?!\s*\.)/g,
];

function countRe(re, text) {
  re.lastIndex = 0;
  let n = 0;
  while (re.exec(text)) n++;
  return n;
}

// Fail-closed scan of one file's loading forms (PRD-3 D10, G-7). Every `require` token that is not a direct call with a
// literal argument (or `require.resolve` with a literal, kept as a closure edge) counts as dynamic: an alias,
// `.call`/`.apply`, `?.()`, `module['require']`, `require.main.require`, a non-literal argument. A token glued to a hyphen outside a call is a
// lint-rule name in a comment (`no-require-imports`), not code. Comments and strings are NOT stripped (A17; the A22
// `//`-line drop and prose exemption were withdrawn after CP-04): a regex's idea of a line is not JavaScript's (LS, PS
// and a lone CR end a line comment; JSX text and attribute strings can start a physical line with `//`), and a stripper
// that misreads one hides code, which fails open. A word in a comment only costs a WIDE class.
function dynamicLoads(text) {
  let dynamic = 0;
  const req = /\brequire\b/g;
  let m;
  while ((m = req.exec(text))) {
    const tail = text.slice(m.index + 7, m.index + 7 + 512);
    if (/^\s*\(/.test(tail)) {
      if (!REQUIRE_STATIC_RE.test(tail)) dynamic++;
      continue;
    }
    if (REQUIRE_RESOLVE_RE.test(tail) || REQUIRE_MAIN_CMP_RE.test(tail)) continue;
    const prev = m.index > 0 ? text[m.index - 1] : '';
    if (prev === '-' || tail[0] === '-') continue;
    dynamic++;
  }
  IMPORT_CALL_RE.lastIndex = 0;
  let d;
  while ((d = IMPORT_CALL_RE.exec(text))) {
    if (!IMPORT_STATIC_RE.test(text.slice(d.index + d[0].length, d.index + d[0].length + 512))) dynamic++;
  }
  JEST_LOADER_RE.lastIndex = 0;
  let j;
  while ((j = JEST_LOADER_RE.exec(text))) {
    if (!JEST_LOADER_STATIC_RE.test(text.slice(j.index + j[0].length, j.index + j[0].length + 512))) dynamic++;
  }
  // a loader name outside `jest.X(` (destructured, aliased, passed around): count the bare names beyond the jest.X ones
  BARE_LOADER_RE.lastIndex = 0;
  let bare = 0;
  let b;
  while ((b = BARE_LOADER_RE.exec(text))) {
    if (!/\bjest\s*\.\s*$/.test(text.slice(Math.max(0, b.index - 16), b.index))) bare++;
  }
  dynamic += bare;
  for (const re of OPAQUE_RES) dynamic += countRe(re, text);
  return dynamic;
}

// => {specs: [string], dynamic: number}. `dynamic` counts the loading forms the scan cannot resolve to a static path.
function extractSpecifiers(text) {
  const specs = new Set();
  for (const re of SPEC_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) specs.add(m[1]);
  }
  return { specs: Array.from(specs), dynamic: dynamicLoads(text) };
}

function localLooking(spec, config) {
  if (spec.startsWith('.') || spec.startsWith('/')) return true;
  const mapper = (config && config.moduleNameMapper) || [];
  const entries = Array.isArray(mapper) ? mapper : Object.keys(mapper).map((k) => [k]);
  for (const e of entries) {
    try {
      const re = e[0] instanceof RegExp ? e[0] : new RegExp(String(e[0]));
      if (re.test(spec)) return true;
    } catch { /* a bad pattern maps nothing */ }
  }
  return false;
}

// => {abs} | {unresolved: true} | {skip: true} | {unknown: true, error}
function resolveSpec(resolver, from, spec, config) {
  if (nodeModule.isBuiltin(spec)) return { skip: true };
  try {
    if (resolver.isCoreModule && resolver.isCoreModule(spec)) return { skip: true };
  } catch { /* fall through to resolution */ }
  try {
    return { abs: resolver.resolveModule(from, spec) };
  } catch (e) {
    if (e && e.code === 'MODULE_NOT_FOUND') {
      try {
        const m = resolver.getMockModule && resolver.getMockModule(from, spec);
        if (m) return { abs: m };
      } catch { /* no mock either */ }
      return localLooking(spec, config) ? { unresolved: true } : { skip: true };
    }
    return { unknown: true, error: e };
  }
}

function snapshotDefault(testPath) {
  return path.join(path.dirname(testPath), '__snapshots__', path.basename(testPath) + '.snap');
}

// o: {repo, resolver, config, manifest, depResolver, snapshotPath(fn), cache(Map)}
// => {members: [abs], unresolved: n, wide: bool, unknown: bool, error?}
function closureOf(testPath, o) {
  const cache = o.cache || new Map();
  const wideRe = common.wideRegex(o.manifest || {});
  const wideHits = new Set((o.manifest && o.manifest.wide_hits) || []);
  const read = (abs) => {
    if (cache.has(abs)) return cache.get(abs);
    const rr = common.realRel(o.repo, abs);
    const h = common.hashFileBytes(rr.abs);
    const e = { rel: rr.rel, sha: h.sha, text: h.bytes ? h.bytes.toString('utf8') : null };
    cache.set(abs, e);
    return e;
  };
  const out = { members: [], unresolved: 0, wide: !!(o.manifest && o.manifest.wide_all), unknown: false };
  const seen = new Set([testPath]);
  const queue = [testPath];
  const add = (abs) => {
    if (abs.includes(path.sep + 'node_modules' + path.sep) || seen.has(abs)) return;
    seen.add(abs);
    out.members.push(abs);
    queue.push(abs);
  };
  try {
    while (queue.length) {
      const f = queue.shift();
      const e = read(f);
      if (e.text === null) {
        if (f === testPath) throw new Error('test file unreadable');
        continue;
      }
      const ext = path.extname(f).toLowerCase();
      if (!common.NODE_EXT.includes(ext)) continue;
      if (wideHits.has(e.rel) || (wideRe && wideRe.test(e.text))) out.wide = true;
      const x = extractSpecifiers(e.text);
      out.unresolved += x.dynamic;
      for (const spec of x.specs) {
        const r = resolveSpec(o.resolver, f, spec, o.config);
        if (r.unknown) throw r.error || new Error('resolver failed');
        if (r.unresolved) out.unresolved++;
        else if (r.abs) add(r.abs);
      }
      // A31 (R2-C): a literal naming a tracked file joins the closure; one naming a tracked directory makes the file WIDE
      if (!e.rel.startsWith('@outside/')) {
        // memoised on the file's cache entry: the walks of ~2000 specs share most members
        if (!e.lp) e.lp = common.literalPaths(e.rel, e.text, o.manifest || {}, new Set(x.specs));
        for (const rel of e.lp.files) add(path.join(o.repo, rel));
        if (e.lp.dirs.length) out.wide = true;
      }
      if (o.depResolver) {
        for (const abs of o.depResolver.resolve(f)) add(abs);
      }
    }
    const tr = read(testPath);
    const snap = (o.snapshotPath || snapshotDefault)(testPath);
    if (snap && (/Snapshot/.test(tr.text || '') || fs.existsSync(snap)) && !seen.has(snap)) {
      seen.add(snap);
      out.members.push(snap);
    }
  } catch (e) {
    out.unknown = true;
    out.error = (e && e.message) || String(e);
  }
  if (out.unresolved > 0) out.wide = true;
  return out;
}

// o: {paths, repo, manifest, resolver, config, depResolver, snapshotPath, argv, version, env}
// => the keys.json object: {schema, run_id, runner, files: [{file, class, deps, unknown, unresolved}], errors}
function buildKeys(o) {
  const tokens = common.envFileTokens(o.manifest);
  const cache = new Map();
  const files = [];
  const errors = [];
  for (const testPath of o.paths) {
    const rel = common.realRel(o.repo, testPath).rel;
    const c = closureOf(testPath, { ...o, cache });
    if (c.unknown) {
      files.push({ file: rel, class: 'WIDE', deps: [], unknown: true, unresolved: c.unresolved });
      errors.push({ file: rel, error: c.error || 'closure unavailable' });
      continue;
    }
    const deps = [common.depHash(o.repo, testPath, tokens)];
    for (const m of c.members) deps.push(common.depHash(o.repo, m, tokens));
    files.push({ file: rel, class: c.wide ? 'WIDE' : 'NARROW', deps, unknown: false, unresolved: c.unresolved });
  }
  return {
    schema: 'rtg-keys/1',
    run_id: o.manifest.run_id,
    runner: { name: 'jest', version: o.version || '-', argv: o.argv || [] },
    files,
    errors,
  };
}

// The closure sidecar of one finished file (D10). Never authoritative: a missing or stale sidecar only costs a re-run.
function sidecarOf(manifest, entry, key) {
  const members = entry.deps.map((d) => d.path).filter((p, i, a) => a.indexOf(p) === i);
  return {
    schema: 'rtg-closure/1', file: entry.file, leg: manifest.leg, key, members, unresolved: entry.unresolved || 0,
    deps: entry.deps,
  };
}

function sidecarName(manifest, file) {
  return common.sha256(manifest.leg + ':' + file) + '.json';
}

module.exports = { extractSpecifiers, dynamicLoads, resolveSpec, closureOf, buildKeys, sidecarOf, sidecarName, snapshotDefault };
