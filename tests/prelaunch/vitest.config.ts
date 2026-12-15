import { defineConfig } from 'vitest/config';

// One scenario file per pre-launch test, run one after another against one stack (they share
// the worker and the fakes, and some stop or restart containers).
export default defineConfig({
  test: {
    include: ['scenarios/**/*.test.ts'],
    globalSetup: ['./stack/setup.ts'],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 10 * 60_000,
    hookTimeout: 15 * 60_000,
    reporters: ['default', './report.ts'],
  },
});
