import { defineConfig } from 'vitest/config';

// `vitest run --mode wasm` runs the suite against the WebAssembly build
// (prebuilds/wasm32, from `pnpm build:wasm`) instead of the native addon.
export default defineConfig(({ mode }) => ({
  test: {
    include: ['test/**/*.test.ts'],
    env: mode === 'wasm' ? { STORMLIB_FORCE_WASM: '1' } : {},
    coverage: {
      provider: 'v8',
      include: ['lib/**/*.ts'],
      exclude: ['lib/**/*.d.ts'],
      reportsDirectory: 'coverage',
      reporter: ['text', 'json-summary', 'lcov'],
    },
  },
}));
