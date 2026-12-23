import { expect, test } from 'vitest';
import { m1 } from '../src/m1';

test('t1', () => {
  expect(m1(1)).toBe(2);
});
