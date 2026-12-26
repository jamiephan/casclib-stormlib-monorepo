/**
 * The one seam between the native and the WebAssembly packages.
 *
 * The TypeScript in `packages/<lib>/lib` is compiled into both
 * `@jamiephan/<lib>` and `@jamiephan/<lib>-wasm`. It gets its N-API binding
 * from `#addon`, which each package's own package.json `imports` field maps to
 * its loader:
 *
 *  - `@jamiephan/<lib>`       dist/addon.js        (lib/addon.ts, node-gyp-build)
 *  - `@jamiephan/<lib>-wasm`  wasm/node/index.cjs  (scripts/wasm/runtime/node-loader.cjs)
 *
 * The root tsconfig.json maps `#addon` here for type checking, so the shared
 * sources never depend on either loader.
 */

/** The object the C++ addon exports (typed per package in lib/bindings.ts). */
export const native: any;
/** Which build of the addon this package loads. */
export const runtime: 'native' | 'wasm';
