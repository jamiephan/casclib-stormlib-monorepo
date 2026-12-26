import * as path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // In dist/, package.json `imports` resolves #addon; tests run lib/ directly.
  resolve: { alias: { '#addon': path.join(import.meta.dirname, 'lib/addon.ts') } },
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['lib/**/*.ts'],
      exclude: ['lib/**/*.d.ts'],
      reportsDirectory: 'coverage',
      reporter: ['text', 'json-summary', 'lcov'],
    },
  },
});
