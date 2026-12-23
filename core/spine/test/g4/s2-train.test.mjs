// Epic S2, the train gate: detection, scratch worktree, outcome files, failure and review cap, park-and-wake,
// deploy tree check (T-S2-01..12). Every case runs the built bundle in a child process against a throwaway
// git repository, a sandboxed HOME and the real gate queue (admission is fed by the DO_IT_GATE_SIGNALS fixture).
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { makeCtx } from '../../src/ctx.mjs';
import { packAppend } from '../../src/pack.mjs';
import {
  BIN, FAIL_LINE, NORMAL, PASS_LINE, WARN, alive, commitFile, events, git, gitCommonDir, planSlices, ranRecords, real, row, runDir,
  setMode, setSignals, tipTree, train, trainFile, trainRepo, waitFor, wakeHook, worktrees, writeJsonFile,
} from './s2-helpers.mjs';

const mergedSlices = (repo) => repo.heads.map((h, i) => ({ id: 'S' + (i + 1), head: h }));

// a commit that is on no branch the train targets
function unmergedHead(repo) {
  git(repo, ['checkout', '-q', '-b', 'side']);
  const sha = commitFile(repo, 'side.txt', 'side\n', 'side work');
  git(repo, ['checkout', '-q', 'main']);
  return sha;
}

test('T-S2-01 three merged slices: the gate runs in a scratch worktree and TRAIN_PASSED writes the §2.6 file and the board row', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  planSlices(repo, mergedSlices(repo));
  const r = train(repo);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_PASSED');
  const rec = trainFile(repo);
  assert.deepEqual(Object.keys(rec).sort(), ['at', 'branch', 'source_runs', 'tree_sha', 'verdict_line']);
  assert.deepEqual(rec.source_runs, ['g-20261106T100000Z-ab12']);
  assert.equal(rec.verdict_line, PASS_LINE);
  assert.equal(rec.branch, 'main');
  assert.equal(rec.tree_sha, tipTree(repo));
  const runRow = row(repo, 'gate-train:' + repo.runId);
  assert.equal(runRow.state, 'DONE');
  assert.equal(runRow.evidence, 'runs/' + repo.runId + '/gate-train.json');
  assert.equal(row(repo, 'gate-train').state, 'DONE');
  const ran = ranRecords(repo);
  assert.equal(ran.length, 1);
  assert.ok(ran[0].pwd.startsWith(path.join(gitCommonDir(repo), 'do-it', 'gate-wt') + path.sep), ran[0].pwd);
  assert.equal(ran[0].head, git(repo, ['rev-parse', 'refs/remotes/origin/main']));
  assert.equal(worktrees(repo).length, 1);
});

test('T-S2-02 [REAL] G-14: slice DONE is not merged: an unmerged head_sha is TRAIN_INCOMPLETE and the gate never starts', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  const side = unmergedHead(repo);
  planSlices(repo, [{ id: 'S1', head: repo.heads[0] }, { id: 'S2', head: repo.heads[1] }, { id: 'S3', head: side }]);
  const r = train(repo);
  assert.equal(r.code, 3, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_INCOMPLETE');
  assert.deepEqual(r.out.incomplete.map((s) => [s.slice_id, s.reason]), [['S3', 'head_sha not on main']]);
  assert.ok(r.out.say.some((l) => l.includes('S3') && l.includes('head_sha not on main')), r.stdout);
  assert.deepEqual(ranRecords(repo), []);
  assert.equal(trainFile(repo), null);
  assert.equal(fs.existsSync(path.join(gitCommonDir(repo), 'do-it', 'gate-wt')), false);
});

test('T-S2-03 a null head_sha and a result with no head_sha field are both "no head_sha recorded"', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  planSlices(repo, [
    { id: 'S1', head: repo.heads[0] },
    { id: 'S2', results: [{ head_sha: null }] },
    { id: 'S3', results: [{ note: 'no head field at all' }] },
  ]);
  const r = train(repo);
  assert.equal(r.code, 3, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_INCOMPLETE');
  assert.deepEqual(r.out.incomplete.map((s) => [s.slice_id, s.reason]), [['S2', 'no head_sha recorded'], ['S3', 'no head_sha recorded']]);
  assert.deepEqual(ranRecords(repo), []);
});

