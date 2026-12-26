import * as path from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Vitest config of a wasm package: its own test/ plus the source package's
 * suite, with #addon and PACKAGE_ROOT pointing at the wasm build.
 *
 * @param {object} options
 * @param {string} options.packageDir     the wasm package
 * @param {string} options.sourcePackage  directory name under packages/ whose suite is reused
 * @param {string[]} [options.exclude]    globs relative to packages/
 */
export function defineWasmConfig({ packageDir, sourcePackage, exclude = [] }) {
  return defineConfig({
    resolve: { alias: { '#addon': path.join(packageDir, 'wasm/node/index.cjs') } },
    test: {
      dir: path.dirname(packageDir),
      include: [sourcePackage, path.basename(packageDir)].map((name) => `${name}/test/**/*.test.ts`),
      exclude: [...configDefaults.exclude, ...exclude],
      testTimeout: 60_000,   // casclib's CDN suites download in tests and hooks
      hookTimeout: 60_000,
      env: { PACKAGE_ROOT: packageDir },
      server: { deps: { external: [/\/wasm\/node\//] } },   // CommonJS: load with Node, don't transform
    },
  });
}
