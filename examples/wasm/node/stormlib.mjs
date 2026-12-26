// Create and read an MPQ archive with the WebAssembly build. The API is the one
// @jamiephan/stormlib has.
//
//   node examples/wasm/node/stormlib.mjs

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Archive } from '@jamiephan/stormlib-wasm';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stormlib-wasm-'));
const mpq = path.join(dir, 'demo.mpq');

// Create an archive and write two files into it (the real filesystem is used
// directly, so any host path works, including Windows drive letters).
{
  using archive = Archive.create(mpq, { maxFileCount: 16 });
  archive.writeFile('readme.txt', 'Hello from WebAssembly!');
  archive.writeFile('data\\numbers.bin', Buffer.from([1, 2, 3, 4, 5]));
} // `using` closes (and flushes) the archive here

// Re-open it, list it, and read the files back (sync and async).
using archive = await Archive.openAsync(mpq);
for (const file of archive.listFiles('*')) {
  console.log(`  ${file.name}  ${file.fileSize} bytes`);
}
console.log('readme.txt:', archive.readFile('readme.txt', 'utf8'));
console.log('numbers.bin:', await archive.readFileAsync('data\\numbers.bin')); // runs on a worker thread
