/**
 * Loader for the native addon: a prebuilt binary for this platform, or one
 * compiled at install time. The shared sources reach it as `#addon` (see
 * types/addon.d.ts); `@jamiephan/stormlib-wasm` maps `#addon` to its own loader.
 */
import * as path from 'path';

export const native: any = require('node-gyp-build')(path.join(__dirname, '..'));
export const runtime = 'native';
