import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, test } from 'node:test';
import { gateFpComponents, gateFpRunnerLine, gateKeyAssemble } from '../../../spine/src/gate-fingerprint.mjs';
import { gateRowLine, gateRowParse, gateStoreScan } from '../../../spine/src/gate-results.mjs';
import * as vt from '../../adapters/vitest/common.mjs';
import { GOLDEN_ROW } from '../helpers.mjs';
import { ADAPTERS, cleanup, readJson, tmpDir } from './helpers.mjs';

after(cleanup);
const jest = createRequire(import.meta.url)(path.join(ADAPTERS, 'jest', 'common.cjs'));

const base = readJson(path.join(GOLDEN_ROW, 'golden-row.json'));
const CORPUS = [
  base,
  { ...base, type: 'start', result: undefined, counts: undefined, retried: undefined, exec_error: undefined, duration_ms: undefined, failure_ref: undefined },
  { ...base, result: 'FAIL', exec_error: true, counts: { passed: 0, failed: 0, skipped: 0, pending: 0 }, failure_ref: 'failures/' + 'ab'.repeat(32) + '.txt' },
  { ...base, result: 'SKIPPED', counts: { passed: 0, failed: 0, skipped: 3, pending: 2 }, file: 'test/ação.test.ts' },
  { ...base, file: 'src/a b/\u{1D4B3}.test.ts', retried: true },
];

test('T-A3-11 the vitest writer and the jest writer produce byte-identical rows for identical input, and the spine scan accepts both', () => {
  const dir = tmpDir('a3-parity-');
  const a = path.join(dir, 'vitest');
  const b = path.join(dir, 'jest');
  for (const row of CORPUS) {
    const clean = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
    const v = vt.rowLine(clean);
    assert.equal(v, jest.rowLine(clean), 'vitest line equals jest line');
    assert.equal(v, gateRowLine(clean), 'vitest line equals the spine line');
    assert.ok(gateRowParse(v), 'the spine scan accepts the vitest line');
    vt.appendRow(a, clean);
    jest.appendRow(b, clean);
  }
  assert.equal(fs.readFileSync(path.join(a, 'results.jsonl'), 'utf8'), fs.readFileSync(path.join(b, 'results.jsonl'), 'utf8'), 'the two stores are byte-identical');
  assert.equal(vt.rowLine(base), fs.readFileSync(path.join(GOLDEN_ROW, 'golden-row.line'), 'utf8').replace(/\n$/, ''));
  const scan = gateStoreScan({ backend: 'local', dir: a });
  assert.equal(scan.items.length, CORPUS.length);
  assert.ok(scan.items.every((i) => i.ok), 'every vitest row scans');
  assert.equal(scan.corrupt, 0);
});

test('T-A3-11 a flipped byte in one PASS row fails the spine CRC check on scan; the other rows still scan', () => {
  const dir = tmpDir('a3-tamper-');
  const rows = [
    { ...base, file: 'test/t1.test.ts' }, { ...base, file: 'test/t2.test.ts' }, { ...base, file: 'test/t3.test.ts' },
  ];
  for (const r of rows) vt.appendRow(dir, r);
  const f = path.join(dir, 'results.jsonl');
  const bytes = fs.readFileSync(f);
  const text = bytes.toString('utf8');
  const at = text.indexOf('"result":"PASS"', text.indexOf('t2.test.ts'));
  assert.ok(at > 0);
  bytes[at + '"result":"'.length] ^= 0x01;
  fs.writeFileSync(f, bytes);
  assert.notEqual(fs.readFileSync(f, 'utf8'), text);
  const scan = gateStoreScan({ backend: 'local', dir });
  assert.equal(scan.items.length, 3);
  assert.equal(scan.corrupt, 1, 'exactly the tampered row fails the CRC check');
  assert.deepEqual(scan.items.map((i) => i.ok), [true, false, true]);
  console.log('T-A3-11 byte flipped in the t2 PASS row: scan corrupt ' + scan.corrupt + ' of ' + scan.items.length + '; vitest and jest stores byte-identical');
});

test('T-A3-11 the composed rtg-key/1 manifest equals the F1 golden bytes, the components equal gateFpComponents, and the vitest runner line equals gateFpRunnerLine', () => {
  const dir = path.join(GOLDEN_ROW, 'rtg-key-golden');
  const input = readJson(path.join(dir, 'input.json'));
  const c = vt.composeKey(input.spine.map((l) => l.join('\t')), input.adapter);
  assert.equal(c.manifest, fs.readFileSync(path.join(dir, 'manifest.txt'), 'utf8'));
  assert.equal(c.key, fs.readFileSync(path.join(dir, 'key.txt'), 'utf8').trim());
  assert.equal(c.key, gateKeyAssemble(input.spine, input.adapter).key);
  assert.deepEqual(vt.componentsOf(c.lines), gateFpComponents([...input.spine, ...input.adapter]));
  const argvs = [
    [], ['run'], ['run', '--reporter=/x/reporter.mjs', 'test/a.test.ts', '--passWithNoTests'], ['run', '--reporter', 'default', '--outputFile', 'o.json', 'a.test.ts'],
    ['--config', 'vitest.config.ts', '--silent', 'b.test.ts'], ['run', '--coverage', '--pool', 'forks', 'c.test.ts'],
  ];
  for (const argv of argvs) assert.deepEqual(vt.runnerLine('vitest', '4.1.9', argv), gateFpRunnerLine('vitest', '4.1.9', argv), JSON.stringify(argv));
});
