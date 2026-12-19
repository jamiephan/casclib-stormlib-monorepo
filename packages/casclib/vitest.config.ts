import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Online-storage tests walk full CDN-backed file lists synchronously (6-11s each).
    // Jest never enforced its timeout on sync tests; Vitest does.
    testTimeout: 60_000,
    // beforeAll opens online storage (CDN download); 10s default is too tight on slow runners.
    hookTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['lib/**/*.ts'],
      exclude: ['lib/**/*.d.ts'],
      reportsDirectory: 'coverage',
      reporter: ['text', 'json-summary', 'lcov'],
    },
  },
});
