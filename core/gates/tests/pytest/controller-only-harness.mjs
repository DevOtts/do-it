#!/usr/bin/env node
// Controller-only harness (epic A2, T-A2-02 and T-A2-12): runs the fixture under `-n 3 --dist load` through the plugin
// in --adapter-dir and checks that every file has exactly one start row and one finish row. Prints DUPLICATE_ROWS and
// exits 1 when a worker wrote a row; prints CONTROLLER_ONLY_OK and exits 0 otherwise. Needs DO_IT_REAL_PYTHON.
import { cleanup, mkPyRepo, realPython, runPytest } from './helpers.mjs';

const i = process.argv.indexOf('--adapter-dir');
const adapterDir = i >= 0 ? process.argv[i + 1] : undefined;
const python = realPython();
if (!python) {
  process.stdout.write('IMPLEMENTED-NOT-VERIFIED: DO_IT_REAL_PYTHON is unset or its target is missing\n');
  process.exit(2);
}
let code = 0;
try {
  const repo = mkPyRepo();
  const res = await runPytest(repo, { real: { python }, adapterDir });
  const count = (rows, f) => rows.filter((r) => r.file === f).length;
  const files = Array.from(new Set(res.rows.filter((r) => r.file).map((r) => r.file)));
  const dup = files.filter((f) => count(res.starts, f) > 1 || count(res.finishes, f) > 1);
  const out = { files: files.length, starts: res.starts.length, finishes: res.finishes.length, duplicates: dup, workers: res.report && res.report.workers };
  if (dup.length || res.starts.length !== files.length || res.finishes.length !== files.length) {
    process.stdout.write('DUPLICATE_ROWS ' + JSON.stringify(out) + '\n');
    code = 1;
  } else {
    process.stdout.write('CONTROLLER_ONLY_OK ' + JSON.stringify(out) + '\n');
  }
} finally {
  cleanup();
}
process.exit(code);
