import * as path from 'node:path';

/**
 * Root of the package under test. `@jamiephan/stormlib-wasm` runs this same suite
 * and points PACKAGE_ROOT at itself, so tests that use the built `dist/` must
 * locate it from here.
 */
export const packageRoot = process.env.PACKAGE_ROOT ?? path.resolve(__dirname, '..');
