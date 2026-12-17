// one-home CONTRACT 10.1: no writer names an old stage folder. Old prefixes may appear only in the resolver's legacy
// table, the migration code, the bundles built from them, and the files listed below with their reason.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OLD = /(^|[^\w-])\.(taskstate|plan-it|build-it-reports|fable-it-reports|review-it|deploy-it|conclude-it)(?![\w-])/;
const SCOPE = /^(core|scripts|plugins|hosts)\/|^SKILL\.md$/;
const ALLOW = new Map([
  ['core/paths/do-it-paths.mjs', 'the resolver legacy table'],
  ['core/paths/do_it_paths.py', 'the resolver legacy table (Python port)'],
  ['core/paths/vectors.json', 'legacy fixtures of the golden vectors'],
  ['plugins/do-it/lib/do-it-paths.mjs', 'mirror of the resolver'],
  ['core/spine/src/migrate.mjs', 'the older copy-only doctor --migrate'],
  ['core/spine/src/one-home.mjs', 'do-it migrate'],
  ['core/spine/do-it.mjs', 'bundle of the two above'],
  ['plugins/do-it/scripts/do-it.mjs', 'mirror of the bundle'],
  ['plugins/do-it/catalog/companion-changes.json', 'frozen v1 change catalog (history)'],
  ['plugins/do-it/catalog/companion-changes.md', 'frozen v1 change catalog (history)'],
  ['scripts/measure-fixture.mjs', 'reads the legacy layout of a test fixture folder, not a project'],
  ['hosts/engine/README.md', 'dated verification evidence'],
]);
function trackedFiles() {
  const r = cp.spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
  return r.status === 0 ? r.stdout.split('\0').filter(Boolean) : null;
}
const excluded = (f) => /(^|\/)(test|tests|fixtures)\//.test(f);

export function offenders(files, root = ROOT) {
  const hits = [];
  for (const f of files) {
    if (!SCOPE.test(f) || excluded(f) || ALLOW.has(f)) continue;
    let text;
    try { text = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
    text.split('\n').forEach((l, i) => { const m = OLD.exec(l); if (m) hits.push(f + ':' + (i + 1) + ': .' + m[2]); });
  }
  return hits;
}

test('T-OH-G01 no tracked writer outside the allowlist names an old stage folder', (t) => {
  const files = trackedFiles();
  if (!files) return t.skip('not a git checkout');
  assert.deepEqual(offenders(files), []);
  for (const f of ALLOW.keys()) assert.ok(files.includes(f), 'allowlisted file exists: ' + f);
});

test('T-OH-G02 the gate catches a planted old prefix and ignores look-alikes', () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'oh-g-'));
  try {
    fs.mkdirSync(path.join(dir, 'core', 'x'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'core/x/a.mjs'), "const d = path.join(root, '.taskstate');\n");
    fs.writeFileSync(path.join(dir, 'core/x/b.mjs'), "const s = 'my.taskstate-like and .do-it/build/state';\n");
    assert.deepEqual(offenders(['core/x/a.mjs', 'core/x/b.mjs'], dir), ['core/x/a.mjs:1: .taskstate']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
