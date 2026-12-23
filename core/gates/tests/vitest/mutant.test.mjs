import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { HERE, REPORTER, VT_ADAPTER, cleanup, tmpDir } from './helpers.mjs';

after(cleanup);
const HARNESS = path.join(HERE, 'taint-harness.mjs');
const LINE = "if (errs.length > 0) this._reasons.add('UNHANDLED_ERRORS');";

test('T-A3-12 a reporter copy that ignores unhandledErrors makes the harness exit 1 with TAINT_MISSING; the original exits 0', () => {
  const dir = tmpDir('a3-mutant-');
  fs.cpSync(VT_ADAPTER, dir, { recursive: true });
  const src = fs.readFileSync(path.join(dir, 'reporter.mjs'), 'utf8');
  assert.equal(src.split(LINE).length, 2, 'the taint line the mutant removes exists exactly once');
  fs.writeFileSync(path.join(dir, 'reporter.mjs'), src.replace(LINE, '/* mutant: unhandled errors ignored */'));
  const bad = cp.spawnSync(process.execPath, [HARNESS, path.join(dir, 'reporter.mjs')], { encoding: 'utf8' });
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /TAINT_MISSING/);
  const good = cp.spawnSync(process.execPath, [HARNESS, REPORTER], { encoding: 'utf8' });
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /TAINT_OK reason=UNHANDLED_ERRORS/);
  console.log('T-A3-12 mutant: exit 1 ' + bad.stdout.trim() + ' ; original: exit 0 ' + good.stdout.trim());
});
