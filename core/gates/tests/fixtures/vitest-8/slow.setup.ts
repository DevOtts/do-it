import { beforeEach } from 'vitest';

// FIXTURE_SLOW_MS staggers the files: test file tN sleeps N times that many milliseconds before its first test, so the
// finish rows arrive one after the other and a harness can kill the run between them.
beforeEach(async (ctx) => {
  const ms = Number(process.env.FIXTURE_SLOW_MS || 0);
  const m = /\/t(\d+)\.test\.ts$/.exec(ctx.task.file.filepath);
  if (ms > 0 && m) await new Promise((r) => setTimeout(r, ms * Number(m[1])));
});
