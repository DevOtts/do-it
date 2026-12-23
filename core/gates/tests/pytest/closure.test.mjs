import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { FIXTURE, cleanup, pyDriver } from './helpers.mjs';

after(cleanup);

const EXPECTED = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'expected-closures.json'), 'utf8'));

test('T-A2-06 closures of t01 to t10 equal expected-closures.json (10 of 10), with no pytest run', () => {
  const files = Object.keys(EXPECTED.closures);
  assert.equal(files.length, 10);
  const res = pyDriver({ op: 'closure', repo: FIXTURE, files });
  let same = 0;
  for (const f of files) {
    const got = [f, ...res[f].members].filter((x, i, a) => a.indexOf(x) === i).sort();
    assert.deepEqual(got, EXPECTED.closures[f], f);
    assert.equal(res[f].unknown, false, f);
    same++;
  }
  assert.equal(same, 10);
  // the spec'd behaviours, each by name
  assert.ok(res['tests/test_t01.py'].members.includes('src/pkg/__init__.py') && res['tests/test_t01.py'].members.includes('src/__init__.py'), 'parent __init__ modules');
  assert.ok(res['tests/test_t02.py'].members.includes('src/pkg/d.py'), 'function-nested import (t02)');
  assert.ok(res['tests/test_t03.py'].members.includes('src/pkg/b.py'), 'from src.pkg import b as src.pkg.b (t03)');
  assert.ok(res['tests/test_t04.py'].members.includes('src/pkg/a.py'), 'bare pkg.a retried as src.pkg.a (t04)');
  assert.ok(res['tests/test_t09.py'].members.includes('src/pkg/c.py'), 'mock.patch target src/pkg/c.py (t09)');
  assert.ok(res['tests/test_t07.py'].members.includes('config/rules.yaml'), 'named file config/rules.yaml (t07)');
  for (const f of files) assert.ok(!res[f].members.some((m) => m.endsWith('conftest.py')), 'conftest is CORE, never a member');
  console.log('T-A2-06 10 of 10 closures equal expected-closures.json');
});
