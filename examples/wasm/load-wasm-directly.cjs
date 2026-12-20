// Load stormlib.wasm yourself, without the @jamiephan/stormlib package.
//
//   node examples/wasm/load-wasm-directly.cjs [path/to/prebuilds/wasm32]
//
// You need both files the build writes, side by side: stormlib.js (the
// Emscripten loader, which reads stormlib.wasm next to it) and stormlib.wasm.
// You also need @emnapi/runtime 1.11.3 (`npm i @emnapi/runtime@1.11.3`).
// What you get back is the raw N-API binding: the upstream StormLib function
// names (SFileCreateArchive, SFileOpenFileEx, ...), not the friendly
// Archive/File wrapper classes.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getDefaultContext } = require('@emnapi/runtime');

const wasmDir = path.resolve(process.argv[2] ?? path.join(__dirname, '../../packages/stormlib/prebuilds/wasm32'));
const entry = path.join(wasmDir, 'stormlib.js');

function loadStormLibWasm() {
  // The module is built with WASM_ASYNC_COMPILATION=0, so it is ready as soon
  // as the factory call returns (no await needed; require() stays sync).
  let ready = false;
  const module = { onRuntimeInitialized: () => { ready = true; } };
  require(entry)(module).catch(() => {});
  if (!ready) throw new Error('stormlib.wasm did not initialise');
  return module.emnapiInit({ context: getDefaultContext(), filename: entry });
}

const stormlib = loadStormLibWasm();
console.log('StormLib version:', stormlib.STORMLIB_VERSION_STRING);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stormlib-raw-'));
const mpq = path.join(dir, 'raw.mpq');
const src = path.join(dir, 'hello.txt');
fs.writeFileSync(src, 'Hello from the raw binding!');

const archive = new stormlib.Archive();
archive.SFileCreateArchive(mpq, 16, 0);   // path, maxFileCount, flags
archive.SFileAddFile(src, 'hello.txt');   // MPQ_FILE_COMPRESS | MPQ_FILE_REPLACEEXISTING by default
archive.SFileCloseArchive();

const reopened = new stormlib.Archive();
reopened.SFileOpenArchive(mpq, 0);
console.log('files:', reopened.SFileFindFirstFile('*').map((f) => f.name));
const file = reopened.SFileOpenFileEx('hello.txt', 0);
console.log('hello.txt:', file.readFileAll().toString('utf8'));
file.SFileCloseFile();
reopened.SFileCloseArchive();
