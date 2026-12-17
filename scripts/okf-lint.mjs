#!/usr/bin/env node
// okf-lint: conformance checker for the *-it family's OKF v0.3 profile (one-home CONTRACT 7). Zero dependencies.
//   node scripts/okf-lint.mjs [paths...] [--json] [--strict]
// A folder argument is a bundle root (its index.md may carry bundle metadata); folders are walked, skipping names
// that start with '.' and node_modules, never following links. A file argument named index.md counts as a root index.
// A file argument is claimed to be a concept: no frontmatter or no type is then an error (NOT_A_CONCEPT), while in a
// walked folder it is only a warning (README.md, SKILL.md and the like are allowed there).
// Exit 0 when there is no error (warnings allowed), 1 on an error (or a warning with --strict), 2 on bad usage.
//
// Errors: FM_NOT_AT_LINE_1, FM_UNTERMINATED, FM_PARSE, FM_DUPLICATE_KEY, FM_NOT_MAPPING, TYPE_EMPTY,
//         RESERVED_AS_CONCEPT, RESERVED_FRONTMATTER, LOG_HEADING, LOG_ORDER
// Warnings: NOT_A_CONCEPT, STATUS_NOT_LIFECYCLE, SUPERSEDED_WITHOUT_DEPRECATED, GENERATED_NO_BY, VERIFIED_EVENT,
//           OKF_VERSION_UNQUOTED
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const OKF_RESERVED = ['index.md', 'log.md'];
export const OKF_LIFECYCLE = ['draft', 'stable', 'deprecated'];

class OkfYamlError extends Error {
  constructor(message, line) { super(message); this.line = line; }
}

// ---- YAML subset: block mappings and lists, flow [..] and {..} (nested, may span lines), quoted strings,
// plain scalars (null, booleans, numbers per the core schema), comments, | and > block scalars.

function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (q === '"' && c === '\\') i++;
      else if (c === q) q = null;
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s[{,:]/.test(s[i - 1]))) q = c;
    else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i);
  }
  return s;
}

function plainScalar(t) {
  if (t === '' || t === '~' || t === 'null' || t === 'Null' || t === 'NULL') return null;
  if (/^(true|True|TRUE)$/.test(t)) return true;
  if (/^(false|False|FALSE)$/.test(t)) return false;
  if (/^[-+]?(0|[1-9][0-9]*)$/.test(t)) return Number(t);
  if (/^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(t)) return Number(t);
  return t;
}

