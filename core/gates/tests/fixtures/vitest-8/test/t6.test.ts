import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

test('t6', () => {
  const text = readFileSync(path.join(__dirname, '..', 'data', 'x.txt'), 'utf8');
  expect(text.trim()).toBe('x1');
});
