#!/usr/bin/env node
// vitest pre-run selection helper (epic A3, PRD-3 D7, D8, D25; CONTRACT §11 A1). vitest's module graph exists only after
// transform, so a fresh walk cannot precede the run: this helper reads each test file's closure sidecar (written by the
// reporter after the file's last finish row), turns the recorded dep lists into keys.json (a missing or corrupt sidecar
// sets `unknown: true`), calls `do-it gate decide --run-dir D` exactly once, and prints one path per run-list file. Any
// failure prints every file (G-1). It opens no store file to decide anything: soundness is the key and the spine's fold.
//
//   node select.mjs [--cwd DIR] [--files-from FILE] [-- <the vitest arguments of the run>]
//
// stdout: one repo-relative path per line (empty when every file is reused: the caller then must not start vitest).
// Exit 0: the list is printed. Exit 1: the test files could not be enumerated (run vitest unfiltered).
import cp from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as common from './common.mjs';
import { readSidecar } from './closure.mjs';

const DEFAULT_DECIDE_TIMEOUT_MS = 120000;

function projectVersion(root) {
  try {
    const req = createRequire(path.join(root, 'noop.js'));
    return String(JSON.parse(fs.readFileSync(req.resolve('vitest/package.json'), 'utf8')).version || '-');
  } catch {
    return '-';
  }
}

function vitestBin(root) {
  const req = createRequire(path.join(root, 'noop.js'));
  const pkgFile = req.resolve('vitest/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin && pkg.bin.vitest;
  if (!bin) throw new Error('vitest has no bin');
  return path.join(path.dirname(pkgFile), bin);
}

// The flags that shape discovery (config, root, project) are forwarded to `vitest list`; positional filters are not.
function listArgs(argv) {
  const keep = [];
  const withValue = new Set(['--config', '-c', '--root', '-r', '--project', '--dir', '--workspace']);
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i]);
    const flag = a.includes('=') ? a.slice(0, a.indexOf('=')) : a;
    if (withValue.has(flag)) {
      keep.push(a);
      if (!a.includes('=') && i + 1 < argv.length) keep.push(String(argv[++i]));
    }
  }
  return keep;
}

// => repo-relative test files, sorted. Throws when vitest cannot enumerate.
function enumerate(root, repo, argv, env) {
  const r = cp.spawnSync(process.execPath, [vitestBin(root), 'list', '--filesOnly', '--json', ...listArgs(argv)], {
    cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.error || r.status !== 0) throw new Error('vitest list failed: ' + ((r.error && r.error.message) || r.stderr.slice(0, 300)));
  const start = r.stdout.indexOf('[');
  const parsed = JSON.parse(r.stdout.slice(start));
  return Array.from(new Set(parsed.map((e) => common.realRel(repo, e.file).rel))).sort();
}

function writeSelected(dir, sent, files, decide) {
  try { common.writeJsonAtomic(path.join(dir, 'selected.json'), { schema: 'rtg-selected/1', sent, files, decide }); } catch { /* the count check is skipped */ }
}

function parseRunList(json) {
  const list = Array.isArray(json) ? json : json && Array.isArray(json.files) ? json.files : null;
  if (!list) return null;
  const out = [];
  for (const item of list) {
    const f = typeof item === 'string' ? item : item && (item.file !== undefined ? item.file : item.path);
    if (typeof f !== 'string' || f === '') return null;
    out.push(path.posix.normalize(f.split(path.sep).join('/')));
  }
  return out;
}

// o: {env, cwd, argv, files (test files, repo-relative; default: vitest list), log}
// => {list: [file], keys, decide: 'ok' | 'failed' | 'no-manifest'}
export function selectFiles(o) {
  const opts = o || {};
  const env = opts.env || process.env;
  const log = opts.log || ((m) => process.stderr.write(m + '\n'));
  const root = opts.cwd || process.cwd();
  const argv = opts.argv || [];
  const repo = common.repoRootOf(root);
  const files = opts.files ? Array.from(new Set(opts.files)).sort() : enumerate(root, repo, argv, env);
  const loaded = common.loadManifest(env);
  if (!loaded) {
    log('[do-it-gate] manifest unreadable: running every file');
    return { list: files, keys: null, decide: 'no-manifest' };
  }
  const { manifest, dir } = loaded;
  const tokens = common.envFileTokens(manifest);
  const entries = [];
  const errors = [];
  for (const file of files) {
    const s = manifest.store_dir ? readSidecar(manifest.store_dir, manifest, file) : { unknown: 'no store' };
    if (s.entry) {
      // re-hash every recorded dep now: the reporter compares the closure it observes against these bytes (KEY_DRIFT)
      const deps = s.entry.deps.map((d) => (d.path.startsWith('@outside/') ? d : common.depHash(repo, d.path, tokens)));
      entries.push({ ...s.entry, deps, class: manifest.wide_all ? 'WIDE' : s.entry.class });
    } else {
      entries.push({ file, class: 'WIDE', deps: [], unknown: true, unresolved: 0 });
      errors.push({ file, error: s.unknown });
    }
  }
  const keys = {
    schema: 'rtg-keys/1', run_id: manifest.run_id, runner: { name: 'vitest', version: projectVersion(root), argv }, files: entries, errors,
  };
  try {
    common.writeJsonAtomic(path.join(dir, 'keys.json'), keys);
  } catch (e) {
    log('[do-it-gate] keys.json not written (' + ((e && e.message) || e) + '): running every file');
    writeSelected(dir, files.length, [], 'failed');
    return { list: files, keys, decide: 'failed' };
  }
  const runListFile = path.join(dir, 'run-list.json');
  try { fs.unlinkSync(runListFile); } catch { /* no stale list */ }
  const cmd = common.decideCommand(env);
  const timeout = Number(env.DO_IT_GATE_DECIDE_TIMEOUT_MS) || DEFAULT_DECIDE_TIMEOUT_MS;
  const r = cp.spawnSync(cmd[0], [...cmd.slice(1), '--run-dir', dir], { cwd: root, env, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
  const decided = !r.error && r.status === 0 ? parseRunList(common.readJson(runListFile)) : null;
  if (!decided) {
    log('[do-it-gate] decide failed: running every file');
    writeSelected(dir, files.length, [], 'failed');
    return { list: files, keys, decide: 'failed' };
  }
  const run = new Set(decided.filter((f) => files.includes(f)));
  for (const e of entries) if (e.unknown) run.add(e.file);
  const list = Array.from(run).sort();
  writeSelected(dir, list.length, list, 'ok');
  return { list, keys, decide: 'ok' };
}

function main(args) {
  const argv = args.slice();
  const cut = argv.indexOf('--');
  const own = cut < 0 ? argv : argv.slice(0, cut);
  const runnerArgs = cut < 0 ? [] : argv.slice(cut + 1);
  const val = (name) => {
    const i = own.indexOf(name);
    return i >= 0 && i + 1 < own.length ? own[i + 1] : null;
  };
  const filesFrom = val('--files-from');
  let files;
  if (filesFrom) files = JSON.parse(fs.readFileSync(filesFrom, 'utf8'));
  let res;
  try {
    res = selectFiles({ cwd: val('--cwd') ? path.resolve(val('--cwd')) : process.cwd(), argv: runnerArgs, files });
  } catch (e) {
    process.stderr.write('[do-it-gate] select failed: ' + ((e && e.message) || e) + '\n');
    return 1;
  }
  process.stdout.write(res.list.map((f) => f + '\n').join(''));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
