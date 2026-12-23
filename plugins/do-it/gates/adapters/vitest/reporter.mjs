// vitest reporter (epic A3, PRD-3 D1, D9, D11-D13, D25). Runs in vitest's main process: one `start` row when a module with a
// recorded closure starts, one `finish` row the moment a module ends, the closure sidecar after each finish row, and
// `runner-report.json` at the end of the run. It never folds, never reads the store to decide anything and writes no
// run_start, run_end or clean row (those are the spine's). Selection happens before the run, in select.mjs.
import path from 'node:path';
import * as common from './common.mjs';
import * as closure from './closure.mjs';

const KNOWN_RUNNER = { name: 'vitest', version: '-', argv: [] };
const TAINT = ['UNHANDLED_ERRORS', 'FORCE_EXIT', 'OPEN_HANDLES'];

// Walks a TestModule (or a stand-in with the same surface) once: module state, module-level errors, per-case states.
export function shapeOf(m) {
  const errors = typeof m.errors === 'function' ? m.errors() || [] : [];
  const out = { state: m.state(), errors, passed: 0, failed: 0, skipped: 0, todo: 0, open: 0, retried: false };
  const cases = m.children && typeof m.children.allTests === 'function' ? m.children.allTests() : [];
  for (const c of cases) {
    const r = c.result();
    if (r.state === 'passed') out.passed++;
    else if (r.state === 'failed') out.failed++;
    else if (r.state === 'skipped') { if (c.options && c.options.mode === 'todo') out.todo++; else out.skipped++; } else out.open++;
    try {
      const d = typeof c.diagnostic === 'function' ? c.diagnostic() : null;
      if (d && (d.flaky || d.retryCount > 0)) out.retried = true;
    } catch { /* diagnostics are optional */ }
  }
  return out;
}

// G-2: a module that failed to load has state failed, errors() set and no case result, so a PASS needs all of: state passed,
// no module error, no failed or unfinished case, at least one passed case.
export const isPass = (s) => s.state === 'passed' && s.errors.length === 0 && s.failed === 0 && s.open === 0 && s.passed > 0; // PREDICATE

// => 'PASS' | 'SKIPPED' | 'FAIL'. Skipped: nothing failed, nothing passed, something was skipped or is a todo.
export function classify(s) {
  if (isPass(s)) return 'PASS';
  const clean = s.errors.length === 0 && s.failed === 0 && s.open === 0 && s.state !== 'failed';
  if (clean && s.passed === 0 && (s.skipped > 0 || s.todo > 0)) return 'SKIPPED';
  return 'FAIL';
}

function countsOf(s) {
  return { passed: s.passed, failed: s.failed, skipped: s.skipped, pending: s.todo };
}

function errText(e) {
  if (e == null) return '';
  if (typeof e === 'string') return e;
  return String(e.stack || e.message || e.name || JSON.stringify(e));
}

function failureText(m, s) {
  const parts = s.errors.map(errText);
  for (const c of m.children.allTests('failed')) {
    const r = c.result();
    parts.push((c.fullName ? c.fullName + '\n' : '') + (r.errors || []).map(errText).join('\n'));
  }
  return parts.filter(Boolean).join('\n');
}

export default class DoItGateReporter {
  constructor(options) {
    const o = options && typeof options === 'object' ? options : {};
    this._env = o.env || process.env;
    this._cwd = o.cwd || process.cwd();
    this._loaded = common.loadManifest(this._env);
    this._manifest = this._loaded && this._loaded.manifest;
    this._dir = this._loaded && this._loaded.dir;
    this._repo = null;
    this._keys = null;
    this._written = new Set();
    this._reasons = new Set();
    this._lastError = null;
    this._seen = 0;
  }

  _guard(fn) {
    try { return fn(); } catch (e) {
      this._reasons.add('ADAPTER_ERROR');
      process.stderr.write('[do-it-gate] adapter error: ' + ((e && e.message) || e) + '\n');
      return undefined;
    }
  }

  onInit(vitest) {
    this._guard(() => {
      const root = vitest && vitest.config && vitest.config.root;
      if (root) this._cwd = root;
      this._vitest = vitest || null;
    });
  }

  // A31 (R2-B): vitest's own snapshot path (a `resolveSnapshotPath` in the config included); null => the default layout.
  _snapshotPathOf(m) {
    const v = this._vitest;
    if (!v || !v.snapshot || typeof v.snapshot.resolvePath !== 'function') return null;
    const config = m && m.project && m.project.serializedConfig;
    return (p) => {
      const r = v.snapshot.resolvePath(p, { config });
      if (typeof r !== 'string' || !r) throw new Error('snapshot path unavailable');
      return r;
    };
  }

  _on() {
    return !!(this._manifest && this._manifest.store_dir);
  }

