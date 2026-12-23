// Fixture gate command for the S2 cases. Usage: node train-cmd.mjs FXDIR. The behaviour comes from FXDIR/mode:
// pass (prints a FRESH line, exit 0), fail (prints a FAIL line, exit 1), silent (exit 0, prints nothing),
// silent-fail (exit 2, prints nothing), sleep (writes FXDIR/ready with its pid, then waits). Every start is recorded
// in FXDIR/ran.jsonl with the cwd, HEAD, the README text and the do-it environment the command sees.
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const modeFile = path.join(dir, 'mode');
const mode = fs.existsSync(modeFile) ? fs.readFileSync(modeFile, 'utf8').trim() : 'pass';
let head = null;
try { head = cp.execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { head = null; }
const queueDir = process.env.HOME ? path.join(process.env.HOME, '.do-it', 'queue', 'holders') : null;
let holders = [];
try { holders = fs.readdirSync(queueDir).map((n) => JSON.parse(fs.readFileSync(path.join(queueDir, n), 'utf8'))); } catch { holders = []; }
const rec = {
  mode,
  pwd: process.cwd(),
  head,
  readme: fs.existsSync('README.md') ? fs.readFileSync('README.md', 'utf8') : null,
  node_modules: fs.existsSync('node_modules'),
  scope: process.env.DO_IT_GATE_SCOPE === undefined ? null : process.env.DO_IT_GATE_SCOPE,
  holder_env: process.env.DO_IT_GATE_HOLDER === undefined ? null : process.env.DO_IT_GATE_HOLDER,
  labels: holders.map((h) => h.label),
  pid: process.pid,
};
fs.appendFileSync(path.join(dir, 'ran.jsonl'), JSON.stringify(rec) + '\n');
if (mode === 'pass') {
  console.log('[FRESH train: 12/12 files · reused 0 from 0 runs · ran 12 · run=g-20261106T100000Z-ab12]');
} else if (mode === 'fail') {
  console.log('[FAIL train: 3 failed · run=g-20261106T110000Z-cd34]');
  process.exitCode = 1;
} else if (mode === 'silent-fail') {
  process.exitCode = 2;
} else if (mode === 'sleep') {
  fs.writeFileSync(path.join(dir, 'ready'), String(process.pid));
  setInterval(() => {}, 1000);
}
