// R3 / X18: do-it is host-agnostic and consumer-agnostic. No tracked file names the pilot
// consumer repo, its programs or its paths, audit evidence included (history rewritten 2026-12-23): files say "the pilot consumer repo" and reads
// paths from env (X3). Names are built from fragments so this file passes its own scan.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const j = (...p) => p.join('');
const NAMES = [
  j('eng', 'ine', '[-_ ]?', 'core'),
  j('eng', 'ine', '-', 'hq'),
  j('brain', '-(?:api|agent|docs|mcp|app|teams|runner|connectors|browser|admin|scripts|handson|dev)'),
  j('grok', 'bot'),
  j('docs', '-', 'trust'),
  j('claude', 'code', '-like'),
  j('Workspace', '/', 'Eng', 'ine'),
  j('secrets', '-', 'highway'),
  j('eng', 'ine', '-workspace'),
];
const RE = new RegExp('(' + NAMES.join('|') + ')', 'i');
export function trackedFiles(root = ROOT) {
  const r = cp.spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) return null;
  return r.stdout.split('\0').filter(Boolean);
}

export function scan(files, root = ROOT) {
  const hits = [];
  for (const f of files) {
    const p = path.join(root, f);
    let buf;
    try { buf = fs.readFileSync(p); } catch { continue; }
    if (buf.includes(0)) continue;
    const m = buf.toString('utf8').match(RE);
    if (m) hits.push(f + ': ' + m[0]);
  }
  return hits;
}

test('R3 / X18 neutral names: no tracked file names the pilot consumer repo or its programs', (t) => {
  const files = trackedFiles();
  if (!files) return t.skip('not a git checkout');
  assert.ok(files.length > 100, 'found ' + files.length + ' tracked files');
  assert.deepEqual(scan(files), []);
});

test('R3 / X18 neutral names: the scan catches a planted name, in audit/ too', () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'neutral-'));
  try {
    const planted = j('Eng', 'ine', '-', 'Core');
    fs.mkdirSync(path.join(dir, 'docs/implementation/x/audit'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs/implementation/x/audit/claims.md'), planted + ' evidence');
    fs.writeFileSync(path.join(dir, 'docs/implementation/x/PRD.md'), 'see ' + planted);
    fs.writeFileSync(path.join(dir, 'a.mjs'), "const p = '/Users/me/" + j('Work', 'space/Eng', 'ine') + "/x';");
    fs.writeFileSync(path.join(dir, 'clean.md'), 'the pilot consumer repo');
    const files = ['docs/implementation/x/audit/claims.md', 'docs/implementation/x/PRD.md', 'a.mjs', 'clean.md'];
    assert.deepEqual(scan(files, dir).map((h) => h.split(':')[0]), ['docs/implementation/x/audit/claims.md', 'docs/implementation/x/PRD.md', 'a.mjs']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
