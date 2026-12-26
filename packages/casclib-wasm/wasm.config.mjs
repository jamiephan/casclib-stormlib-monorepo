// Input of scripts/wasm/build.mjs. The C++ sources, include dirs and common
// defines come from the source package's binding.gyp, so they are listed once.
/** @type {import('../../scripts/wasm/build.mjs').WasmConfig} */
export default {
  sourcePackage: '../casclib',
  defines: [
    // Added by upstream-patches/0003: online storages use node:net through a helper
    // worker, because Emscripten's sockets can't block. In a browser, opening one
    // fails with ERROR_NOT_SUPPORTED.
    'CASCLIB_NODE_SOCKETS',
  ],
};