  _load() {
    if (this._keys !== null) return;
    this._repo = common.repoRootOf(this._cwd);
    const keys = common.readJson(path.join(this._dir, 'keys.json'));
    this._keys = new Map();
    this._runner = KNOWN_RUNNER;
    this._hasKeys = !!(keys && Array.isArray(keys.files));
    if (this._hasKeys) {
      if (keys.runner && typeof keys.runner === 'object') this._runner = keys.runner;
      for (const f of keys.files) if (f && typeof f.file === 'string') this._keys.set(f.file, f);
    }
    this._decision = new Map();
    const dec = common.readJson(path.join(this._dir, 'decision.json'));
    this._unclaimed = common.unclaimedOf(dec);
    for (const d of dec && Array.isArray(dec.files) ? dec.files : []) {
      if (d && typeof d.file === 'string' && typeof d.key_now === 'string') this._decision.set(d.file, d);
    }
    this._selected = common.readJson(path.join(this._dir, 'selected.json'));
    this._redaction = common.redactionSet(this._manifest, this._env, this._repo);
    this._tokens = common.envFileTokens(this._manifest);
  }

  _runnerLine() {
    const r = this._runner || KNOWN_RUNNER;
    return common.runnerLine(r.name || 'vitest', r.version || '-', r.argv || []);
  }

  // => {key, components} | {mismatch: true} | null. The spine's key (decision.json key_now) is authoritative; the adapter
  // composes its own over the same entry and a difference is KEY_MISMATCH (D6). Without a spine key the own key is used.
  _keyFor(file, entry, relearned) {
    const own = common.composeKey(this._manifest.lines, common.adapterLinesOf(this._manifest, this._runnerLine(), entry, this._unclaimed));
    const given = this._decision.get(file);
    if (!relearned && given && this._keys.has(file) && !this._keys.get(file).unknown) {
      if (own.key && own.key !== given.key_now) return { mismatch: true };
      return { key: given.key_now, components: given.components && typeof given.components === 'object' ? given.components : common.componentsOf(own.lines) };
    }
    if (!own.key) return null;
    return { key: own.key, components: common.componentsOf(own.lines) };
  }

  _base(type, file, k) {
    const m = this._manifest;
    return {
      schema: common.ROW_SCHEMA, type, run_id: m.run_id, at: new Date().toISOString(), file, leg: m.leg, scope: m.scope,
      key: k.key, components: k.components, clean: !!m.clean, tree_dirty: Array.isArray(m.dirty) && m.dirty.length > 0,
    };
  }

  _append(row) {
    try {
      common.appendRow(this._manifest.store_dir, row, path.join(this._dir, 'rows.jsonl'));
      return true;
    } catch {
      this._reasons.add('ROW_WRITE_FAILED');
      this._lastError = new Error('ROW_WRITE_FAILED');
      process.stderr.write('[do-it-gate] row write failed\n');
      return false;
    }
  }

  _fileOf(m) {
    return common.realRel(this._repo, m.moduleId).rel;
  }

  // Only a module with a recorded closure (a sidecar the pre-run helper turned into a known keys.json entry) has a key
  // before it runs, so only such a module gets a start row.
  onTestModuleStart(m) {
    this._guard(() => {
      if (!this._on()) return;
      this._load();
      const file = this._fileOf(m);
      const entry = this._keys.get(file);
      if (!entry || entry.unknown) return;
      const mark = 'start\0' + file;
      if (this._written.has(mark)) return;
      const k = this._keyFor(file, entry);
      if (!k) return;
      if (k.mismatch) { this._reasons.add('KEY_MISMATCH'); return; }
      this._written.add(mark);
      this._append(this._base('start', file, k));
    });
  }

  _sidecar(entry, key) {
    try {
      common.writeJsonAtomic(path.join(this._manifest.store_dir, 'closures', closure.sidecarName(this._manifest, entry.file)), closure.sidecarOf(this._manifest, entry, key));
    } catch { /* a missing sidecar only costs a re-run */ }
  }