test('T-S2-04 the owner train-closed answer closes an incomplete train only when it came by reply, never by default', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  const side = unmergedHead(repo);
  planSlices(repo, [{ id: 'S1', head: repo.heads[0] }, { id: 'S2', head: side }]);
  const ctx = makeCtx({ cwd: repo.dir, env: repo.env });
  const [q] = packAppend(ctx, repo.runId, [{ kind: 'train-closed', text: 'Slice S2 is on no merged branch. Close the train without it?', options: ['closed', 'wait'], recommendation: 'wait', default: 'closed', reversible: true }]);
  const pack = JSON.parse(fs.readFileSync(path.join(runDir(repo), 'owner-pack.json'), 'utf8'));
  const answer = (source) => writeJsonFile(path.join(runDir(repo), 'answers.json'), { pack_id: pack.pack_id, answers: [{ n: q.n, answer: 'closed', source, free_text: false }], pending: [], complete: true });
  answer('default');
  const first = train(repo);
  assert.equal(first.code, 3, first.stdout + first.stderr);
  assert.equal(first.out.outcome, 'TRAIN_INCOMPLETE');
  assert.deepEqual(ranRecords(repo), []);
  answer('reply');
  const second = train(repo);
  assert.equal(second.code, 0, second.stdout + second.stderr);
  assert.equal(second.out.outcome, 'TRAIN_PASSED');
  assert.equal(ranRecords(repo).length, 1);
});

test('T-S2-05 no gate declared: TRAIN_SKIPPED, the visible skip line, the file still written, no worktree', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t, { gate: null });
  planSlices(repo, mergedSlices(repo));
  const r = train(repo);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_SKIPPED');
  assert.ok(r.stdout.includes('[skip] on_train_complete: no gate declared'), r.stdout);
  const rec = trainFile(repo);
  assert.equal(rec.verdict_line, '[skip] on_train_complete: no gate declared');
  assert.deepEqual(rec.source_runs, []);
  assert.equal(row(repo, 'gate-train').state, 'DONE');
  assert.equal(row(repo, 'gate-train:' + repo.runId).state, 'DONE');
  assert.equal(fs.existsSync(path.join(gitCommonDir(repo), 'do-it', 'gate-wt')), false);
  assert.deepEqual(ranRecords(repo), []);
});

test('T-S2-06 a failing gate command is TRAIN_FAILED: row BLOCKED with the verdict line, step row OPEN, event, no worktree left', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  planSlices(repo, mergedSlices(repo));
  setMode(repo, 'fail');
  const r = train(repo);
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_FAILED');
  const runRow = row(repo, 'gate-train:' + repo.runId);
  assert.equal(runRow.state, 'BLOCKED');
  assert.equal(runRow.reason, FAIL_LINE);
  assert.equal(row(repo, 'gate-train').state, 'OPEN');
  assert.equal(events(repo).filter((e) => e.event === 'gate_train_failed').length, 1);
  assert.equal(worktrees(repo).length, 1);
  assert.deepEqual(fs.readdirSync(path.join(gitCommonDir(repo), 'do-it', 'gate-wt')), []);
});

test('T-S2-07 after TRAIN_FAILED a fixed command reaches TRAIN_PASSED; the failed-round count stays 1', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  planSlices(repo, mergedSlices(repo));
  setMode(repo, 'fail');
  assert.equal(train(repo).out.outcome, 'TRAIN_FAILED');
  setMode(repo, 'pass');
  const r = train(repo);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_PASSED');
  assert.equal(row(repo, 'gate-train:' + repo.runId).state, 'DONE');
  assert.equal(row(repo, 'gate-train').state, 'DONE');
  const evs = events(repo).map((e) => e.event).filter((e) => e.startsWith('gate_train_'));
  assert.deepEqual(evs, ['gate_train_gating', 'gate_train_failed', 'gate_train_gating', 'gate_train_passed']);
  assert.equal(evs.filter((e) => e === 'gate_train_failed').length, 1);
});

