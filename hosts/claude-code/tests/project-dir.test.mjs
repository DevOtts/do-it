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

test('T-OH-H01 CLAUDE_PROJECT_DIR inside git becomes DO_IT_PROJECT_DIR, shell-quoted; a plain folder is not exported (A5)', () => {
  const p = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dit-pdir-q-'))), "a dir", "it's");
  fs.mkdirSync(p, { recursive: true });
  const plain = run({ CLAUDE_PROJECT_DIR: p, DO_IT_PROJECT_DIR: undefined });
  assert.equal(plain.code, 0);
  assert.ok(!plain.text.includes('DO_IT_PROJECT_DIR'), 'a non-git folder is never exported');
  cp.execFileSync('git', ['init', '-q', p]);
  const r = run({ CLAUDE_PROJECT_DIR: p, DO_IT_PROJECT_DIR: undefined });
  assert.equal(r.code, 0);
  assert.match(r.text, /export DO_IT_SESSION_ENV=CLAUDE_CODE_SESSION_ID/);
  assert.equal(r.sourced, p);
});

test('T-OH-H02 a DO_IT_PROJECT_DIR already set is kept; no project folder writes no line', () => {
  const kept = run({ CLAUDE_PROJECT_DIR: '/x', DO_IT_PROJECT_DIR: '/mine' });
  assert.ok(!kept.text.includes('DO_IT_PROJECT_DIR'));
  const none = run({ CLAUDE_PROJECT_DIR: undefined, DO_IT_PROJECT_DIR: undefined });
  assert.match(none.text, /^export DO_IT_SESSION_ENV=CLAUDE_CODE_SESSION_ID\nexport DO_IT_ENV_FILE='[^']+env\.sh'\n$/);
});

test('T-OH-H03 [REAL] both hooks hand a git CLAUDE_PROJECT_DIR to the spine as DO_IT_PROJECT_DIR (a value already set wins; a plain folder is not handed on)', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dit-pdir-hk-')));
  const rec = path.join(dir, 'rec.jsonl');
  const stub = path.join(dir, 'spine.mjs');
  fs.writeFileSync(stub, "import fs from 'node:fs'; fs.appendFileSync(process.env.REC, JSON.stringify({ args: process.argv.slice(2, 4), p: process.env.DO_IT_PROJECT_DIR || null }) + '\\n'); process.stdout.write('{}');\n");
  const env = { ...process.env, DO_IT_SPINE: stub, REC: rec };
  for (const k of Object.keys(env)) if (k === 'DO_IT_PROJECT_DIR' || k === 'CLAUDE_PROJECT_DIR') delete env[k];
  const hooks = path.dirname(HOOK);
  const fire = (name, extra) => cp.spawnSync(process.execPath, [path.join(hooks, name)], { cwd: dir, input: JSON.stringify({ cwd: dir, session_id: 's1', tool_name: 'Agent', tool_input: {} }), env: { ...env, ...extra }, encoding: 'utf8' });
  const proj = path.join(dir, 'proj');
  cp.execFileSync('git', ['init', '-q', proj]);
  const plainDir = path.join(dir, 'plain');
  fs.mkdirSync(plainDir);
  fire('pretooluse-ceiling.mjs', { CLAUDE_PROJECT_DIR: proj });
  fire('stop-gate.mjs', { CLAUDE_PROJECT_DIR: proj });
  fire('pretooluse-ceiling.mjs', { CLAUDE_PROJECT_DIR: proj, DO_IT_PROJECT_DIR: '/mine' });
  fire('pretooluse-ceiling.mjs', {});
  fire('pretooluse-ceiling.mjs', { CLAUDE_PROJECT_DIR: plainDir });
  const calls = fs.readFileSync(rec, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(calls.map((c) => [c.args.join(' '), c.p]), [['gate ceiling', proj], ['gate stop', proj], ['gate ceiling', '/mine'], ['gate ceiling', null], ['gate ceiling', null]], 'A5: a plain folder is not handed on');
  const m = await import(path.join(hooks, '_spine.mjs'));
  assert.equal(m.spineEnv({}).DO_IT_PROJECT_DIR, undefined);
});
