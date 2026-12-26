// Use the low-level binding: the upstream StormLib function names
// (SFileCreateArchive, SFileOpenFileEx, ...) instead of the Archive/File
// classes. This is also the API the browser build gives you.
//
//   node examples/wasm/node/stormlib-raw-binding.mjs

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { MPQArchiveBinding, STORMLIB_VERSION_STRING } from '@jamiephan/stormlib-wasm';

console.log('StormLib version:', STORMLIB_VERSION_STRING);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stormlib-raw-'));
const mpq = path.join(dir, 'raw.mpq');
const src = path.join(dir, 'hello.txt');
fs.writeFileSync(src, 'Hello from the raw binding!');

const archive = new MPQArchiveBinding();
archive.SFileCreateArchive(mpq, 16, 0);   // path, maxFileCount, flags
archive.SFileAddFile(src, 'hello.txt');   // MPQ_FILE_COMPRESS | MPQ_FILE_REPLACEEXISTING by default
archive.SFileCloseArchive();

const reopened = new MPQArchiveBinding();
reopened.SFileOpenArchive(mpq, 0);
console.log('files:', reopened.SFileFindFirstFile('*').map((f) => f.name));
const file = reopened.SFileOpenFileEx('hello.txt', 0);
console.log('hello.txt:', file.readFileAll().toString('utf8'));
file.SFileCloseFile();
reopened.SFileCloseArchive();