test('T-S2-08 the review cap: with max_rounds 2 the second failure is ESCALATED with a review-cap owner question', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t, { settings: { review: { max_rounds: 2 } } });
  planSlices(repo, mergedSlices(repo));
  setMode(repo, 'fail');
  const first = train(repo);
  assert.equal(first.code, 1, first.stdout + first.stderr);
  assert.equal(first.out.outcome, 'TRAIN_FAILED');
  const second = train(repo);
  assert.equal(second.code, 2, second.stdout + second.stderr);
  assert.equal(second.out.outcome, 'ESCALATED');
  assert.equal(second.out.status, 'ESCALATED');
  const state = JSON.parse(fs.readFileSync(path.join(runDir(repo), 'state.json'), 'utf8'));
  assert.equal(state.status, 'ESCALATED');
  const pack = JSON.parse(fs.readFileSync(path.join(runDir(repo), 'owner-pack.json'), 'utf8'));
  const caps = pack.questions.filter((q) => q.kind === 'review-cap');
  assert.equal(caps.length, 1);
  assert.ok(caps[0].text.includes('gate-train') && caps[0].text.includes(repo.runId), caps[0].text);
  const runRow = row(repo, 'gate-train:' + repo.runId);
  assert.equal(runRow.state, 'PARKED');
  assert.equal(runRow.owner_question, caps[0].text);
  const next = real(repo, ['next', '--run', repo.runId]);
  assert.equal(next.out.reason, 'escalated');
});

test('T-S2-09 G-10 consumer: a queue WAIT-TIMEOUT parks the run and wakes it; it is neither a failure nor incomplete', { timeout: 180000 }, (t) => {
  const repo = trainRepo(t, { signals: WARN, global: { gates: { queue: { timeout_s: 1 } } } });
  planSlices(repo, mergedSlices(repo));
  const wake = wakeHook(repo);
  const env = { DO_IT_HOST_WAKE: wake.file };
  const first = train(repo, [], env);
  assert.equal(first.code, 3, first.stdout + first.stderr);
  assert.equal(first.out.outcome, 'GATE_WAIT_TIMEOUT');
  assert.equal(first.out.status, 'PARKED');
  assert.equal(JSON.parse(fs.readFileSync(path.join(runDir(repo), 'state.json'), 'utf8')).status, 'PARKED');
  assert.equal(JSON.parse(fs.readFileSync(path.join(runDir(repo), 'park.json'), 'utf8')).reason, 'gate_queue_wait_timeout');
  assert.equal(wake.calls().length, 1);
  assert.equal(events(repo).filter((e) => e.event === 'gate_train_failed').length, 0);
  assert.deepEqual(ranRecords(repo), []);
  assert.equal(trainFile(repo), null);
  assert.equal(worktrees(repo).length, 1);
  setSignals(repo, NORMAL);
  const resumed = real(repo, ['resume', '--run', repo.runId, '--force'], env);
  assert.equal(resumed.out.outcome, 'RESUMED', resumed.stdout + resumed.stderr);
  const second = train(repo, [], env);
  assert.equal(second.code, 0, second.stdout + second.stderr);
  assert.equal(second.out.outcome, 'TRAIN_PASSED');
  assert.equal(wake.calls().length, 1);
});

