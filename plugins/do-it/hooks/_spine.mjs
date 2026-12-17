// Shared by the two hooks. This directory is mirrored on its own into the plugin, so it imports
// nothing outside itself. The spine is reached as a command: DO_IT_SPINE (a script run with node,
// used by tests), else the plugin copy, else the in-repo bundle.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// The plugin root: a folder that exists as long as the hook does (CP-03 R5-S1-M11 spawns the spine from it).
export const PLUGIN_ROOT = join(HERE, '..');

export function spineScript() {
  if (process.env.DO_IT_SPINE) return process.env.DO_IT_SPINE;
  const candidates = [join(HERE, '..', 'scripts', 'do-it.mjs'), join(HERE, '..', '..', '..', 'core', 'spine', 'do-it.mjs')];
  return candidates.find((p) => existsSync(p));
}

// Returns { exit, json, overflow } ; json is null when stdout is not JSON or the spine is unreachable.
// CP-03 R6-S1-L2: the spine's answer may be large (a board of thousands of rows), so the buffer is 64 MiB,
// not spawnSync's 1 MiB; an answer longer still is reported as `overflow` rather than as no answer.
export const SPINE_MAX_BUFFER = 64 * 1024 * 1024;

// one-home CONTRACT 2: the spine anchors its home to DO_IT_PROJECT_DIR. Hooks get the host's project folder as
// CLAUDE_PROJECT_DIR, so they hand it on (a DO_IT_PROJECT_DIR already set wins) and resolve the same home as the
// commands the session ran through the Bash tool (session-env.mjs exports it there).
// Amendment A5: only a project folder inside a git checkout is handed on. A session opened at a plain parent folder
// that holds many repos (a workspace) must not collect every repo's state in the parent's .do-it/.
export function inGitCheckout(dir) {
  if (!dir) return false;
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
  return r.status === 0 && !!(r.stdout || '').trim();
}

export function spineEnv(env) {
  if (env.CLAUDE_PROJECT_DIR && !env.DO_IT_PROJECT_DIR && inGitCheckout(env.CLAUDE_PROJECT_DIR)) return { ...env, DO_IT_PROJECT_DIR: env.CLAUDE_PROJECT_DIR };
  return env;
}

export function callSpine(args, cwd) {
  const script = spineScript();
  if (!script) return { exit: null, json: null };
  const r = spawnSync(process.execPath, [script, ...args], { cwd: cwd || process.cwd(), env: spineEnv(process.env), encoding: 'utf8', timeout: 20000, maxBuffer: SPINE_MAX_BUFFER });
  if (r.error && r.error.code === 'ENOBUFS') return { exit: r.status, json: null, overflow: true };
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* not JSON */ }
  return { exit: r.status, json };
}

export function readStdinJson() {
  try { return JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}
