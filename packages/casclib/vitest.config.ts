import { configDefaults, defineConfig } from 'vitest/config';

// `vitest run --mode wasm` runs the suite against the WebAssembly build
// (prebuilds/wasm32, from `pnpm build:wasm`) instead of the native addon.
export default defineConfig(({ mode }) => ({
  test: {
    include: ['test/**/*.test.ts'],
    // The wasm build has no network layer, so the CDN suites cannot run there;
    // test/wasm.test.ts checks that online storage is refused instead.
    exclude: [...configDefaults.exclude, ...(mode === 'wasm' ? ['test/*.online-storage.test.ts'] : [])],
    env: mode === 'wasm' ? { CASCLIB_FORCE_WASM: '1' } : {},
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
}));