test('T-S2-10 [REAL] R11: the gate sees the clean target commit in a scratch worktree, never the dirty checkout; no residue after pass, fail and SIGTERM; a lockfile difference blocks', { timeout: 300000 }, async (t) => {
  const repo = trainRepo(t);
  fs.writeFileSync(path.join(repo.dir, 'package-lock.json'), '{"lockfileVersion":3,"a":1}\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'lock']);
  git(repo, ['update-ref', 'refs/remotes/origin/main', 'main']);
  repo.heads.push(git(repo, ['rev-parse', 'HEAD']));
  planSlices(repo, mergedSlices(repo));
  const sha = git(repo, ['rev-parse', 'refs/remotes/origin/main']);
  fs.mkdirSync(path.join(repo.dir, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(repo.dir, 'node_modules', 'marker.txt'), 'dep\n');
  fs.appendFileSync(path.join(repo.dir, 'README.md'), 'UNCOMMITTED EDIT\n');
  const wtRoot = path.join(gitCommonDir(repo), 'do-it', 'gate-wt');

  const pass = train(repo);
  assert.equal(pass.code, 0, pass.stdout + pass.stderr);
  assert.equal(pass.out.outcome, 'TRAIN_PASSED');
  const [a] = ranRecords(repo);
  assert.ok(a.pwd.startsWith(wtRoot + path.sep), a.pwd);
  assert.equal(a.head, sha);
  assert.ok(!a.readme.includes('UNCOMMITTED EDIT'), 'the uncommitted edit leaked into the scratch tree');
  assert.equal(a.node_modules, true);
  assert.ok(!trainFile(repo).verdict_line.includes('WORKING TREE'));
  assert.equal(worktrees(repo).length, 1);

  setMode(repo, 'fail');
  assert.equal(train(repo).out.outcome, 'TRAIN_FAILED');
  assert.equal(worktrees(repo).length, 1);

  setMode(repo, 'sleep');
  fs.rmSync(path.join(repo.fx, 'ready'), { force: true });
  const child = cp.spawn(process.execPath, [BIN, 'gate', 'train', '--run', repo.runId, '--json'], { cwd: repo.dir, env: repo.env, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } });
  const closed = new Promise((res) => child.on('close', (code, signal) => res({ code, signal })));
  await waitFor(() => fs.existsSync(path.join(repo.fx, 'ready')), 60000, 'the sleeping gate command');
  const sleeper = Number(fs.readFileSync(path.join(repo.fx, 'ready'), 'utf8'));
  assert.equal(worktrees(repo).length, 2);
  child.kill('SIGTERM');
  const end = await closed;
  assert.equal(end.code, 143, JSON.stringify(end));
  assert.equal(worktrees(repo).length, 1);
  await waitFor(() => !alive(sleeper), 20000, 'the gate command to be ended');
  assert.deepEqual(fs.readdirSync(wtRoot), []);

  setMode(repo, 'pass');
  fs.rmSync(path.join(repo.fx, 'ran.jsonl'));
  fs.writeFileSync(path.join(repo.dir, 'package-lock.json'), '{"lockfileVersion":3,"a":2}\n');
  const blocked = train(repo);
  assert.equal(blocked.code, 1, blocked.stdout + blocked.stderr);
  assert.equal(blocked.out.outcome, 'TRAIN_BLOCKED');
  assert.deepEqual(blocked.out.lockfiles, ['package-lock.json']);
  assert.deepEqual(ranRecords(repo), []);
  assert.equal(worktrees(repo).length, 1);
});

test('T-S2-11 --check-tree: passes only for the gated tree; a new tip, a failed record and a skip record', { timeout: 180000 }, (t) => {
  const repo = trainRepo(t);
  planSlices(repo, mergedSlices(repo));
  assert.equal(train(repo).out.outcome, 'TRAIN_PASSED');
  const t1 = tipTree(repo);
  const ok = train(repo, ['--check-tree', t1]);
  assert.equal(ok.code, 0, ok.stdout + ok.stderr);
  assert.equal(ok.out.outcome, 'TRAIN_PASSED');
  commitFile(repo, 'later.txt', 'a new commit landed\n', 'later');
  git(repo, ['update-ref', 'refs/remotes/origin/main', 'main']);
  const t2 = tipTree(repo);
  assert.notEqual(t1, t2);
  for (const asked of [t1, t2]) {
    const bad = train(repo, ['--check-tree', asked]);
    assert.equal(bad.code, 1, bad.stdout + bad.stderr);
    assert.equal(bad.out.outcome, 'TRAIN_TREE_MISMATCH');
  }
  setMode(repo, 'fail');
  assert.equal(train(repo).out.outcome, 'TRAIN_FAILED');
  const failed = train(repo, ['--check-tree', t2]);
  assert.equal(failed.code, 1, failed.stdout + failed.stderr);
  assert.equal(failed.out.outcome, 'TRAIN_NOT_PASSED');

  const skip = trainRepo(t, { gate: null });
  planSlices(skip, mergedSlices(skip));
  assert.equal(train(skip).out.outcome, 'TRAIN_SKIPPED');
  const skipped = train(skip, ['--check-tree', tipTree(skip)]);
  assert.equal(skipped.code, 0, skipped.stdout + skipped.stderr);
  assert.equal(skipped.out.outcome, 'TRAIN_SKIPPED');
  const none = trainRepo(t);
  planSlices(none, mergedSlices(none));
  const never = train(none, ['--check-tree', tipTree(none)]);
  assert.equal(never.code, 1);
  assert.equal(never.out.outcome, 'TRAIN_NOT_PASSED');
});

test('T-S2-12 adversarial: a FAILED record edited to read as a pass at the current tree is TRAIN_RECORD_MISMATCH', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  planSlices(repo, mergedSlices(repo));
  setMode(repo, 'fail');
  assert.equal(train(repo).out.outcome, 'TRAIN_FAILED');
  const file = path.join(runDir(repo), 'gate-train.json');
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  writeJsonFile(file, { ...rec, verdict_line: PASS_LINE, source_runs: ['g-20261106T100000Z-ab12'], tree_sha: tipTree(repo) });
  const r = train(repo, ['--check-tree', tipTree(repo)]);
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_RECORD_MISMATCH');
  assert.equal(row(repo, 'gate-train:' + repo.runId).state, 'BLOCKED');
});
