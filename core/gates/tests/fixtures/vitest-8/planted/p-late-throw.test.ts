import { expect, test } from 'vitest';

// Passes, then throws from a timer after the module's tests have ended (an unhandled error the file's own state hides).
test('p-late-throw passes', () => {
  setTimeout(() => {
    throw new Error('late throw from a timer');
  }, 0);
  expect(1 + 1).toBe(2);
});
