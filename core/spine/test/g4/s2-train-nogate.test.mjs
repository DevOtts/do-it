// Release hardening (do-it 1.3.0, CONTRACT A24): the `gate-train` step of the feature and drain presets must close as a
// visible skip in every repository that declares no gate, not only in one whose target branch is `main`. Before the fix a
// repository on another branch with no origin (TRAIN_NO_BRANCH) or a folder outside git (TRAIN_NO_REPO) left the step
// row OPEN and `gate conclude` refused the run. A declared gate keeps the strict target.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { baseEnv, tmp } from '../helpers.mjs';
import { git, planSlices, real, row, setMode, train, trainFile, trainRepo } from './s2-helpers.mjs';

const SKIP = '[skip] on_train_complete: no gate declared';
const mergedSlices = (repo) => repo.heads.map((h, i) => ({ id: 'S' + (i + 1), head: h }));

// a no-gate train repository moved off `main`, with no remote-tracking ref left
function offMainRepo(t, gate) {
  const repo = trainRepo(t, { gate, slices: 1 });
  git(repo, ['branch', '-m', 'main', 'trunk']);
  git(repo, ['update-ref', '-d', 'refs/remotes/origin/main']);
  return repo;
}

function closeAllBut(repo, keep) {
  const file = path.join(repo.doIt, 'finish-line.json');
  const fl = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.mkdirSync(path.join(repo.dir, 'proof'), { recursive: true });
  fs.writeFileSync(path.join(repo.dir, 'proof', 'ok.txt'), 'ok\n');
  for (const r of fl.rows) if (r.run_id === repo.runId && !keep.includes(r.id)) Object.assign(r, { state: 'DONE', evidence: 'proof/ok.txt' });
  fs.writeFileSync(file, JSON.stringify(fl, null, 2) + '\n');
}

test('T-S2-05b no gate, a branch other than main and no origin: TRAIN_SKIPPED on the current branch, rows DONE, conclude and --check-tree pass', { timeout: 120000 }, (t) => {
  const repo = offMainRepo(t, null);
  planSlices(repo, [{ id: 'S1', head: git(repo, ['rev-parse', 'HEAD']) }]);
  const r = train(repo);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_SKIPPED');
  assert.ok(r.stdout.includes(SKIP), r.stdout);
  const rec = trainFile(repo);
  assert.equal(rec.branch, 'trunk');
  assert.equal(rec.tree_sha, git(repo, ['rev-parse', 'HEAD^{tree}']));
  assert.equal(rec.verdict_line, SKIP);
  assert.equal(row(repo, 'gate-train').state, 'DONE');
  assert.equal(row(repo, 'gate-train:' + repo.runId).state, 'DONE');
  const chk = train(repo, ['--check-tree', 'HEAD']);
  assert.equal(chk.code, 0, chk.stdout + chk.stderr);
  assert.equal(chk.out.outcome, 'TRAIN_SKIPPED');
  assert.equal(chk.out.branch, 'trunk');
  // with no gate nothing waits on merged ancestry: a slice with no head_sha does not hold the step open (PRD-5 G-13)
  const late = offMainRepo(t, null);
  planSlices(late, [{ id: 'S1', head: null, results: [{ head_sha: null }] }]);
  const sk = train(late);
  assert.equal(sk.code, 0, sk.stdout + sk.stderr);
  assert.equal(sk.out.outcome, 'TRAIN_SKIPPED');
  assert.equal(row(late, 'gate-train').state, 'DONE');
});

test('T-S2-05e a declared gate still waits on merged ancestry: an unmerged slice is TRAIN_INCOMPLETE and the gate never starts', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t, { slices: 1 });
  planSlices(repo, [{ id: 'S1', head: null, results: [{ head_sha: null }] }]);
  const r = train(repo);
  assert.equal(r.code, 3, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_INCOMPLETE');
  assert.equal(trainFile(repo), null);
});

test('T-S2-05c no gate outside a git repository: TRAIN_SKIPPED with a null tree, the step closes and the run concludes', { timeout: 120000 }, (t) => {
  const dir = tmp('dit-nogit-');
  const home = tmp('dit-nogit-home-');
  t.after(() => { for (const d of [dir, home]) fs.rmSync(d, { recursive: true, force: true }); });
  const repo = { dir, home, env: baseEnv(home), doIt: path.join(dir, '.do-it') };
  const s = real(repo, ['start', '--preset', 'drain', '--request', 'no git here']);
  assert.equal(s.code, 0, s.stdout + s.stderr);
  repo.runId = s.out.run_id;
  assert.equal(real(repo, ['next', '--run', repo.runId]).code, 0);
  closeAllBut(repo, ['gate-train']);
  const n = real(repo, ['next', '--run', repo.runId]);
  assert.equal(n.out.wave, 'gate-train', n.stdout);
  const r = train(repo);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_SKIPPED');
  const rec = trainFile(repo);
  assert.equal(rec.tree_sha, null);
  assert.equal(rec.branch, null);
  assert.equal(row(repo, 'gate-train').state, 'DONE');
  const c = real(repo, ['gate', 'conclude', '--run', repo.runId]);
  assert.equal(c.code, 0, c.stdout + c.stderr);
  assert.equal(c.out.outcome, 'CONCLUDED');
  // nothing to ship from outside git: --check-tree is not a pass
  const chk = train(repo, ['--check-tree', 'deadbeef']);
  assert.notEqual(chk.code, 0);
});

test('T-S2-05d a declared gate keeps the strict target: off main with no origin it is TRAIN_NO_BRANCH and nothing is written', { timeout: 120000 }, (t) => {
  const repo = offMainRepo(t, 'node -e 0');
  planSlices(repo, [{ id: 'S1', head: git(repo, ['rev-parse', 'HEAD']) }]);
  const r = train(repo);
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'TRAIN_NO_BRANCH');
  assert.equal(trainFile(repo), null);
  const withBranch = train(repo, ['--branch', 'trunk']);
  assert.equal(withBranch.code, 0, withBranch.stdout + withBranch.stderr);
  assert.equal(withBranch.out.outcome, 'TRAIN_PASSED');
});

test('T-S2-05f CP-03 F-2: a forged skip record is not trusted while settings declare the train gate (TRAIN_RECORD_MISMATCH, exit 1)', { timeout: 120000 }, (t) => {
  const repo = trainRepo(t);
  planSlices(repo, mergedSlices(repo));
  setMode(repo, 'fail');
  const r = train(repo);
  assert.equal(r.out.outcome, 'TRAIN_FAILED');
  // forge the record into a skip and the board rows into DONE with the train evidence, as the reviewer did
  const rec = trainFile(repo);
  const recPath = path.join(repo.doIt, 'runs', repo.runId, 'gate-train.json');
  fs.writeFileSync(recPath, JSON.stringify({ ...rec, verdict_line: SKIP }, null, 2) + '\n');
  const file = path.join(repo.doIt, 'finish-line.json');
  const fl = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const x of fl.rows) if (x.run_id === repo.runId && (x.id === 'gate-train' || x.id === 'gate-train:' + repo.runId)) Object.assign(x, { state: 'DONE', evidence: 'runs/' + repo.runId + '/gate-train.json', reason: null });
  fs.writeFileSync(file, JSON.stringify(fl, null, 2) + '\n');
  const chk = train(repo, ['--check-tree', 'HEAD']);
  assert.notEqual(chk.code, 0, chk.stdout + chk.stderr);
  assert.equal(chk.out.outcome, 'TRAIN_RECORD_MISMATCH');
  assert.equal(chk.code, 1);
  assert.match(chk.out.message, /gates\.on_train_complete/);
});
