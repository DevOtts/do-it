import { describe, expect, test } from 'vitest';

describe.skip('everything skipped', () => {
  test('one', () => {
    expect(1).toBe(1);
  });
  test('two', () => {
    expect(2).toBe(2);
  });
});
