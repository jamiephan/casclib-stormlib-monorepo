// Input of scripts/wasm/build.mjs. The C++ sources, include dirs and common
// defines come from the source package's binding.gyp, so they are listed once.
/** @type {import('../../scripts/wasm/build.mjs').WasmConfig} */
export default {
  sourcePackage: '../casclib',
  defines: [
    // Added by upstream-patches/0001: compiles common/Sockets.cpp as a stub. Its
    // blocking BSD sockets can't work under Emscripten, so opening online
    // storage fails with ERROR_NOT_SUPPORTED.
    'CASCLIB_NO_SOCKETS',
  ],
};
