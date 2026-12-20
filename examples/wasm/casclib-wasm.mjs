// Read a local CASC storage (an installed Blizzard game) with the WebAssembly build.
//
//   CASCLIB_FORCE_WASM=1 node examples/wasm/casclib-wasm.mjs "C:/Program Files/Heroes of the Storm"
//
// Local storages only: the wasm build has no network layer, so
// Storage.openOnline() throws a CascError with codeName ERROR_NOT_SUPPORTED.

import { Storage, runtime } from '@jamiephan/casclib';

const gameDir = process.argv[2];
if (!gameDir) {
  console.error('usage: node casclib-wasm.mjs <game install folder>');
  process.exit(2);
}

console.log(`casclib runtime: ${runtime}`); // 'wasm' or 'native'

using storage = await Storage.openAsync(gameDir);
console.log('product:', storage.getProductInfo());

const txt = storage.listFiles('*.txt');
console.log(`${txt.length} .txt files, first 5:`);
for (const f of txt.slice(0, 5)) console.log(`  ${f.fileName}  ${f.fileSize} bytes`);

if (txt.length > 0) {
  const text = await storage.readFileAsync(txt[0].fileName, 'utf8');
  console.log(`\n${txt[0].fileName}:\n${text.slice(0, 300)}`);
}
