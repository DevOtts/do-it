#!/usr/bin/env node
// SessionStart hook. The spine is host-agnostic: it reads the session id from DO_IT_SESSION_ID or from
// the variables DO_IT_SESSION_ENV names. This hook is the host's half: it exports that one name into
// the Bash tool's environment (CLAUDE_ENV_FILE), so `do-it start` records the owning session with no
// flag and no export from the user. Only the NAME is written; the id is read live, so after /clear
// the new id is the one `do-it resume` sees. Never fails the session.
//
// one-home CONTRACT 2: the host's project folder (CLAUDE_PROJECT_DIR) becomes DO_IT_PROJECT_DIR, the anchor
// every *-it stage resolves its .do-it/ home from; exported only when it is a git checkout (amendment A5), and a
// nested or sibling repo keeps its own home. A DO_IT_PROJECT_DIR the user already set is kept.
import { appendFileSync } from 'node:fs';
import { findConcludeCli, inGitCheckout } from './_spine.mjs';

export const SESSION_VAR = 'CLAUDE_CODE_SESSION_ID';
export const PROJECT_VAR = 'CLAUDE_PROJECT_DIR';

export function shellQuote(v) {
  return "'" + String(v).replace(/'/g, "'\\''") + "'";
}

// DO_IT_ENV_FILE: the spine appends `export DO_IT_RUN_ID=<id>` to it at `do-it start`, so conclude-it and the
// stages see the run id in every later Bash command of the session.
export function envLines(env) {
  const lines = [`export DO_IT_SESSION_ENV=${SESSION_VAR}`];
  if (env.CLAUDE_ENV_FILE && !env.DO_IT_ENV_FILE) lines.push(`export DO_IT_ENV_FILE=${shellQuote(env.CLAUDE_ENV_FILE)}`);
  // A5: only when the project folder is inside a git checkout (never a plain workspace parent)
  if (env[PROJECT_VAR] && !env.DO_IT_PROJECT_DIR && inGitCheckout(env[PROJECT_VAR])) lines.push(`export DO_IT_PROJECT_DIR=${shellQuote(env[PROJECT_VAR])}`);
  // `do-it migrate --ledger` runs conclude-it's CLI; the host knows where its plugins are installed, the spine does not
  if (!env.DO_IT_CONCLUDE_CLI) {
    const cli = findConcludeCli(env);
    if (cli) lines.push(`export DO_IT_CONCLUDE_CLI=${shellQuote(cli)}`);
  }
  return lines.join('\n') + '\n';
}

try {
  const file = process.env.CLAUDE_ENV_FILE;
  if (file) appendFileSync(file, envLines(process.env));
} catch { /* a missing env file must not block the session */ }
process.exit(0);
