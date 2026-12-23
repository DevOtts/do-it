import { expect, test } from 'vitest';
import { m1 } from '../src/m1';
import { m5 } from '../src/m5';

test('t7', () => {
  expect(m1(1) + m5(1)).toBe(8);
});
