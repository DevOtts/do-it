import { expect, test } from 'vitest';
import { m8 } from '../src/m8';

test('t8', () => {
  expect(m8(1)).toBe(9);
});
