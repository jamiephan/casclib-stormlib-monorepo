import { defineWasmConfig } from '../../scripts/wasm/vitest-config.mjs';

export default defineWasmConfig({
  packageDir: import.meta.dirname,
  sourcePackage: 'stormlib',
});
