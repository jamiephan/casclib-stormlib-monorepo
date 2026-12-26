import { defineWasmConfig } from '../../scripts/wasm/vitest-config.mjs';

export default defineWasmConfig({
  packageDir: import.meta.dirname,
  sourcePackage: 'casclib',
  // CDN suites: the wasm build has no network layer (test/wasm.test.ts checks
  // that online storage is refused).
  exclude: ['casclib/test/*.online-storage.test.ts'],
});
