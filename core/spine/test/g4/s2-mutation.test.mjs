// T-S2-16: the completeness guard can fail. A copy of the sources whose detection reads slice DONE as merged lets the
// unmerged-slice fixture of T-S2-02 reach TRAIN_PASSED; the original refuses it.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { CORE_DIR, tmp } from '../helpers.mjs';
import { commitFile, git, planSlices, ranRecords, real, runBin, train, trainRepo } from './s2-helpers.mjs';

function mutatedBundle(t) {
  const dir = tmp('dit-s2-mut-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(CORE_DIR, path.join(dir, 'core'), { recursive: true, filter: (src) => !/[\\/](test|tests|\.git|node_modules)([\\/]|$)/.test(src) && !src.endsWith('do-it.mjs') });
  const file = path.join(dir, 'core', 'spine', 'src', 'gate-train.mjs');
  const text = fs.readFileSync(file, 'utf8');
  const anchor = 'for (const s of state.slices || []) {\n';
  assert.ok(text.includes(anchor), 'detection loop not found');
  fs.writeFileSync(file, text.replace(anchor, anchor + "    if (s.status === 'DONE') { slices.push({ slice_id: s.id, merged: true, head_sha: null, reason: null }); continue; }\n"));
  cp.execFileSync(process.execPath, [path.join(dir, 'core', 'spine', 'build.mjs')], { stdio: 'ignore' });
  return path.join(dir, 'core', 'spine', 'do-it.mjs');
}

function unmergedFixture(repo) {
  git(repo, ['checkout', '-q', '-b', 'side']);
  const side = commitFile(repo, 'side.txt', 'side\n', 'side work');
  git(repo, ['checkout', '-q', 'main']);
  planSlices(repo, [{ id: 'S1', head: repo.heads[0] }, { id: 'S2', head: repo.heads[1] }, { id: 'S3', head: side }]);
}

test('T-S2-16 the mutated detection passes an unmerged train and runs the gate; the original refuses it', { timeout: 240000 }, (t) => {
  const bin = mutatedBundle(t);
  const bad = trainRepo(t);
  unmergedFixture(bad);
  const mutated = runBin(bin, bad, ['gate', 'train', '--run', bad.runId]);
  assert.equal(mutated.out.outcome, 'TRAIN_PASSED', 'the mutation must defeat the guard: ' + mutated.stdout + mutated.stderr);
  assert.equal(ranRecords(bad).length, 1, 'the marker exists against the copy');

  const good = trainRepo(t);
  unmergedFixture(good);
  const original = train(good);
  assert.equal(original.code, 3, original.stdout + original.stderr);
  assert.equal(original.out.outcome, 'TRAIN_INCOMPLETE');
  assert.equal(ranRecords(good).length, 0, 'the marker is absent against the original');
});
