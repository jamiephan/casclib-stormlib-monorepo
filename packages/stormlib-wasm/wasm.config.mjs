// Input of scripts/wasm/build.mjs. The C++ sources, include dirs and common
// defines come from the source package's binding.gyp, so they are listed once.
/** @type {import('../../scripts/wasm/build.mjs').WasmConfig} */
export default {
  sourcePackage: '../stormlib',
  // Same settings as the Linux build; the bundled zlib/bzip2 are compiled in.
  defines: [
    'BZ_STRICT_ANSI',   // ANSI bzip2
    '_7ZIP_ST',         // single-threaded LZMA
  ],
};
