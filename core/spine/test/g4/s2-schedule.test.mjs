// Epic S2, the push and nightly stages and the schedule printer (T-S2-13, T-S2-14, T-S2-17, T-S2-18). Every case
// runs the built bundle against a throwaway repository, a sandboxed HOME and the real gate queue; a queue that
// cannot admit (memory pressure in the signals fixture, a 1 s timeout) is the stub queue that exits 3.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { NORMAL, TRAIN_CMD, WARN, ranRecords, real, setMode, setSignals, trainRepo, writeJsonFile } from './s2-helpers.mjs';

const cmd = (repo) => 'node ' + JSON.stringify(TRAIN_CMD) + ' ' + JSON.stringify(repo.fx);
const stages = (repo, gates) => writeJsonFile(path.join(repo.dir, '.do-it', 'settings.json'), { gates });
const WARNING = '[warn] nightly: gate command has no --clean; a nightly is meant to run clean';

function listTree(dir) {
  const out = [];
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d).sort(); } catch { return; }
    for (const n of names) {
      const f = path.join(d, n);
      const st = fs.lstatSync(f);
      out.push(path.relative(dir, f) + ' ' + st.size + ' ' + st.mtimeMs);
      if (st.isDirectory()) walk(f);
    }
  };
  walk(dir);
  return out.join('\n');
}

test('T-S2-13 nightly: skip when null, the --clean warning, the command exit, exit 3 when the queue times out', { timeout: 180000 }, (t) => {
  const repo = trainRepo(t, { gate: null, global: { gates: { queue: { timeout_s: 1 } } } });
  stages(repo, { nightly: null });
  const skipped = real(repo, ['gate', 'nightly']);
  assert.equal(skipped.code, 0, skipped.stdout + skipped.stderr);
  assert.equal(skipped.out.outcome, 'GATE_SKIP_NO_GATE');
  assert.ok(skipped.stdout.includes('[skip] nightly: no gate declared'), skipped.stdout);
  assert.deepEqual(ranRecords(repo), []);

  stages(repo, { nightly: cmd(repo) });
  const passed = real(repo, ['gate', 'nightly']);
  assert.equal(passed.code, 0, passed.stdout + passed.stderr);
  assert.ok(passed.stdout.includes(WARNING) || passed.stderr.includes(WARNING), passed.stdout + passed.stderr);
  assert.equal(ranRecords(repo).length, 1);
  setMode(repo, 'fail');
  const failed = real(repo, ['gate', 'nightly']);
  assert.equal(failed.code, 1, failed.stdout + failed.stderr);
  assert.ok(failed.stdout.includes(WARNING) || failed.stderr.includes(WARNING));

  setMode(repo, 'pass');
  stages(repo, { nightly: cmd(repo) + ' --clean' });
  const clean = real(repo, ['gate', 'nightly']);
  assert.equal(clean.code, 0, clean.stdout + clean.stderr);
  assert.ok(!clean.stdout.includes('[warn]') && !clean.stderr.includes('[warn]'), clean.stdout + clean.stderr);
  assert.equal(ranRecords(repo).length, 3);

  setSignals(repo, WARN);
  const timedOut = real(repo, ['gate', 'nightly']);
  assert.equal(timedOut.code, 3, timedOut.stdout + timedOut.stderr);
  assert.equal(timedOut.out.outcome, 'GATE_WAIT_TIMEOUT');
  assert.equal(ranRecords(repo).length, 3, 'the command must not start when the queue never admits it');
});

test('T-S2-14 R15: schedule --print prints the plist and the crontab line and installs nothing', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t, { gate: null });
  const stubs = path.join(repo.aux, 'bin');
  const calls = path.join(repo.aux, 'calls.log');
  fs.mkdirSync(stubs, { recursive: true });
  for (const name of ['launchctl', 'crontab']) fs.writeFileSync(path.join(stubs, name), '#!/bin/sh\necho "' + name + ' $@" >> ' + JSON.stringify(calls) + '\n', { mode: 0o755 });
  const before = listTree(repo.home);
  const r = real(repo, ['gate', 'schedule', '--print'], { PATH: stubs + path.delimiter + process.env.PATH });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  for (const needle of ['com.devotts.do-it.nightly', 'gate nightly', 'StartCalendarInterval', '0 3 * * *']) assert.ok(r.stdout.includes(needle), needle);
  assert.equal(fs.existsSync(calls), false, 'launchctl or crontab was called');
  assert.equal(fs.existsSync(path.join(repo.home, 'Library', 'LaunchAgents')), false);
  assert.equal(listTree(repo.home), before);
  const usage = real(repo, ['gate', 'schedule']);
  assert.equal(usage.code, 1);
});

test('T-S2-17 G-13 for push: a null on_push is a visible skip with the queue untouched; a declared one runs under push:{repo}', { timeout: 180000 }, (t) => {
  const repo = trainRepo(t, { gate: null, global: { gates: { queue: { timeout_s: 1 } } } });
  stages(repo, { on_push: null });
  const skipped = real(repo, ['gate', 'push']);
  assert.equal(skipped.code, 0, skipped.stdout + skipped.stderr);
  assert.equal(skipped.out.outcome, 'GATE_SKIP_NO_GATE');
  assert.ok(skipped.stdout.includes('[skip] on_push: no gate declared'));
  assert.equal(fs.existsSync(path.join(repo.home, '.do-it', 'queue')), false, 'the queue must have zero calls');
  assert.deepEqual(ranRecords(repo), []);

  stages(repo, { on_push: cmd(repo) });
  const passed = real(repo, ['gate', 'push']);
  assert.equal(passed.code, 0, passed.stdout + passed.stderr);
  const [rec] = ranRecords(repo);
  assert.deepEqual(rec.labels, ['push:' + path.basename(repo.dir)]);
  setMode(repo, 'fail');
  const failed = real(repo, ['gate', 'push']);
  assert.equal(failed.code, 1, failed.stdout + failed.stderr);
  assert.equal(ranRecords(repo).length, 2);

  setMode(repo, 'pass');
  setSignals(repo, WARN);
  const timedOut = real(repo, ['gate', 'push']);
  assert.equal(timedOut.code, 3, timedOut.stdout + timedOut.stderr);
  assert.equal(timedOut.out.outcome, 'GATE_WAIT_TIMEOUT');
  assert.equal(ranRecords(repo).length, 2);
  setSignals(repo, NORMAL);
});

test('T-S2-18 A9: nightly sets DO_IT_GATE_SCOPE=nightly on its child (overwriting the caller); push sets no scope', { timeout: 180000 }, (t) => {
  const repo = trainRepo(t, { gate: null });
  stages(repo, { nightly: cmd(repo) + ' --clean', on_push: cmd(repo) });
  assert.equal(real(repo, ['gate', 'nightly']).code, 0);
  assert.equal(real(repo, ['gate', 'push']).code, 0);
  assert.equal(real(repo, ['gate', 'nightly'], { DO_IT_GATE_SCOPE: 'push' }).code, 0);
  const [nightly, push, overwritten] = ranRecords(repo);
  assert.equal(nightly.scope, 'nightly');
  assert.equal(push.scope, null);
  assert.equal(overwritten.scope, 'nightly');
});
