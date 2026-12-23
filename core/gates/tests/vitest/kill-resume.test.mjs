import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { NEVER, TESTS, cleanup, mkVtRepo, needReal, runListFiles, runVitest } from './helpers.mjs';

after(cleanup);

test('T-A3-08 [REAL] a vitest config edit changes all 8 keys; SIGKILL after 4 finish rows, then resume: the run list is 8 minus the non-NEVER finish rows, holds t8, ends with a fresh row for each', async (t) => {
  const real = needReal(t);
  if (!real) return;
  const repo = mkVtRepo({ real });
  const seed = await runVitest(repo, { real });
  assert.equal(seed.code, 0, seed.stdout + seed.stderr);
  const cfg = path.join(repo.dir, 'vitest.config.ts');
  fs.writeFileSync(cfg, fs.readFileSync(cfg, 'utf8') + '\n// edited: a CORE change, every key moves\n');
  const killed = await runVitest(repo, {
    real, env: { FIXTURE_SLOW_MS: '350' }, killWhen: (c) => c.rows().filter((r) => r.type === 'finish').length >= 4, timeoutMs: 120000,
  });
  assert.equal(killed.killed, true);
  assert.equal(killed.list.length, 8, 'the config edit invalidates every file: all 8 selected');
  const done = killed.rows.filter((r) => r.type === 'finish' && r.result === 'PASS');
  const nonNever = done.filter((r) => r.file !== NEVER).length;
  assert.ok(done.length >= 4 && nonNever >= 4 && nonNever <= 7, 'finish rows at the kill: ' + done.length + ' (' + nonNever + ' non-NEVER)');
  const resumed = await runVitest(repo, { real, resume: true });
  assert.equal(resumed.code, 0, resumed.stdout + resumed.stderr);
  const list = runListFiles(resumed);
  assert.equal(list.length, 8 - nonNever, 'run list size is 8 minus the non-NEVER finish rows (' + nonNever + ')');
  assert.ok(list.includes(NEVER), 'the NEVER file is always listed');
  assert.deepEqual(resumed.finishes.map((r) => r.file).sort(), list, 'a fresh finish row for every listed file');
  assert.ok(resumed.finishes.every((r) => r.result === 'PASS'));
  const finished = new Set(done.map((r) => r.file));
  for (const f of TESTS) if (f !== NEVER && finished.has(f)) assert.ok(!list.includes(f), f + ' finished before the kill and is reused, not re-run');
  assert.equal(resumed.decideCalls, 1);
  console.log('T-A3-08 non-NEVER finish rows at kill ' + nonNever + '; resumed run list ' + list.length + ' (' + (8 - nonNever) + ')');
});
