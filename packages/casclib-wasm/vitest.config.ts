import { defineWasmConfig } from '../../scripts/wasm/vitest-config.mjs';

export default defineWasmConfig({
  packageDir: import.meta.dirname,
  sourcePackage: 'casclib',
  // Lists all 1.6 million files of the storage several times, about a minute each on
  // wasm. The other CDN suites cover online storage; run this one by hand with
  // the exclude removed and --testTimeout=300000.
  exclude: ['casclib/test/hero.online-storage.test.ts'],
});
