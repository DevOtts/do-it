// F1 (known since 1.1.0): the plugin shipped without companions.json, so `doctor --install --host` failed from an
// installed copy (INSTALL_NO_COMPANIONS). The installed layout is plugins/do-it alone (git-subdir / ./plugins/do-it
// source), so the case copies only that folder, runs from an unrelated cwd with a scratch HOME, and never touches
// the repo's core/companions.json. Run: node --test tests/plugin/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const REQUIRED = ['prompt-it', 'plan-it', 'build-it', 'review-it', 'conclude-it', 'deploy-it', 'reconcile-it', 'doc-it'];

const pluginOnly = () => {
  const d = mkdtempSync(join(tmpdir(), 'f1-'));
  const plugin = join(d, 'plugin');
  cpSync(join(ROOT, 'plugins/do-it'), plugin, { recursive: true });
  mkdirSync(join(d, 'home'));
  mkdirSync(join(d, 'cwd'));
  return { d, plugin, home: join(d, 'home'), cwd: join(d, 'cwd') };
};
const run = (x, args) => {
  const env = { ...process.env, HOME: x.home };
  delete env.DO_IT_HOME;
  delete env.DO_IT_BIN_DIR;
  delete env.DO_IT_PROJECT_DIR; // a do-it session exports it, and it would point the run back at a real checkout
  return spawnSync(process.execPath, [join(x.plugin, 'scripts/do-it.mjs'), ...args], { cwd: x.cwd, encoding: 'utf8', env });
};

test('T-F1-01 the plugin ships companions.json equal to core/companions.json', () => {
  assert.deepEqual(readFileSync(join(ROOT, 'plugins/do-it/companions.json')), readFileSync(join(ROOT, 'core/companions.json')));
});

for (const host of ['claude-code', 'codex']) {
  test(`T-F1-02 doctor --install --host ${host} --dry-run works from a plugin-only copy and writes nothing`, () => {
    const x = pluginOnly();
    try {
      const r = run(x, ['doctor', '--install', '--host', host, '--dry-run']);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /INSTALL_DRY_RUN/);
      assert.doesNotMatch(r.stdout + r.stderr, /INSTALL_NO_COMPANIONS/);
      const lines = r.stdout.split('\n').filter((l) => l.startsWith('npx skills add'));
      assert.deepEqual(lines, REQUIRED.map((n) => `npx skills add DevOtts/${n} -a ${host}`));
      for (const n of ['parallel-lifecycle', 'init-it']) assert.match(r.stdout, new RegExp(`^optional: npx skills add DevOtts/${n} -a ${host}`, 'm'));
      assert.deepEqual(readdirSync(x.cwd).filter((f) => f !== '.do-it'), []);
      assert.deepEqual(readdirSync(x.home), []);
    } finally {
      rmSync(x.d, { recursive: true, force: true });
    }
  });
}

test('T-F1-03 without the shipped file the same run fails (the case can go red)', () => {
  const x = pluginOnly();
  try {
    rmSync(join(x.plugin, 'companions.json'));
    const r = run(x, ['doctor', '--install', '--host', 'codex', '--dry-run']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /INSTALL_NO_COMPANIONS/);
  } finally {
    rmSync(x.d, { recursive: true, force: true });
  }
});
