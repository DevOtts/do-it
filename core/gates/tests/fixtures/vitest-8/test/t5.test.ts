import { expect, test } from 'vitest';
import { m5 } from '../src/m5';

test('t5', () => {
  expect(m5(1)).toBe(6);
});