  onTestModuleEnd(m) {
    this._guard(() => {
      this._seen++;
      if (!this._on()) return;
      this._load();
      const file = this._fileOf(m);
      const mark = 'finish\0' + file;
      if (this._written.has(mark)) return;
      const s = shapeOf(m);
      let result = classify(s);
      let execError = s.errors.length > 0;
      let text = result === 'FAIL' ? failureText(m, s) : '';
      const testPath = common.realRel(this._repo, m.moduleId).abs;
      let entry = null;
      try {
        const c = closure.closureOf(testPath, { repo: this._repo, manifest: this._manifest, graph: closure.graphOf(m), env: this._env, snapshotPath: this._snapshotPathOf(m) });
        entry = closure.entryOf(testPath, c, { repo: this._repo, manifest: this._manifest });
      } catch (e) {
        // D12: the walk threw. A module that would be PASS becomes never reusable: a SKIPPED row with exec_error, a failure
        // side file, no sidecar. A module that already is not PASS keeps its own result.
        if (result === 'PASS') {
          this._reasons.add('CLOSURE_UNAVAILABLE');
          result = 'SKIPPED';
          execError = true;
          text = 'closure unavailable: ' + ((e && e.message) || e);
        }
        entry = { file, class: 'WIDE', deps: [common.depHash(this._repo, testPath, this._tokens)], unknown: true, unresolved: 0 };
      }
      const known = this._keys.get(file);
      let relearned = false;
      if (!entry.unknown && known && !known.unknown) {
        const d = this._compare(known, entry);
        if (d === 'drift') {
          // a member the key was taken over changed while the run was going: no finish row, the next run learns the new sidecar
          this._reasons.add('KEY_DRIFT');
          this._sidecar(entry, null);
          return;
        }
        relearned = d === 'shape';
      }
      // a stale sidecar costs a re-run, never a failed gate: when the closure changed shape (an import added or dropped,
      // every shared member unchanged) the row is keyed over the closure the run actually saw, and the sidecar is re-learned
      const k = this._keyFor(file, entry, relearned);
      if (!k) return;
      if (k.mismatch) { this._reasons.add('KEY_MISMATCH'); return; }
      const row = this._base('finish', file, k);
      row.result = result;
      row.retried = s.retried;
      row.counts = countsOf(s);
      row.exec_error = execError;
      let ms = 0;
      try { ms = Number(m.diagnostic().duration) || 0; } catch { ms = 0; }
      row.duration_ms = Math.max(0, Math.round(ms));
      row.failure_ref = null;
      if (text) {
        try {
          row.failure_ref = common.writeFailure(this._manifest.store_dir, common.redact(text, this._redaction));
        } catch {
          this._reasons.add('ROW_WRITE_FAILED');
        }
      }
      this._written.add(mark);
      if (!this._append(row)) return;
      if (!entry.unknown) {
        this._sidecar(entry, k.key);
      }
    });
  }

  // => 'same' | 'shape' (the path sets differ, every shared member has the recorded bytes) | 'drift' (a shared member changed)
  _compare(known, entry) {
    const was = new Map(known.deps.map((d) => [d.path, d.sha256]));
    const now = new Map(entry.deps.map((d) => [d.path, d.sha256]));
    for (const [p, sha] of now) if (was.has(p) && was.get(p) !== sha) return 'drift';
    if (was.size !== now.size) return 'shape';
    for (const p of now.keys()) if (!was.has(p)) return 'shape';
    return 'same';
  }

  onTestRunEnd(modules, unhandledErrors, reason) {
    this._guard(() => {
      if (!this._manifest) return;
      this._load();
      const errs = Array.isArray(unhandledErrors) ? unhandledErrors : [];
      const received = Array.isArray(modules) ? modules.length : null;
      const sent = this._selected && Number.isInteger(this._selected.sent) ? this._selected.sent : null;
      if (sent !== null && received !== null && sent !== received) {
        this._reasons.add('COUNT_MISMATCH');
        this._lastError = new Error('COUNT_MISMATCH sent ' + sent + ' received ' + received);
        process.stderr.write('COUNT_MISMATCH sent ' + sent + ' received ' + received + '\n');
      }
      const interrupted = reason === 'interrupted';
      if (errs.length > 0) this._reasons.add('UNHANDLED_ERRORS');
      const all = Array.from(this._reasons);
      const taintReasons = all.filter((r) => TAINT.includes(r));
      const order = [...TAINT, 'KEY_DRIFT', 'KEY_MISMATCH', 'ROW_WRITE_FAILED', 'COUNT_MISMATCH', 'ADAPTER_ERROR', 'CLOSURE_UNAVAILABLE'];
      const first = order.find((r) => this._reasons.has(r)) || all[0] || null;
      const report = {
        schema: 'rtg-runner-report/1',
        run_id: this._manifest.run_id,
        tainted: taintReasons.length > 0,
        reason: first || (interrupted ? 'INTERRUPTED' : null),
        reasons: all.concat(interrupted && !all.includes('INTERRUPTED') ? ['INTERRUPTED'] : []),
        interrupted,
        unhandled_errors: errs.length,
        force_exited_workers: 0,
        open_handles: 0,
        sent,
        received,
        files_received: received,
        files_seen: this._seen,
      };
      common.writeJsonAtomic(path.join(this._dir, 'runner-report.json'), report);
    });
  }

  getLastError() {
    return this._lastError;
  }
}

export { DoItGateReporter };
