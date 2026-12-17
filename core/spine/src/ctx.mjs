import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { doItHome, resolveProject } from '../../paths/do-it-paths.mjs';

export function realpathSafe(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

export function gitInfo(cwd, env) {
  try {
    const out = cp.execFileSync('git', ['rev-parse', '--show-toplevel', '--git-common-dir'], {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).split('\n');
    const top = realpathSafe(out[0].trim());
    const common = realpathSafe(path.resolve(cwd, out[1].trim()));
    const main = path.basename(common) === '.git' ? path.dirname(common) : top;
    return { top, main: realpathSafe(main) };
  } catch {
    return null;
  }
}

// Home rule (ruling D7, one-home CONTRACT 2): computed by core/paths/do-it-paths.mjs. DO_IT_HOME wins; else the
// main checkout of the project's git repository (so every worktree shares one .do-it/); else the project folder.
// The project is DO_IT_PROJECT_DIR (set by a host adapter) or the working directory. cwd, git and repo stay those
// of the working directory: owner checks, evidence paths and .gitignore are about where the command runs.
export function makeCtx(opts) {
  const env = opts.env || process.env;
  const cwd = realpathSafe(opts.cwd || process.cwd());
  const info = resolveProject({ cwd, env });
  const git = info.cwdGit;
  const home = doItHome({ cwd, env });
  const root = env.DO_IT_HOME ? home : (info.git ? info.git.main : info.project);
  // the checkout that holds the project's home: the working directory's own checkout when it belongs to the
  // project's repository (equal to repo when no DO_IT_PROJECT_DIR is set), else the project's checkout
  const projectRepo = info.git ? (git && git.main === info.git.main ? git.top : info.git.top) : info.project;
  return {
    cwd,
    env,
    git,
    repo: git ? git.top : cwd,
    projectRepo,
    root,
    home,
    userHome: env.HOME || os.homedir(),
    now: () => new Date().toISOString(),
  };
}
