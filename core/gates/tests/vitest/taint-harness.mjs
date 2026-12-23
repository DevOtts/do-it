// Drives a reporter copy through onTestRunEnd([], [new Error('late')], 'passed') and checks that the run is tainted.
// Exit 0 and TAINT_OK when runner-report.json says tainted true; exit 1 and TAINT_MISSING otherwise (T-A3-12).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const reporterFile = process.argv[2];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a3-taint-'));
try {
  const store = path.join(dir, 'store');
  fs.mkdirSync(store);
  const manifest = { schema: 'rtg-manifest/1', run_id: 'g-20261218T101500Z-ab12', scope: 'push', leg: 'unit', clean: false, lines: [], tree: 'a'.repeat(64), dirty: [], store_dir: store, env_names: [], env_files: [] };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  const { default: Reporter } = await import(pathToFileURL(reporterFile).href);
  const rep = new Reporter({ env: { DO_IT_GATE_MANIFEST: path.join(dir, 'manifest.json') }, cwd: dir });
  rep.onTestRunEnd([], [new Error('late')], 'passed');
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'runner-report.json'), 'utf8'));
  if (report.tainted !== true) {
    process.stdout.write('TAINT_MISSING tainted=' + report.tainted + ' reason=' + report.reason + '\n');
    process.exitCode = 1;
  } else {
    process.stdout.write('TAINT_OK reason=' + report.reason + '\n');
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