// Flow parser over one (joined) string.
function parseFlow(src, line) {
  let i = 0;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const quoted = () => {
    const q = src[i++];
    let out = '';
    while (i < src.length) {
      const c = src[i++];
      if (q === "'" && c === "'") { if (src[i] === "'") { out += "'"; i++; continue; } return out; }
      if (q === '"' && c === '"') return out;
      if (q === '"' && c === '\\') {
        const e = src[i++];
        const map = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/', '0': '\0', ' ': ' ' };
        if (e === 'u') { out += String.fromCharCode(parseInt(src.slice(i, i + 4), 16)); i += 4; continue; }
        if (!(e in map)) throw new OkfYamlError('unknown escape \\' + e, line);
        out += map[e];
        continue;
      }
      out += c;
    }
    throw new OkfYamlError('unterminated quoted string', line);
  };
  const plain = (inFlow, asKey) => {
    const start = i;
    while (i < src.length) {
      const c = src[i];
      if (inFlow && (c === ',' || c === ']' || c === '}')) break;
      if (asKey && c === ':' && (i + 1 >= src.length || /[\s,\]}]/.test(src[i + 1]))) break;
      i++;
    }
    return src.slice(start, i).trim();
  };
  const value = (inFlow) => {
    ws();
    if (src[i] === '[') {
      i++;
      const arr = [];
      ws();
      if (src[i] === ']') { i++; return arr; }
      for (;;) {
        arr.push(value(true));
        ws();
        if (src[i] === ',') { i++; ws(); if (src[i] === ']') { i++; return arr; } continue; }
        if (src[i] === ']') { i++; return arr; }
        throw new OkfYamlError('expected , or ] in flow sequence', line);
      }
    }
    if (src[i] === '{') {
      i++;
      const obj = {};
      ws();
      if (src[i] === '}') { i++; return obj; }
      for (;;) {
        ws();
        const k = src[i] === '"' || src[i] === "'" ? quoted() : plain(true, true);
        ws();
        let v = null;
        if (src[i] === ':') { i++; v = value(true); }
        if (Object.prototype.hasOwnProperty.call(obj, k)) throw new OkfYamlError('duplicate key ' + JSON.stringify(k), line, 'dup');
        obj[k] = v;
        ws();
        if (src[i] === ',') { i++; ws(); if (src[i] === '}') { i++; return obj; } continue; }
        if (src[i] === '}') { i++; return obj; }
        throw new OkfYamlError('expected , or } in flow mapping', line);
      }
    }
    if (src[i] === '"' || src[i] === "'") return quoted();
    const t = plain(inFlow, false);
    if (!inFlow && (/:(\s|$)/.test(t) || /^[@`%|>]/.test(t))) throw new OkfYamlError('plain value ' + JSON.stringify(t) + ' is not valid YAML here: quote it', line);
    return plainScalar(t);
  };
  const v = value(false);
  ws();
  if (i < src.length) throw new OkfYamlError('unexpected text after value: ' + JSON.stringify(src.slice(i)), line);
  return v;
}

const balance = (s) => {
  let d = 0;
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (q === '"' && c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '[' || c === '{') d++;
    else if (c === ']' || c === '}') d--;
  }
  return d;
};

// lines: [{ n: line number, text }]. Returns { value, dupes: [{key, line}] }.
export function parseYamlSubset(lines) {
  const rows = [];
  for (const l of lines) {
    if (/^\s*\t/.test(l.text) || /^\t/.test(l.text)) throw new OkfYamlError('tab in indentation', l.n);
    rows.push({ n: l.n, raw: l.text, text: stripComment(l.text).replace(/\s+$/, ''), indent: l.text.length - l.text.replace(/^ +/, '').length });
  }
  let p = 0;
  const skip = () => { while (p < rows.length && rows[p].text.trim() === '') p++; };
  const inline = (rest, n) => {
    let s = rest;
    // a flow collection may continue on the following lines
    while (balance(s) > 0 && p < rows.length) { s += ' ' + rows[p].text.trim(); p++; }
    if (balance(s) !== 0) throw new OkfYamlError('unbalanced brackets', n);
    return parseFlow(s, n);
  };
  const blockScalar = (style, indent) => {
    const out = [];
    let min = null;
    while (p < rows.length && (rows[p].raw.trim() === '' || rows[p].indent > indent)) {
      const r = rows[p++];
      if (r.raw.trim() !== '') min = min === null ? r.indent : Math.min(min, r.indent);
      out.push(r.raw);
    }
    const body = out.map((x) => x.slice(min || 0)).join('\n').replace(/\n+$/, '');
    return style.startsWith('>') ? body.replace(/([^\n])\n(?=[^\n ])/g, '$1 ') + '\n' : body + '\n';
  };
  const KEY_RE = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#'"\-?:,[\]{}][^:]*?|-[^\s][^:]*?)\s*:(?:\s+(.*)|\s*)$/;
  const valueAfter = (rest, indent, n) => {
    if (rest === undefined || rest === '') {
      skip();
      if (p < rows.length && (rows[p].indent > indent || (rows[p].indent === indent && /^- |^-$/.test(rows[p].text.trim())))) return block(rows[p].indent);
      return null;
    }
    if (/^[|>][+-]?$/.test(rest)) return blockScalar(rest, indent);
    if (rest.startsWith('&') || rest.startsWith('*') || rest.startsWith('!')) throw new OkfYamlError('anchors, aliases and tags are not supported', n);
    return inline(rest, n);
  };
  const mapping = (indent, first) => {
    const obj = {};
    let firstText = first;
    for (;;) {
      let text;
      let n;
      if (firstText !== undefined) { text = firstText.text; n = firstText.n; firstText = undefined; } else {
        skip();
        if (p >= rows.length || rows[p].indent < indent) break;
        if (rows[p].indent > indent) throw new OkfYamlError('unexpected indentation', rows[p].n);
        text = rows[p].text.trim();
        n = rows[p].n;
        if (text.startsWith('- ') || text === '-') break;
        p++;
      }
      const m = KEY_RE.exec(text);
      if (!m) throw new OkfYamlError('expected "key: value", found ' + JSON.stringify(text), n);
      let key = m[1];
      if (key.startsWith('"') || key.startsWith("'")) key = parseFlow(key, n);
      if (Object.prototype.hasOwnProperty.call(obj, key)) parseYamlSubset.dupes.push({ key, line: n });
      obj[key] = valueAfter(m[2], indent, n);
    }
    return obj;
  };
  const list = (indent) => {
    const arr = [];
    for (;;) {
      skip();
      if (p >= rows.length || rows[p].indent !== indent) break;
      const t = rows[p].text.trim();
      if (!(t.startsWith('- ') || t === '-')) break;
      const n = rows[p].n;
      p++;
      const rest = t === '-' ? '' : t.slice(2).trim();
      if (rest === '') { arr.push(valueAfter('', indent, n)); continue; }
      if (!/^[[{"']/.test(rest) && KEY_RE.test(rest)) {
        // a block mapping that starts on the dash line; its other keys sit at the column after "- "
        const col = indent + (t.length - t.slice(1).trimStart().length);
        arr.push(mapping(col, { text: rest, n }));
        continue;
      }
      arr.push(inline(rest, n));
    }
    return arr;
  };
  const block = (indent) => {
    skip();
    if (p >= rows.length) return null;
    const t = rows[p].text.trim();
    if (t.startsWith('- ') || t === '-') return list(indent);
    return mapping(indent);
  };
  parseYamlSubset.dupes = [];
  skip();
  if (p >= rows.length) return { value: null, dupes: [] };
  const first = rows[p];
  if (first.indent !== 0) throw new OkfYamlError('frontmatter must start at column 1', first.n);
  const value = block(0);
  skip();
  if (p < rows.length) throw new OkfYamlError('unexpected text ' + JSON.stringify(rows[p].text.trim()), rows[p].n);
  return { value, dupes: parseYamlSubset.dupes };
}

// Splits a Markdown file into { fm: { lines, start, end } | null, error } where lines carry 1-based numbers.
export function splitFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== '---') {
    // a frontmatter block that does not start at line 1 (leading blank line, BOM, text before it)
    const k = lines.findIndex((l, i) => i < 6 && l.replace(/^\uFEFF/, '').trim() === '---');
    if (k !== -1 && lines.slice(k + 1, k + 40).some((l) => /^[A-Za-z_][\w-]*\s*:/.test(l)) && lines.slice(0, k).every((l) => l.replace(/^\uFEFF/, '').trim() === '')) {
      return { fm: null, error: { code: 'FM_NOT_AT_LINE_1', line: k + 1, message: 'frontmatter must start at line 1 (found --- at line ' + (k + 1) + (lines[0].startsWith('\uFEFF') ? ', after a byte-order mark' : '') + ')' } };
    }
    return { fm: null, error: null };
  }
  const end = lines.indexOf('---', 1);
  if (end === -1) return { fm: null, error: { code: 'FM_UNTERMINATED', line: 1, message: 'frontmatter has no closing --- line' } };
  return { fm: { lines: lines.slice(1, end).map((t, i) => ({ n: i + 2, text: t })), start: 1, end: end + 1 }, body: lines.slice(end + 1), error: null };
}

function isString(v) { return typeof v === 'string'; }

// Lints one file. role: 'concept' | 'root-index' | 'index' | 'log'. Returns findings [{level, code, line, message}].
export function lintText(text, role) {
  const f = [];
  const err = (code, line, message) => f.push({ level: 'error', code, line, message });
  const warn = (code, line, message) => f.push({ level: 'warning', code, line, message });
  const s = splitFrontmatter(text);
  if (s.error) { err(s.error.code, s.error.line, s.error.message); return f; }
  let data = null;
  if (s.fm) {
    try {
      const r = parseYamlSubset(s.fm.lines);
      data = r.value;
      for (const d of r.dupes) err('FM_DUPLICATE_KEY', d.line, 'duplicate key ' + JSON.stringify(d.key));
      if (data !== null && (typeof data !== 'object' || Array.isArray(data))) { err('FM_NOT_MAPPING', 2, 'frontmatter must be a mapping'); data = null; }
    } catch (e) {
      if (!(e instanceof OkfYamlError)) throw e;
      err('FM_PARSE', e.line, e.message);
      return f;
    }
  }
  const hasType = data && Object.prototype.hasOwnProperty.call(data, 'type');
  if (role === 'log' || role === 'index') {
    if (s.fm) err('RESERVED_FRONTMATTER', 1, (role === 'log' ? 'log.md' : 'an index.md below the bundle root') + ' has no frontmatter');
    if (hasType) err('RESERVED_AS_CONCEPT', 1, 'reserved file used as a concept (type: ' + JSON.stringify(data.type) + ')');
  }
  if (role === 'root-index') {
    if (hasType) err('RESERVED_AS_CONCEPT', 1, 'reserved file used as a concept (type: ' + JSON.stringify(data.type) + ')');
    if (data && Object.prototype.hasOwnProperty.call(data, 'okf_version') && !isString(data.okf_version)) {
      warn('OKF_VERSION_UNQUOTED', 2, 'okf_version should be a quoted string, e.g. okf_version: "0.3"');
    }
    const raw = s.fm ? s.fm.lines.find((l) => /^okf_version\s*:/.test(l.text)) : null;
    if (raw && isString(data.okf_version) && !/^okf_version\s*:\s*["']/.test(raw.text)) warn('OKF_VERSION_UNQUOTED', raw.n, 'okf_version should be quoted');
  }
  if (role === 'log') {
    const body = text.split(/\r?\n/);
    let prev = null;
    body.forEach((l, i) => {
      if (!/^## /.test(l)) return;
      const m = /^## (\d{4}-\d{2}-\d{2})\s*$/.exec(l);
      if (!m || Number.isNaN(Date.parse(m[1] + 'T00:00:00Z'))) { err('LOG_HEADING', i + 1, 'log date headings are "## YYYY-MM-DD", found ' + JSON.stringify(l)); return; }
      if (prev !== null && !(m[1] < prev)) err('LOG_ORDER', i + 1, 'log dates must be newest first, one heading per date (' + m[1] + ' after ' + prev + ')');
      prev = m[1];
    });
  }
  if (role === 'concept') {
    if (!s.fm) { warn('NOT_A_CONCEPT', 1, 'no frontmatter: not an OKF concept (skipped by consumers)'); return f; }
    if (!hasType) { warn('NOT_A_CONCEPT', 1, 'frontmatter has no type: not an OKF concept (skipped by consumers)'); return f; }
    if (!isString(data.type) || !data.type.trim()) err('TYPE_EMPTY', s.fm.lines.find((l) => /^type\s*:/.test(l.text))?.n || 2, 'type must be a non-empty string');
    if (data.status !== undefined && data.status !== null && !OKF_LIFECYCLE.includes(data.status)) {
      warn('STATUS_NOT_LIFECYCLE', 2, 'status is OKF lifecycle only (draft | stable | deprecated), found ' + JSON.stringify(data.status) + '; family outcomes go in x-<plugin>-<name>');
    }
    if (data.superseded_by !== undefined && data.status !== 'deprecated') warn('SUPERSEDED_WITHOUT_DEPRECATED', 2, 'superseded_by has a meaning only with status: deprecated');
    if (data.generated !== undefined && data.generated !== null && !(data.generated && typeof data.generated === 'object' && data.generated.by)) warn('GENERATED_NO_BY', 2, 'generated needs by: <actor>');
    if (data.verified !== undefined && data.verified !== null) {
      const ev = Array.isArray(data.verified) ? data.verified : [data.verified];
      if (ev.some((e) => !e || typeof e !== 'object' || !e.by || !e.at)) warn('VERIFIED_EVENT', 2, 'each verified event needs by and at');
    }
  }
  return f;
}

export function roleOf(file, isRoot) {
  const b = path.basename(file);
  if (b === 'log.md') return 'log';
  if (b === 'index.md') return isRoot ? 'root-index' : 'index';
  return 'concept';
}

function walk(dir, out) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  entries.sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile() && e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

// Lints paths (files or bundle-root folders). Returns { files, errors, warnings, findings: [{file, level, code, line, message}] }.
export function lintPaths(paths) {
  const findings = [];
  let files = 0;
  for (const p of paths) {
    let st;
    try { st = fs.statSync(p); } catch { findings.push({ file: p, level: 'error', code: 'NO_SUCH_PATH', line: 0, message: 'no such file or folder' }); continue; }
    const list = st.isDirectory() ? walk(p, []).map((f) => [f, path.dirname(f) === path.resolve(p) || path.dirname(f) === p]) : [[p, true]];
    for (const [file, atRoot] of list) {
      files++;
      const text = fs.readFileSync(file, 'utf8');
      for (const x of lintText(text, roleOf(file, atRoot))) {
        findings.push({ file, ...x, ...(x.code === 'NOT_A_CONCEPT' && !st.isDirectory() ? { level: 'error' } : {}) });
      }
    }
  }
  const errors = findings.filter((x) => x.level === 'error').length;
  return { files, errors, warnings: findings.length - errors, findings };
}

function main(argv) {
  const json = argv.includes('--json');
  const strict = argv.includes('--strict');
  const bad = argv.filter((a) => a.startsWith('--') && !['--json', '--strict'].includes(a));
  if (bad.length || argv.includes('-h')) {
    process.stderr.write('usage: okf-lint.mjs [paths...] [--json] [--strict]\n');
    return 2;
  }
  const paths = argv.filter((a) => !a.startsWith('--'));
  const r = lintPaths(paths.length ? paths : ['.']);
  if (json) process.stdout.write(JSON.stringify(r) + '\n');
  else {
    for (const x of r.findings) process.stdout.write((x.level === 'error' ? 'ERROR ' : 'WARN  ') + x.file + ':' + x.line + ' ' + x.code + ' ' + x.message + '\n');
    process.stdout.write('okf-lint: ' + r.files + ' files, ' + r.errors + ' errors, ' + r.warnings + ' warnings\n');
  }
  return r.errors || (strict && r.warnings) ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
