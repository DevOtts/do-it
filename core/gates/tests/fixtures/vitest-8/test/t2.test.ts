import { expect, test } from 'vitest';
import { m2 } from '../src/m2';

test('t2', async () => {
  const { lazy } = await import('./lazy');
  expect(m2(1) + lazy(1)).toBe(3);
});
