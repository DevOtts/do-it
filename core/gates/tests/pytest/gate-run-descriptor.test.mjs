import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { gateRunDescEnv, gateRunDescriptor } from '../../../spine/src/gate-run.mjs';
import { gitEnv, REPO_ROOT } from '../helpers.mjs';
import { ADAPTERS, cleanup, mkPyRepo, needReal } from './helpers.mjs';

after(cleanup);

test('A2-descriptor adapter.json: the spine reads it, every declared file exists, env puts the adapter directory first on PYTHONPATH', () => {
  const found = gateRunDescriptor({ env: { DO_IT_GATE_ADAPTERS: ADAPTERS }, cwd: REPO_ROOT }, 'pytest');
  assert.ok(!found.missing, JSON.stringify(found));
  assert.equal(found.desc.runner, 'pytest');
  assert.deepEqual(found.desc.inject, ['-p', 'do_it_gate']);
  const env = gateRunDescEnv(found, { PYTHONPATH: '/x/y' });
  assert.equal(env.PYTHONPATH, found.dir + path.delimiter + '/x/y');
  assert.equal(env.PYTHONDONTWRITEBYTECODE, '1');
  assert.deepEqual(gateRunDescEnv({ desc: {}, dir: '/a' }, {}), {}, 'a descriptor with no env adds nothing (jest, vitest)');
});

test('A2-descriptor [REAL] `do-it gate run --runner pytest` end to end: fresh, then composed with exit 0 although pytest collected nothing', (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkPyRepo();
  const env = { ...gitEnv(repo.home), PYTHONDONTWRITEBYTECODE: '1' };
  const run = () => cp.spawnSync(process.execPath, [path.join(REPO_ROOT, 'core', 'spine', 'do-it.mjs'), 'gate', 'run', '--scope', 'edit', '--runner', 'pytest', '--', real.python, '-m', 'pytest', '-q', '-n', '2'], {
    cwd: repo.dir, env, encoding: 'utf8', timeout: 240000,
  });
  const first = run();
  assert.equal(first.status, 0, first.stdout.slice(-600) + first.stderr.slice(-600));
  assert.match(first.stdout, /\[FRESH edit: 13\/13 files PASS/);
  const second = run();
  assert.equal(second.status, 0, second.stdout.slice(-600) + second.stderr.slice(-600));
  assert.match(second.stdout, /\[COMPOSED edit: 13\/13 files PASS · 13 reused/);
  assert.ok(!fs.readdirSync(path.join(REPO_ROOT, 'core', 'gates', 'adapters', 'pytest')).includes('__pycache__'), 'no bytecode in the adapter directory');
  console.log('A2-descriptor ' + second.stdout.split('\n').find((l) => l.startsWith('[COMPOSED')));
});
