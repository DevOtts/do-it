// one-home CONTRACT 7: scripts/okf-lint.mjs checks the family's OKF v0.3 profile. Good fixtures pass, every bad
// fixture fails with its own code, and the YAML subset reads what the family writes.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { lintPaths, lintText, parseYamlSubset, splitFrontmatter } from '../../scripts/okf-lint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FX = path.join(ROOT, 'tests', 'catalog', 'okf-fixtures');
const LINT = path.join(ROOT, 'scripts', 'okf-lint.mjs');
const run = (...a) => cp.spawnSync(process.execPath, [LINT, ...a], { encoding: 'utf8' });

test('T-OKF-01 good bundle passes; a README in a walked folder only warns; passed as a file it is an error; --strict fails on warnings', () => {
  const r = run(path.join(FX, 'good', 'bundle'), '--json');
  assert.equal(r.status, 0, r.stdout);
  const j = JSON.parse(r.stdout);
  assert.equal(j.files, 6);
  assert.equal(j.errors, 0);
  assert.deepEqual(j.findings.map((x) => [path.basename(x.file), x.level, x.code]), [['README.md', 'warning', 'NOT_A_CONCEPT']]);
  assert.equal(run(path.join(FX, 'good', 'bundle'), '--strict').status, 1);
  const readme = run(path.join(FX, 'good', 'bundle', 'README.md'));
  assert.equal(readme.status, 1);
  assert.match(readme.stdout, /ERROR .*NOT_A_CONCEPT/);
  const card = run(path.join(FX, 'good', 'bundle', 'cards', '2026-12-17--paths.md'), '--strict');
  assert.equal(card.status, 0, card.stdout);
  assert.equal(run('--bogus').status, 2);
});

test('T-OKF-02 every bad fixture fails with its own code', () => {
  const r = lintPaths([path.join(FX, 'bad')]);
  const codes = (f) => r.findings.filter((x) => x.file.endsWith(f)).map((x) => x.code).sort();
  assert.deepEqual(codes('bad/not-line-1.md'), ['FM_NOT_AT_LINE_1']);
  assert.deepEqual(codes('bad/unterminated.md'), ['FM_UNTERMINATED']);
  assert.deepEqual(codes('bad/parse.md'), ['FM_PARSE']);
  assert.deepEqual(codes('bad/duplicate.md'), ['FM_DUPLICATE_KEY']);
  assert.deepEqual(codes('bad/type-empty.md'), ['TYPE_EMPTY']);
  assert.deepEqual(codes('bad/colon-value.md'), ['FM_PARSE']);
  assert.deepEqual(codes('bad/b/index.md'), ['RESERVED_AS_CONCEPT', 'RESERVED_FRONTMATTER']);
  assert.deepEqual(codes('bad/b/log.md'), ['RESERVED_FRONTMATTER']);
  assert.deepEqual(codes('bad/b/nested/index.md'), ['RESERVED_FRONTMATTER']);
  assert.deepEqual(codes('bad/b/nested/log.md'), ['LOG_HEADING', 'LOG_ORDER']);
  assert.equal(run(path.join(FX, 'bad')).status, 1);
});

test('T-OKF-03 the YAML subset reads flow maps, block lists of maps, quoted strings, block scalars and core-schema scalars', () => {
  const text = fs.readFileSync(path.join(FX, 'good', 'bundle', 'cards', '2026-12-17--paths.md'), 'utf8');
  const v = parseYamlSubset(splitFrontmatter(text).fm.lines).value;
  assert.equal(v.type, 'Session Card');
  assert.equal(v.title, 'Ship the paths resolver');
  assert.deepEqual(v.tags, ['do-it', 'one-home']);
  assert.deepEqual(v.generated, { by: 'do-it/1.2.0', at: '2026-12-17T10:00:00Z' });
  assert.deepEqual(v.sources, [{ id: 'contract', resource: 'docs/implementation/one-home/CONTRACT.md' }, { id: 'spec', resource: 'https://okf.md' }]);
  assert.deepEqual(v.verified, [{ by: 'process:okf-lint', at: '2026-12-17T11:00:00Z' }]);
  assert.equal(v.date, '2026-12-17', 'YAML 1.2 core schema: a date stays a string');
  assert.equal(v['x-do-it-notes'], 'multi-line text\nkept as is\n');
  const s = (y) => parseYamlSubset(y.split('\n').map((t, i) => ({ n: i + 1, text: t }))).value;
  assert.deepEqual(s('a: 1\nb: true\nc: ~\nd: "0.3"\ne: 0.3\nf: it\'s # comment\ng: [x, "y, z", { k: v }]'), { a: 1, b: true, c: null, d: '0.3', e: 0.3, f: "it's", g: ['x', 'y, z', { k: 'v' }] });
  assert.deepEqual(s('m:\n  n:\n    - 1\n    - two\nl:\n- a\n- b'), { m: { n: [1, 'two'] }, l: ['a', 'b'] });
  assert.deepEqual(s("q: 'it''s'\nw: [a,\n  b]"), { q: "it's", w: ['a', 'b'] });
});

test('T-OKF-04 profile warnings: non-lifecycle status, superseded_by without deprecated, verified event without at, unquoted okf_version', () => {
  const codes = (t, role = 'concept') => lintText(t, role).map((x) => x.code);
  assert.deepEqual(codes('---\ntype: Session Card\nstatus: shipped-closed\n---\n'), ['STATUS_NOT_LIFECYCLE']);
  assert.deepEqual(codes('---\ntype: X\nsuperseded_by: /a.md\n---\n'), ['SUPERSEDED_WITHOUT_DEPRECATED']);
  assert.deepEqual(codes('---\ntype: X\nverified: { by: "human:a" }\n---\n'), ['VERIFIED_EVENT']);
  assert.deepEqual(codes('---\ntype: X\ngenerated: { at: "2026-01-01" }\n---\n'), ['GENERATED_NO_BY']);
  assert.deepEqual(codes('---\nokf_version: 0.3\n---\n# a\n', 'root-index'), ['OKF_VERSION_UNQUOTED']);
  assert.deepEqual(codes('---\nokf_version: "0.3"\n---\n# a\n', 'root-index'), []);
  assert.deepEqual(codes('\uFEFF---\ntype: X\n---\n'), ['FM_NOT_AT_LINE_1']);
  assert.deepEqual(codes('---\ntype: X\nstatus: deprecated\nsuperseded_by: /b.md\n---\n'), []);
});

test('T-OKF-05 the plugin ships a byte-identical copy of okf-lint', () => {
  assert.ok(fs.readFileSync(LINT).equals(fs.readFileSync(path.join(ROOT, 'plugins', 'do-it', 'scripts', 'okf-lint.mjs'))));
});
