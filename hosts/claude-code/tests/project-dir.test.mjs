// one-home CONTRACT 2: the SessionStart hook maps the host project folder to DO_IT_PROJECT_DIR for the Bash tool.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'session-env.mjs');

function run(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dit-pdir-'));
  const file = path.join(dir, 'env.sh');
  fs.writeFileSync(file, '');
  const env = { ...process.env, CLAUDE_ENV_FILE: file, ...extra };
  for (const k of Object.keys(extra)) if (extra[k] === undefined) delete env[k];
  const r = cp.spawnSync(process.execPath, [HOOK], { env, encoding: 'utf8' });
  const text = fs.readFileSync(file, 'utf8');
  const sourced = cp.spawnSync('bash', ['-c', '. "$1"; printf %s "$DO_IT_PROJECT_DIR"', 'x', file], { encoding: 'utf8', env: { PATH: process.env.PATH } }).stdout;
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, text, sourced };
}

test('T-OH-H01 CLAUDE_PROJECT_DIR becomes DO_IT_PROJECT_DIR, shell-quoted', () => {
  const p = "/tmp/a dir/it's";
  const r = run({ CLAUDE_PROJECT_DIR: p, DO_IT_PROJECT_DIR: undefined });
  assert.equal(r.code, 0);
  assert.match(r.text, /export DO_IT_SESSION_ENV=CLAUDE_CODE_SESSION_ID/);
  assert.equal(r.sourced, p);
});

test('T-OH-H02 a DO_IT_PROJECT_DIR already set is kept; no project folder writes no line', () => {
  const kept = run({ CLAUDE_PROJECT_DIR: '/x', DO_IT_PROJECT_DIR: '/mine' });
  assert.ok(!kept.text.includes('DO_IT_PROJECT_DIR'));
  const none = run({ CLAUDE_PROJECT_DIR: undefined, DO_IT_PROJECT_DIR: undefined });
  assert.equal(none.text, 'export DO_IT_SESSION_ENV=CLAUDE_CODE_SESSION_ID\n');
});
