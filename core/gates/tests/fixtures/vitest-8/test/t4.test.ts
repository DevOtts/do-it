import { expect, test } from 'vitest';
import { m4 } from '../src/m4';

test('t4', () => {
  expect(m4(1)).toBe(8);
});
