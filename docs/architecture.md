# Architecture

## Packages

Two C++ libraries, each published as a native and a WebAssembly package:

| | Native | WebAssembly |
| --- | --- | --- |
| [CascLib](https://github.com/ladislav-zezula/CascLib) (CASC) | `packages/casclib` | `packages/casclib-wasm` |
| [StormLib](https://github.com/ladislav-zezula/StormLib) (MPQ) | `packages/stormlib` | `packages/stormlib-wasm` |

The native package owns every source. The `-wasm` package contains only what differs:
its manifest, build settings, upstream patches and WebAssembly-specific tests.

```text
packages/casclib/                 packages/casclib-wasm/
  thirdparty/CascLib/  submodule    upstream-patches/  applied to the submodule while building
  src/                 N-API C++    wasm.config.mjs    extra defines
  binding.gyp          source list  package.json       maps #addon to the wasm loader
  lib/                 TypeScript   tsconfig.json      compiles ../casclib/lib
  test/                             vitest.config.ts   runs ../casclib/test and test/
                                    test/              wasm-only behaviour
```

`scripts/wasm/` holds the build shared by both `-wasm` packages.

## The seam: `#addon`

The TypeScript in `lib/` is compiled into both packages and must not know which addon it
runs on. It imports the binding from `#addon`, and each package's own `package.json`
[`imports`](https://nodejs.org/api/packages.html#subpath-imports) field picks the loader:

| Context | `casclib` | `casclib-wasm` |
| --- | --- | --- |
| Published package | `dist/addon.js` (from `lib/addon.ts`, `node-gyp-build`) | `wasm/node/index.cjs` (from `scripts/wasm/runtime/node-loader.cjs`) |
| Vitest | alias to `lib/addon.ts` | alias to `wasm/node/index.cjs` |
| Type checking | `types/addon.d.ts`, the contract both loaders implement | same |

So a feature added to `lib/` or `src/` reaches both packages, and the same test suite
checks it in both. There is no fallback from native to wasm at run time: users choose a
package. The exported `runtime` constant (`'native'` or `'wasm'`) says which one is loaded.

## Layers inside a package

1. **C++ binding** (`src/`): N-API classes that expose upstream functions under their exact
   C names, plus a few camelCase helpers with no upstream equivalent. Upstream `.cpp` files
   are compiled into the addon directly, as listed in `binding.gyp`.
2. **Low-level TypeScript** (`lib/bindings.ts`): the binding's type declarations. See
   `BINDING_NAMING_CONVENTION.md` in each native package.
3. **High-level TypeScript** (`lib/storage.ts` or `lib/archive.ts`, `lib/file.ts`):
   `Storage`, `Archive` and `File` classes. `lib/errors.ts` turns native errors into
   `CascError` and `StormError`.
4. **CLI** (`lib/cli.ts`), on top of the high-level classes.

Packages ship CommonJS only. ES modules can import them by name because Node detects
tsc's static export pattern; `test/esm.test.ts` guards that.
