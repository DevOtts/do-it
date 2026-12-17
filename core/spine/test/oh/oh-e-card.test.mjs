// one-home Step E (CONTRACT 8 last bullet): `start` writes a draft OKF Session Card into the ledger.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { lintPaths, parseYamlSubset, splitFrontmatter } from '../../../../scripts/okf-lint.mjs';
import { makeCtx } from '../../src/ctx.mjs';
import { runCardWrite } from '../../src/run-card.mjs';
import { mkRepo, real, tmp } from '../helpers.mjs';

const fm = (file) => parseYamlSubset(splitFrontmatter(fs.readFileSync(file, 'utf8')).fm.lines).value;

test('T-OH-E01 [REAL] start writes <ledger>/do-it/<date>--<slug>-<id>.md: draft, outcome open, x-do-it-run, passes okf-lint --strict', () => {
  const repo = mkRepo({ commit: true });
  const r = real(repo, ['start', '--request', 'Add the "export" button: CSV & PDF']);
  assert.equal(r.code, 0, r.stdout);
  const card = r.out.ledger_card;
  assert.ok(card.startsWith(path.join(repo.dir, '.agents', 'history', 'do-it') + path.sep), card);
  assert.match(path.basename(card), /^\d{4}-\d{2}-\d{2}--add-the-export-button-csv-pdf-[0-9a-f]{4}\.md$/);
  const v = fm(card);
  assert.equal(v.type, 'Session Card');
  assert.equal(v.status, 'draft');
  assert.equal(v['x-conclude-it-outcome'], 'open');
  assert.equal(v['x-do-it-run'], r.out.run_id);
  assert.equal(v.alias, 'do-it');
  assert.equal(v.project, path.basename(repo.dir));
  assert.match(v.generated.by, /^do-it\/\d+\.\d+\.\d+$/);
  assert.equal(v.title, 'do-it run: Add the "export" button: CSV & PDF');
  const lint = lintPaths([path.join(repo.dir, '.agents', 'history')]);
  assert.deepEqual(lint.findings, []);
});

test('T-OH-E02 [REAL] DO_IT_ALIAS names the folder; a worktree run and a DO_IT_HOME run both write to the main checkout ledger', () => {
  const repo = mkRepo({ commit: true });
  const wt = path.join(tmp('dit-oh-e-'), 'wt');
  cp.execFileSync('git', ['worktree', 'add', '-q', '-b', 'wt', wt], { cwd: repo.dir, env: repo.env });
  const a = real(repo, ['start', '--request', 'one'], { DO_IT_ALIAS: 'Alias A' }, wt);
  assert.equal(a.code, 0, a.stdout);
  assert.equal(path.dirname(a.out.ledger_card), path.join(repo.dir, '.agents', 'history', 'alias-a'));
  const h = tmp('dit-oh-e-home-');
  const b = real(repo, ['start', '--request', 'two'], { DO_IT_HOME: h });
  assert.equal(path.dirname(b.out.ledger_card), path.join(repo.dir, '.agents', 'history', 'do-it'), 'the ledger ignores DO_IT_HOME');
  assert.ok(!fs.existsSync(path.join(wt, '.agents')));
});

test('T-OH-E03 an existing card is never overwritten; DO_IT_LEDGER_CARD=0 writes none; a broken ledger never fails start', () => {
  const repo = mkRepo({ commit: true });
  const ctx = makeCtx({ cwd: repo.dir, env: repo.env });
  const state = { run_id: 'r-20261217-100000-abcd', request: 'same', preset: null, created_at: '2026-12-17T10:00:00Z' };
  const first = runCardWrite(ctx, state, null);
  assert.ok(first.card && !first.existed);
  fs.writeFileSync(first.card, 'edited by conclude-it\n');
  const again = runCardWrite(ctx, state, null);
  assert.equal(again.existed, true);
  assert.equal(fs.readFileSync(first.card, 'utf8'), 'edited by conclude-it\n');

  const off = mkRepo({ commit: true });
  const r = real(off, ['start', '--request', 'x'], { DO_IT_LEDGER_CARD: '0' });
  assert.equal(r.code, 0);
  assert.equal(r.out.ledger_card, undefined);
  assert.ok(!fs.existsSync(path.join(off.dir, '.agents')));

  const broken = mkRepo({ commit: true });
  fs.writeFileSync(path.join(broken.dir, '.agents'), 'a file where the ledger folder should be\n');
  const s = real(broken, ['start', '--request', 'x']);
  assert.equal(s.code, 0, s.stdout);
  assert.equal(s.out.outcome, 'STARTED');
  assert.ok(s.out.ledger_card_error);
});

