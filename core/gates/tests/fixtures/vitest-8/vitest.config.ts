import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Default pool (forks), no pool options. FIXTURE_PLANTED selects the planted modules; FIXTURE_VITE_CACHE keeps vite's
// cache out of the (symlinked, read-only) node_modules.
export default defineConfig({
  cacheDir: process.env.FIXTURE_VITE_CACHE || path.join(os.tmpdir(), 'do-it-fixture-vite-cache'),
  test: {
    environment: 'node',
    include: process.env.FIXTURE_PLANTED ? ['planted/**/*.test.ts'] : ['test/**/*.test.ts'],
    passWithNoTests: true,
    setupFiles: ['./slow.setup.ts'],
  },
});
