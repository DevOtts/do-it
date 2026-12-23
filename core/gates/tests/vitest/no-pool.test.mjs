import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import Reporter from '../../adapters/vitest/reporter.mjs';
import { VT_ADAPTER } from './helpers.mjs';

// The strings are built from fragments so this file itself holds none of them whole.
const FORBIDDEN = [['pool', 'Options'], ['vm', 'Memory', 'Limit'], ['on', 'Finished'], ['on', 'Task', 'Update']].map((p) => p.join(''));

test('T-A3-10 the adapter sources hold none of the four forbidden strings; the reporter exports onInit, onTestModuleEnd and onTestRunEnd', () => {
  const files = fs.readdirSync(VT_ADAPTER).filter((n) => fs.statSync(path.join(VT_ADAPTER, n)).isFile());
  assert.ok(files.includes('reporter.mjs') && files.includes('select.mjs') && files.includes('adapter.json'));
  for (const f of files) {
    const text = fs.readFileSync(path.join(VT_ADAPTER, f), 'utf8');
    for (const s of FORBIDDEN) assert.equal(text.split(s).length - 1, 0, s + ' in ' + f);
  }
  for (const hook of ['onInit', 'onTestModuleEnd', 'onTestRunEnd']) assert.equal(typeof Reporter.prototype[hook], 'function', hook);
  console.log('T-A3-10 ' + files.length + ' adapter files, 0 occurrences of ' + FORBIDDEN.length + ' forbidden strings; hooks present');
});