test('T-OH-E04 [REAL] a secret value in the request never reaches the tracked card', () => {
  const repo = mkRepo({ commit: true });
  const secret = 'sk-live-0123456789abcdefSECRET';
  fs.mkdirSync(path.join(repo.dir, '.secrets'));
  fs.writeFileSync(path.join(repo.dir, '.secrets', 'API_KEY'), secret + '\n');
  const r = real(repo, ['start', '--request', 'rotate key ' + secret + ' today']);
  assert.equal(r.code, 0, r.stdout);
  const text = fs.readFileSync(r.out.ledger_card, 'utf8');
  assert.ok(!text.includes(secret), text);
  assert.ok(!r.out.ledger_card.includes(secret.toLowerCase()), 'not in the file name either: ' + r.out.ledger_card);
});

test('T-OH-E05 [REAL] start reports DO_IT_RUN_ID and exports it into DO_IT_ENV_FILE when the host names one', () => {
  const repo = mkRepo({ commit: true });
  const envFile = path.join(tmp('dit-oh-envf-'), 'env.sh');
  fs.writeFileSync(envFile, 'export DO_IT_SESSION_ENV=X\n');
  const r = real(repo, ['start', '--request', 'x'], { DO_IT_ENV_FILE: envFile });
  assert.equal(r.code, 0, r.stdout);
  assert.deepEqual(r.out.env, { DO_IT_RUN_ID: r.out.run_id });
  const sourced = cp.spawnSync('bash', ['-c', '. "$1"; printf %s "$DO_IT_RUN_ID"', 'x', envFile], { encoding: 'utf8' }).stdout;
  assert.equal(sourced, r.out.run_id);
  const plain = real(mkRepo({ commit: true }), ['start', '--request', 'y']);
  assert.equal(plain.out.env_file, undefined);
});

// Interop with conclude-it: its ledger-card.mjs closes the stub found by x-do-it-run (DO_IT_RUN_ID). Point
// DO_IT_CONCLUDE_CARD at that script to run this; skipped otherwise.
test('T-OH-E06 [REAL] conclude-it ledger-card upgrade closes the stub this spine wrote', (t) => {
  const script = process.env.DO_IT_CONCLUDE_CARD;
  if (!script || !fs.existsSync(script)) return t.skip('IMPLEMENTED-NOT-VERIFIED: DO_IT_CONCLUDE_CARD not set');
  const repo = mkRepo({ commit: true });
  const r = real(repo, ['start', '--request', 'interop run'], { DO_IT_ALIAS: 'alias-t' });
  const body = path.join(tmp('dit-oh-body-'), 'body.md');
  fs.writeFileSync(body, '# interop run\n\nClosed by the interop test.\n');
  const env = { ...repo.env, DO_IT_RUN_ID: r.out.run_id, CLAUDE_CODE_SESSION_ID: 'interop-not-the-stub' };
  const c = cp.spawnSync(process.execPath, [script, 'upgrade', '--repo', repo.dir, '--status', 'concluded', '--body-file', body, '--alias', 'alias-t'], { env, encoding: 'utf8' });
  assert.equal(c.status, 0, c.stdout + c.stderr);
  const cards = fs.readdirSync(path.join(repo.dir, '.agents/history/alias-t')).filter((f) => f.endsWith('.md'));
  assert.deepEqual(cards, [path.basename(r.out.ledger_card)], 'the stub was upgraded in place, not duplicated');
  const v = fm(r.out.ledger_card);
  assert.equal(v['x-do-it-run'], r.out.run_id);
  assert.equal(v['x-conclude-it-outcome'], 'concluded');
  assert.notEqual(v.status, 'draft');
  assert.deepEqual(lintPaths([r.out.ledger_card]).findings.filter((x) => x.level === 'error'), []);
});
