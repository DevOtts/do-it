import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { HERE, PLUGIN, cleanup, needReal, tmpDir } from './helpers.mjs';

after(cleanup);

const HARNESS = path.join(HERE, 'controller-only-harness.mjs');

function harness(adapterDir) {
  const args = [HARNESS, ...(adapterDir ? ['--adapter-dir', adapterDir] : [])];
  return cp.spawnSync(process.execPath, args, { encoding: 'utf8', env: process.env, timeout: 300000 });
}

test('T-A2-12 [REAL] the controller-only harness fails on a plugin copy without the controller guard and passes on the original', (t) => {
  if (!needReal(t)) return;
  const dir = tmpDir('a2-mutant-');
  const src = fs.readFileSync(PLUGIN, 'utf8');
  const guard = 'return not hasattr(config, "workerinput")  # CONTROLLER-GUARD';
  assert.ok(src.includes(guard), 'the guard line the mutant removes exists exactly once');
  assert.equal(src.split(guard).length, 2);
  fs.writeFileSync(path.join(dir, 'do_it_gate.py'), src.replace(guard, 'return True  # mutant: guard removed'));
  const bad = harness(dir);
  assert.equal(bad.status, 1, 'mutant must fail: ' + bad.stdout + bad.stderr);
  assert.ok(bad.stdout.includes('DUPLICATE_ROWS'), bad.stdout);
  const good = harness();
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.ok(good.stdout.includes('CONTROLLER_ONLY_OK'), good.stdout);
  console.log('T-A2-12 mutant: exit 1 ' + bad.stdout.split('\n')[0].slice(0, 120) + ' ; original: exit 0');
});
