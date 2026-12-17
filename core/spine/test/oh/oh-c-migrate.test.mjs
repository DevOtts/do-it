// one-home Step C: `do-it migrate` (CONTRACT 6) on scratch git repos, through the built single file.
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { stageDirActive } from '../../../paths/do-it-paths.mjs';
import { ohGitignore } from '../../src/one-home.mjs';
import { mkRepo, real, tmp } from '../helpers.mjs';

function put(dir, rel, text) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}
const git = (repo, ...a) => cp.execFileSync('git', a, { cwd: repo.dir, env: repo.env, encoding: 'utf8' });

// every entry outside .git: path -> file sha | link target | dir; plus the index and status
function snapshot(dir) {
  const out = {};
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (r === '.git') continue;
      const p = path.join(dir, r);
      if (e.isSymbolicLink()) out[r] = 'link:' + fs.readlinkSync(p);
      else if (e.isDirectory()) { out[r] = 'dir'; walk(r); }
      else out[r] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  walk('');
  const idx = cp.execFileSync('git', ['ls-files', '-s'], { cwd: dir, encoding: 'utf8' });
  return { files: out, idx };
}

function fixture() {
  const repo = mkRepo({ commit: true });
  put(repo.dir, '.gitignore', '.taskstate/\n.build-it-reports/\n.fable-it-reports/\n.review-it/\n.plan-it/*.state.json\n.secrets/\n.locks/\n');
  put(repo.dir, '.plan-it/PRD.md', '# PRD\n');
  put(repo.dir, '.plan-it/feature.state.json', '{"s":1}\n');
  put(repo.dir, '.taskstate/evidence.md', 'evidence\n');
  put(repo.dir, '.taskstate/progress-1.md', 'p\n');
  put(repo.dir, '.build-it-reports/run-1.md', 'r1\n');
  put(repo.dir, '.fable-it-reports/run-0.md', 'r0\n');
  put(repo.dir, '.review-it/state.json', '{}\n');
  put(repo.dir, '.deploy-it/adapter.json', '{"a":1}\n');
  put(repo.dir, '.deploy-it/profile.md', '# profile\n');
  put(repo.dir, '.conclude-it/setup.json', '{}\n');
  // never touched
  put(repo.dir, '.agents/history/INDEX.md', '| a |\n');
  put(repo.dir, '.doc-it/x.md', 'd\n');
  put(repo.dir, '.secrets/K', 'v\n');
  put(repo.dir, '.locks/deploy.lock', 'x\n');
  put(repo.dir, 'cfg/settings.json', '{}\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'legacy');
  return repo;
}

const UNTOUCHED = ['.agents/history/INDEX.md', '.doc-it/x.md', '.secrets/K', '.locks/deploy.lock', 'cfg/settings.json'];

test('T-OH-C01 [REAL] --dry-run (and no flag) prints the full plan and writes nothing', () => {
  const repo = fixture();
  const before = snapshot(repo.dir);
  for (const argv of [['migrate', '--dry-run'], ['migrate']]) {
    const r = real(repo, argv);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.equal(r.out.outcome, 'MIGRATE_PLAN');
    assert.equal(r.out.summary.moves, 7);
    const text = r.out.lines.join('\n');
    assert.match(text, /\.plan-it -> \.do-it\/plan \(1 tracked, 1 untracked\/ignored; 2 files/);
    assert.match(text, /\.taskstate -> \.do-it\/build\/state/);
    assert.match(text, /\.fable-it-reports -> \.do-it\/build\/reports\/fable-it \(/);
    assert.match(text, /\.deploy-it -> \.do-it\/deploy \(2 tracked/);
    assert.match(text, /ledger: run `node .*conclude-it\.mjs ledger convert --root /);
  }
  assert.deepEqual(snapshot(repo.dir), before);
});

test('T-OH-C02 [REAL] --apply moves tracked files with git mv and ignored ones by rename, leaves links, rewrites .gitignore, records migrate.json', () => {
  const repo = fixture();
  const keep = snapshot(repo.dir).files;
  const r = real(repo, ['migrate', '--apply']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.outcome, 'MIGRATED');
  const d = repo.dir;
  const read = (p) => fs.readFileSync(path.join(d, p), 'utf8');
  assert.equal(read('.do-it/plan/PRD.md'), '# PRD\n');
  assert.equal(read('.do-it/plan/feature.state.json'), '{"s":1}\n');
  assert.equal(read('.do-it/build/state/evidence.md'), 'evidence\n');
  assert.equal(read('.do-it/build/reports/run-1.md'), 'r1\n');
  assert.equal(read('.do-it/build/reports/fable-it/run-0.md'), 'r0\n', 'A1: fable reports keep their own sub-folder');
  assert.equal(read('.do-it/review/state/state.json'), '{}\n');
  assert.equal(read('.do-it/deploy/adapter.json'), '{"a":1}\n');
  assert.equal(read('.do-it/conclude/setup.json'), '{}\n');
  for (const [old, to] of [['.plan-it', '.do-it/plan'], ['.taskstate', '.do-it/build/state'], ['.build-it-reports', '.do-it/build/reports'], ['.fable-it-reports', '.do-it/build/reports/fable-it'], ['.review-it', '.do-it/review/state'], ['.deploy-it', '.do-it/deploy'], ['.conclude-it', '.do-it/conclude']]) {
    assert.ok(fs.lstatSync(path.join(d, old)).isSymbolicLink(), old + ' is a link');
    assert.equal(fs.realpathSync(path.join(d, old)), path.join(d, to));
  }
  const staged = git(repo, 'diff', '--cached', '--name-status', '-M');
  assert.match(staged, /^R100\t\.plan-it\/PRD\.md\t\.do-it\/plan\/PRD\.md$/m);
  assert.match(staged, /^R100\t\.deploy-it\/adapter\.json\t\.do-it\/deploy\/adapter\.json$/m);
  assert.match(staged, /^R100\t\.conclude-it\/setup\.json\t\.do-it\/conclude\/setup\.json$/m);
  assert.doesNotMatch(staged, /state\.json|evidence|run-/, 'ignored files are never staged');
  const gi = read('.gitignore').split('\n');
  for (const l of ['.taskstate', '.build-it-reports', '.fable-it-reports', '.review-it', '.plan-it/*.state.json', '# do-it one-home (migrate)', '.do-it/runs/', '.do-it/*/state/', '.do-it/plan/*.state.json', '.do-it/plan/state.json', '.do-it/build/reports/', '.do-it/deploy/router.lock', '.do-it/deploy/last-run.json']) assert.ok(gi.includes(l), l);
  assert.ok(!gi.includes('.taskstate/'));
  const status = git(repo, 'status', '--porcelain');
  assert.doesNotMatch(status, /^\?\? \.(taskstate|plan-it|review-it|deploy-it|conclude-it|build-it-reports|fable-it-reports)$/m, 'the links left behind are ignored: ' + status);
  const rec = JSON.parse(read('.do-it/migrate.json'));
  assert.equal(rec.schema, 'do-it-migrate/1');
  assert.equal(rec.runs.length, 1);
  assert.equal(rec.runs[0].moved.length, 7);
  assert.match(rec.runs[0].by, /^do-it\/\d+\.\d+\.\d+$/);
  for (const f of UNTOUCHED) assert.equal(snapshot(d).files[f], keep[f], f + ' untouched');
  // readers and writers now resolve the new folders
  assert.deepEqual(stageDirActive('build', { cwd: d, env: repo.env, kind: 'state' }), { dir: path.join(d, '.do-it/build/state'), legacy: false, readOnly: [] });
  assert.deepEqual(stageDirActive('plan', { cwd: d, env: repo.env }), { dir: path.join(d, '.do-it/plan'), legacy: false, readOnly: [] });
});

test('T-OH-C03 [REAL] a second --apply is a no-op and leaves .gitignore byte-identical', () => {
  const repo = fixture();
  assert.equal(real(repo, ['migrate', '--apply']).code, 0);
  const before = snapshot(repo.dir);
  const r = real(repo, ['migrate', '--apply']);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(r.out.outcome, 'MIGRATE_NOOP');
  assert.deepEqual(snapshot(repo.dir), before);
});

test('T-OH-C04 [REAL] merge into an existing target: identical files merge, a differing one refuses and moves nothing', () => {
  const repo = fixture();
  put(repo.dir, '.do-it/build/state/evidence.md', 'evidence\n');
  const ok = real(repo, ['migrate', '--apply', '--no-links']);
  assert.equal(ok.code, 0, ok.stdout);
  assert.ok(fs.existsSync(path.join(repo.dir, '.do-it/build/state/progress-1.md')));
  assert.ok(!fs.existsSync(path.join(repo.dir, '.taskstate')), 'merged source removed; --no-links leaves no link');

  const bad = fixture();
  put(bad.dir, '.do-it/build/state/evidence.md', 'other\n');
  const before = snapshot(bad.dir);
  const r = real(bad, ['migrate', '--apply']);
  assert.equal(r.code, 2, r.stdout);
  assert.equal(r.out.outcome, 'MIGRATE_REFUSED');
  assert.match(r.out.lines.join('\n'), /CONFLICT: \.taskstate\/evidence\.md differs/);
  assert.deepEqual(snapshot(bad.dir), before, 'nothing moved');
});

test('T-OH-C05 [REAL] refuses while a lock is held (legacy or new location) or a run is BUILDING; the dry run still prints the plan', () => {
  const cases = [
    ['.taskstate/RUNLOCK', '{"pid":1}', /lock held at \.taskstate\/RUNLOCK/],
    ['.do-it/deploy/router.lock', 'x', /lock held at \.do-it\/deploy\/router\.lock/],
    ['.deploy-it/router.lock', 'x', /lock held at \.deploy-it\/router\.lock/],
    ['.do-it/runs/r-1/state.json', '{"status":"BUILDING"}', /run r-1 is BUILDING/],
  ];
  for (const [file, text, re] of cases) {
    const repo = fixture();
    put(repo.dir, file, text);
    const before = snapshot(repo.dir);
    const r = real(repo, ['migrate', '--apply']);
    assert.equal(r.code, 2, file + ': ' + r.stdout);
    assert.match(r.out.lines.join('\n'), re);
    assert.deepEqual(snapshot(repo.dir), before, file + ': nothing moved');
    const dry = real(repo, ['migrate', '--dry-run']);
    assert.equal(dry.code, 0);
    assert.equal(dry.out.summary.moves, 7, 'full plan despite the block');
    assert.match(dry.out.lines.join('\n'), /apply would refuse/);
  }
});

test('T-OH-C06 [REAL] a nested .do-it inside a legacy folder is reported and moved as content; tracked files in an ignored folder are reported', () => {
  const repo = fixture();
  put(repo.dir, '.taskstate/.do-it/runs/x.json', '{}\n');
  put(repo.dir, '.build-it-reports/tracked.md', 't\n');
  git(repo, 'add', '-f', '.build-it-reports/tracked.md');
  git(repo, 'commit', '-q', '-m', 'tracked report');
  const dry = real(repo, ['migrate']);
  const text = dry.out.lines.join('\n');
  assert.match(text, /unexpected: \.taskstate: holds a nested \.do-it\//);
  assert.match(text, /unexpected: \.build-it-reports: 1 tracked files in a folder the layout ignores/);
  assert.equal(real(repo, ['migrate', '--apply']).code, 0);
  assert.ok(fs.existsSync(path.join(repo.dir, '.do-it/build/state/.do-it/runs/x.json')));
  assert.ok(!fs.existsSync(path.join(repo.dir, '.do-it/runs/x.json')), 'never merged into the home');
});

test('T-OH-C07 .gitignore rewrite: trailing slashes dropped, block added once, idempotent', () => {
  const a = ohGitignore('node_modules/\n/.taskstate/\n.review-it/\n', ['.taskstate', '.deploy-it']);
  assert.ok(a.changed);
  assert.deepEqual(a.rewritten, ['/.taskstate/', '.review-it/']);
  const lines = a.text.split('\n');
  assert.ok(lines.includes('/.taskstate') && lines.includes('.review-it') && lines.includes('.deploy-it'));
  assert.equal(lines.filter((l) => l === '# do-it one-home (migrate)').length, 1);
  assert.ok(!lines.includes('.taskstate'), 'an anchored old name counts as present');
  const b = ohGitignore(a.text, ['.taskstate', '.deploy-it']);
  assert.equal(b.changed, false);
  assert.equal(b.text, a.text);
  const c = ohGitignore('', []);
  assert.ok(c.text.startsWith('# do-it one-home (migrate)\n'));
});

test('T-OH-C08 [REAL] --ledger runs conclude-it (DO_IT_CONCLUDE_CLI, else conclude-it on PATH) as `ledger convert --root R`; otherwise prints the command', () => {
  const repo = fixture();
  const none = real(repo, ['migrate', '--apply', '--ledger'], { PATH: '/usr/bin:/bin', DO_IT_CONCLUDE_CLI: '' });
  assert.equal(none.code, 0, none.stdout);
  assert.match(none.out.lines.join('\n'), /ledger: run `node <conclude-it plugin>\/bin\/conclude-it\.mjs ledger convert --root .*` \(conclude-it not found/);
  const missing = real(fixture(), ['migrate', '--apply', '--ledger'], { DO_IT_CONCLUDE_CLI: '/no/such/conclude-it.mjs' });
  assert.match(missing.out.lines.join('\n'), /DO_IT_CONCLUDE_CLI names a missing file: \/no\/such/);
  const body = "const a = process.argv.slice(2); fs.writeFileSync(a[a.indexOf('--root') + 1] + '/.agents/history/index.md', 'converted ' + a.join(' ') + '\\n');\n";
  const repo2 = fixture();
  const stub = path.join(tmp('dit-oh-cli-'), 'conclude-it.mjs');
  fs.writeFileSync(stub, "import fs from 'node:fs'; " + body);
  const r = real(repo2, ['migrate', '--apply', '--ledger'], { DO_IT_CONCLUDE_CLI: stub });
  assert.equal(r.code, 0, r.stdout);
  assert.equal(r.out.summary.ledger, 'converted');
  assert.match(fs.readFileSync(path.join(repo2.dir, '.agents/history/index.md'), 'utf8'), /^converted ledger convert --root /);
  const bin = tmp('dit-oh-bin-');
  fs.writeFileSync(path.join(bin, 'conclude-it'), '#!' + process.execPath + "\nconst fs = require('fs'); " + body, { mode: 0o755 });
  const repo3 = fixture();
  const p = real(repo3, ['migrate', '--apply', '--ledger'], { PATH: bin + path.delimiter + '/usr/bin:/bin', DO_IT_CONCLUDE_CLI: '' });
  assert.equal(p.out.summary.ledger, 'converted', p.stdout + p.stderr);
  assert.match(fs.readFileSync(path.join(repo3.dir, '.agents/history/index.md'), 'utf8'), /^converted ledger convert --root /);
  const dry = fixture();
  const before = snapshot(dry.dir);
  const d = real(dry, ['migrate', '--dry-run', '--ledger'], { DO_IT_CONCLUDE_CLI: stub });
  assert.match(d.out.lines.join('\n'), /ledger: run `node .*conclude-it\.mjs ledger convert --root .*` \(dry run: not started\)/);
  assert.deepEqual(snapshot(dry.dir), before, 'the converter is not started by a dry run');
});

test('T-OH-C14 [REAL] interop: the real conclude-it bin converts a scratch ledger (set DO_IT_CONCLUDE_BIN to bin/conclude-it.mjs; skipped otherwise)', { skip: !process.env.DO_IT_CONCLUDE_BIN && 'DO_IT_CONCLUDE_BIN not set' }, () => {
  const repo = fixture();
  put(repo.dir, '.agents/history/INDEX.md', '# Session history (repo)\n\n| date | alias | project | session | status | tags | summary |\n|---|---|---|---|---|---|---|\n| 2026-12-01 | a1 | repo | [s1](a1/2026-12-01--s1.md) | done | build | first session |\n');
  put(repo.dir, '.agents/history/a1/2026-12-01--s1.md', '---\ntitle: s1\n---\n\n# s1\n');
  const r = real(repo, ['migrate', '--apply', '--ledger'], { DO_IT_CONCLUDE_CLI: process.env.DO_IT_CONCLUDE_BIN });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.summary.ledger, 'converted', JSON.stringify(r.out));
  const idx = path.join(repo.dir, '.agents/history/index.md');
  assert.ok(fs.existsSync(idx) && !fs.readdirSync(path.join(repo.dir, '.agents/history')).includes('INDEX.md'));
  assert.match(fs.readFileSync(idx, 'utf8'), /s1/);
});

test('T-OH-C09 [REAL] a plain folder (no git) migrates by rename; --root picks the project from anywhere', () => {
  const dir = tmp('dit-oh-plain-');
  put(dir, '.taskstate/evidence.md', 'e\n');
  put(dir, '.plan-it/a.state.json', '{}\n');
  const elsewhere = tmp('dit-oh-else-');
  const r = real({ dir: elsewhere, env: { ...process.env, HOME: elsewhere } }, ['migrate', '--apply', '--root', dir]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(path.join(dir, '.do-it/build/state/evidence.md'), 'utf8'), 'e\n');
  assert.ok(fs.lstatSync(path.join(dir, '.taskstate')).isSymbolicLink());
  assert.ok(!fs.existsSync(path.join(dir, '.gitignore')), 'no .gitignore outside git');
  assert.ok(!fs.existsSync(path.join(elsewhere, '.do-it')));
});

test('T-OH-C10 [REAL] A1: fable and build-it reports with the same names do not conflict; the old link still resolves for readers', () => {
  const repo = fixture();
  put(repo.dir, '.build-it-reports/lessons.md', 'build\n');
  put(repo.dir, '.fable-it-reports/lessons.md', 'fable\n');
  const r = real(repo, ['migrate', '--apply']);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(fs.readFileSync(path.join(repo.dir, '.do-it/build/reports/lessons.md'), 'utf8'), 'build\n');
  assert.equal(fs.readFileSync(path.join(repo.dir, '.fable-it-reports/lessons.md'), 'utf8'), 'fable\n');
  const a = stageDirActive('build', { cwd: repo.dir, env: repo.env, kind: 'reports' });
  assert.equal(a.dir, path.join(repo.dir, '.do-it/build/reports'));
  assert.deepEqual(a.readOnly, [path.join(repo.dir, '.fable-it-reports')]);
});

test('T-OH-C11 [REAL] A4: nested sub-project .plan-it folders are listed and left in place, never a blocker', () => {
  const repo = fixture();
  put(repo.dir, 'docs/.plan-it/a.state.json', '{}\n');
  put(repo.dir, 'Standards/adoption/.plan-it/b.state.json', '{}\n');
  put(repo.dir, '.taskstate/archive/old/.plan-it/c.state.json', '{}\n');
  const dry = real(repo, ['migrate']);
  const text = dry.out.lines.join('\n');
  assert.match(text, /nested — left in place: Standards\/adoption\/\.plan-it/);
  assert.match(text, /nested — left in place: docs\/\.plan-it/);
  assert.doesNotMatch(text, /left in place: \.taskstate/, 'archives inside legacy folders move as content');
  assert.equal(dry.out.summary.nested_plans, 2);
  assert.equal(dry.out.summary.blockers, 0);
  assert.equal(real(repo, ['migrate', '--apply']).code, 0);
  assert.ok(fs.statSync(path.join(repo.dir, 'docs/.plan-it')).isDirectory() && !fs.lstatSync(path.join(repo.dir, 'docs/.plan-it')).isSymbolicLink());
  assert.ok(fs.existsSync(path.join(repo.dir, 'Standards/adoption/.plan-it/b.state.json')));
});

test('T-OH-C12 [REAL] --list-blockers shows each lock and BUILDING run with its age, writes nothing, exits 2 when blocked', () => {
  const repo = fixture();
  put(repo.dir, '.taskstate/RUNLOCK', '{"owner":"s1","pid":42}');
  put(repo.dir, '.do-it/runs/r-1/state.json', JSON.stringify({ status: 'BUILDING', request: 'old run', updated_at: '2026-11-01T00:00:00Z' }));
  const before = snapshot(repo.dir);
  const r = real(repo, ['migrate', '--list-blockers']);
  assert.equal(r.code, 2, r.stdout);
  assert.equal(r.out.outcome, 'MIGRATE_BLOCKERS');
  const text = r.out.lines.join('\n');
  assert.match(text, /^lock \.taskstate\/RUNLOCK \(modified \d+ min ago\): \{"owner":"s1","pid":42\}$/m);
  assert.match(text, /^run r-1 BUILDING, last update \d+ days ago: old run$/m);
  assert.deepEqual(snapshot(repo.dir), before);
  const free = fixture();
  const ok = real(free, ['migrate', '--list-blockers']);
  assert.equal(ok.code, 0);
  assert.deepEqual(ok.out.lines, ['nothing blocks migrate --apply']);
});

test('T-OH-C13 [REAL] A5: without --root, migrate from a nested repo plans that repo, never the session project; from a sub-folder it plans the project', () => {
  const outer = fixture();
  const inner = path.join(outer.dir, 'svc');
  fs.mkdirSync(inner);
  cp.execFileSync('git', ['init', '-q', '-b', 'main', inner]);
  put(inner, '.plan-it/x.state.json', '{}\n');
  const env = { DO_IT_PROJECT_DIR: outer.dir };
  const before = snapshot(outer.dir);
  const n = real(outer, ['migrate'], env, inner);
  assert.equal(n.out.root, inner, n.stdout + n.stderr);
  assert.equal(n.out.home, path.join(inner, '.do-it'));
  const lb = real(outer, ['migrate', '--list-blockers'], env, inner);
  assert.equal(lb.out.root, inner, lb.stdout + lb.stderr);
  fs.mkdirSync(path.join(outer.dir, 'sub', 'deep'), { recursive: true });
  const s = real(outer, ['migrate'], env, path.join(outer.dir, 'sub', 'deep'));
  assert.equal(s.out.root, outer.dir);
  assert.equal(real(outer, ['migrate', '--root', outer.dir], env, inner).out.root, outer.dir, 'an explicit --root still wins');
  fs.rmSync(path.join(outer.dir, 'sub'), { recursive: true });
  assert.deepEqual(snapshot(outer.dir), before, 'dry runs write nothing');
});
