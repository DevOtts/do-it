import { expect, test } from 'vitest';
import { m3 } from '../src/m3';

test('t3', () => {
  expect(m3(1)).toBe(4);
});
