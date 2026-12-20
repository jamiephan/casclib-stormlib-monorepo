# @jamiephan/stormlib

[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fstormlib?logo=npm&label=%40jamiephan%2Fstormlib)](https://www.npmjs.com/package/@jamiephan/stormlib)
[![NPM Last Update](https://img.shields.io/npm/last-update/%40jamiephan%2Fstormlib?logo=npm&label=%40jamiephan%2Fstormlib)](https://www.npmjs.com/package/@jamiephan/stormlib)
[![NPM Type Definitions](https://img.shields.io/npm/types/%40jamiephan%2Fstormlib?logo=npm&label=%40jamiephan%2Fstormlib)](https://www.npmjs.com/package/@jamiephan/stormlib)
[![NPM Unpacked Size](https://img.shields.io/npm/unpacked-size/%40jamiephan%2Fstormlib?logo=npm&label=%40jamiephan%2Fstormlib)](https://www.npmjs.com/package/@jamiephan/stormlib)

Node.js native bindings for [StormLib](https://github.com/ladislav-zezula/StormLib) - A library to read and write MPQ (Mo'PaQ) archives from Blizzard games.

## Features

- Read and write MPQ archives
- Extract files from classic Blizzard games
- Create new archives and modify existing ones
- File compression and encryption support
- Promise-based async API — archive opening, reads, and extraction run on worker threads
- Structured errors (`StormError` with numeric `code` and symbolic `codeName`)
- Static factories (`Archive.open(...)`, `Archive.create(...)`) that return an open archive, `using`/`Symbol.dispose` support, and file iteration (`for (const f of archive)`)
- TypeScript support with full type definitions
- Cross-platform prebuilt binaries: Windows, Linux, and macOS (x64 and arm64)
- Both CommonJS and ES Module support
- High-level wrapper API for ease of use
- Low-level bindings for advanced usage

## Supported Games

Any game using MPQ archive format, including but not limited to:
- Warcraft III (pre-Reforged)
- Starcraft & Starcraft: Brood War
- Starcraft II
- Diablo II
- World of Warcraft (classic)
- Heroes of the Storm

## Command Line

If you wish to use the command line interface instead of the library, you can run the following commands. Skip this section if you only intend to use the library programmatically.

```bash
npx @jamiephan/stormlib --help
npx @jamiephan/stormlib info ./war3map.w3x
npx @jamiephan/stormlib list ./war3map.w3x --mask "*.j" --long
npx @jamiephan/stormlib cat ./war3map.w3x war3map.j
npx @jamiephan/stormlib extract ./war3map.w3x --output ./war3map
npx @jamiephan/stormlib verify ./war3map.w3x
```

| Command | Output / behavior |
| --- | --- |
| `info <archive>` | Format version, header offset, archive and sector size, hash/block table sizes, file capacity, file count and size totals, signature type; `--json` for JSON |
| `list <archive>` | File names, one per line; `-l` adds size and compressed size, `--json` prints an array of `{ name, size, compressedSize }`, `--json-lines` one object per line |
| `cat <archive> <file>` | Raw file bytes on stdout, with no added newline |
| `extract <archive> [files...]` | Extracts the named files, or all files matching `--mask` (default `*`, all files), into `-o, --output <dir>` (default `.`), keeping their paths |
| `verify <archive> [files...]` | Checks sector CRCs, CRC32 and MD5 checksums and the archive signature; prints failures (all files with `-v`) and a summary |
| `create <archive>` | Creates an empty MPQ with an internal listfile |
| `add <archive> <sources...>` | Adds files, or directories recursively |
| `remove <archive> <files...>` | Removes entries |

Create and modify an archive:

```bash
npx @jamiephan/stormlib create ./data.mpq --format-version 2 --attributes
npx @jamiephan/stormlib add ./data.mpq ./config.json                  # stored as config.json
npx @jamiephan/stormlib add ./data.mpq ./mod --prefix Scripts         # contents of ./mod under Scripts\
npx @jamiephan/stormlib add ./data.mpq ./new.json --name config.json --force
npx @jamiephan/stormlib remove ./data.mpq config.json
```

| Option | Meaning |
| --- | --- |
| `create --format-version <1-4>` | MPQ format (default 1, the most widely readable) |
| `create --max-files <n>` | Initial file capacity (default 1000); `add` grows it automatically when needed |
| `create --attributes` | Store an `(attributes)` file with CRC32/MD5 checksums, which `verify` checks |
| `create -f, --force` | Replace an existing file |
| `add -n, --name <name>` | Archive name for a single source file (default: its base name) |
| `add -p, --prefix <dir>` | Archive directory to add under (default: the root) |
| `add -c, --compression <method>` | `zlib` (default), `bzip2`, `lzma`, `pkware` or `none`. Older games may only read `zlib`/`pkware` |
| `add -f, --force` | Replace existing entries |

A directory source adds its contents, named relative to the directory (symlinks are
not followed). Archive names are stored with `\` separators; `/` is accepted
anywhere a name is typed.

### Selecting files

`list`, `extract` and `verify` take `-m, --mask <pattern>` (default `*`, all files) and
`-x, --exclude <pattern>`, both repeatable: a file is selected when it matches any mask and no
exclude. `*` matches any run of characters (including path separators) and `?` one
character. Matching ignores case and treats `/` and `\` as the same. Quote patterns so
the shell does not expand them. Listings include internal entries such as
`(listfile)`; use `-x "(*"` to hide them. `--listfile <path>` (repeatable, also on
`info`) merges external listfiles so entries without a stored name can be listed.

### Conventions

- Read commands open the archive read-only.
- `extract` never overwrites existing files unless `-f, --force` is given. Names that
  would escape the output directory are skipped.
- Batch commands (`extract`, `add`, `remove`, `verify`) report each failure and
  continue; the exit status is then 1.
- `-v, --verbose` lists each processed file and shows full native error details.
- Errors go to stderr as `stormlib: <file>: <reason>`. Exit status is 0 on success,
  1 on failure and 2 for invalid usage.
- `cat` and `extract` read each file into memory, so memory use scales with file size.
  Prefer `extract` for binary files when using shells that may transform redirected
  stdout.
- Use `stormlib <command> --help` for every option and `--version` for the package version.

Note: When installed globally (using `npm install -g @jamiephan/stormlib`), the executable is named `stormlib`.

## Installation

```bash
npm install @jamiephan/stormlib
```

Or with pnpm:

```bash
pnpm add @jamiephan/stormlib
```

Prebuilt binaries are included for Windows, macOS, and Linux (glibc and musl/Alpine), each on x64 and arm64, so no compiler is needed there. On any other platform the install script compiles the addon from source, which requires Python 3 and a C/C++ toolchain (e.g. `build-essential` on Debian/Ubuntu, `build-base` on Alpine).

pnpm 10+ and Bun don't run dependency install scripts by default. If a source build is needed, allow it with `pnpm approve-builds` (pnpm) or by adding `@jamiephan/stormlib` to `trustedDependencies` (Bun).

### WebAssembly fallback (experimental)

When no native build can be loaded (no matching prebuild and no compiler), the package falls back to a WebAssembly build of the same addon (`prebuilds/wasm32/stormlib.{js,wasm}`, built with Emscripten + [emnapi](https://github.com/toyobayashi/emnapi)). It runs in Node.js only, with the same API, and reads and writes the host filesystem directly. Expect it to be somewhat slower than native. Async methods run on worker threads. Set `STORMLIB_FORCE_WASM=1` to force it, and check which one is in use with:

```ts
import { runtime } from '@jamiephan/stormlib';
console.log(runtime); // 'native' or 'wasm'
```


## Architecture

This package provides two layers of API:

1. **High-level Wrapper API** (Recommended) - `Archive` and `File` classes with simplified method names
2. **Low-level Bindings API** (Advanced) - Direct access to native bindings with exact StormLib.h naming (interfaces: `MPQArchive`, `MPQFile`)

Most users should use the high-level wrapper API as shown in all examples below. The low-level bindings use exact function names from StormLib.h (e.g., `SFileOpenArchive`, `SFileReadFile`).

For more details, see [BINDING_NAMING_CONVENTION.md](BINDING_NAMING_CONVENTION.md).

## Usage

### Import

The package supports both CommonJS and ES Module imports:

```javascript
// ES Module (recommended)
import { Archive, File } from '@jamiephan/stormlib';

// CommonJS
const { Archive, File } = require('@jamiephan/stormlib');

// Advanced: Direct binding access (also from main package)
import { MPQArchiveBinding, MPQArchive, MPQFile } from '@jamiephan/stormlib';
```

### Quick start

```typescript
import { Archive, StormError } from '@jamiephan/stormlib';

// Static factories return an already-opened archive
const archive = await Archive.openAsync('/path/to/war3map.w3x');

try {
  // Promise-based reads and extraction (off the event loop)
  const script = await archive.readFileAsync('war3map.j', 'utf-8');
  await archive.extractFileAsync('war3map.j', '/tmp/war3map.j');

  // Iterate files lazily
  for (const entry of archive.files('*.txt')) {
    console.log(entry.name, entry.fileSize);
  }
} catch (err) {
  if (err instanceof StormError) {
    // Structured error info from SErrGetLastError()
    console.error(err.code, err.codeName, err.message);
  }
  throw err;
} finally {
  archive.close();
}
```

#### Automatic cleanup with `using`

`Archive` and `File` implement `Symbol.dispose`, so they also work with the JavaScript
[`using` declaration](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/using)
(Node ≥24, TypeScript ≥5.2). A `using` variable is closed automatically when its
enclosing block or function exits, including when it throws, so it replaces the
`try/finally` + `close()` pair. `using` is optional: examples in this README that
open an archive or file show the explicit `close()` form first and the `using` form after it.

```typescript
import { Archive } from '@jamiephan/stormlib';

async function main() {
  using archive = await Archive.openAsync('/path/to/war3map.w3x');

  const script = await archive.readFileAsync('war3map.j', 'utf-8');
  await archive.extractFileAsync('war3map.j', '/tmp/war3map.j');
} // archive.close() runs here
```

### Opening an MPQ Archive

```typescript
import { Archive } from '@jamiephan/stormlib';

// An Archive is open from the moment a factory returns it until close()
const archive = Archive.open('/path/to/archive.mpq');

// Check if a file exists
if (archive.hasFile('war3map.j')) {
  console.log('File exists!');
}

// Get maximum file count
console.log(`Max files: ${archive.getMaxFileCount()}`);

archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.open('/path/to/archive.mpq');
  console.log(`Max files: ${archive.getMaxFileCount()}`);
} // archive.close() runs here
```

### Reading Files

```typescript
// Read a whole file: a Buffer, or a string when you pass an encoding
const bytes = archive.readFile('war3map.j');
const text = archive.readFile('war3map.j', 'utf-8');
const json = JSON.parse(archive.readFile('data.json', 'utf-8'));

// Or stream it: open and read a file
const file = archive.openFile('war3map.j');

// Read all content at once
const content = file.readAll();
console.log(content.toString());

// Or read in chunks
file.setPosition(0); // Reset to beginning
const chunk = file.read(1024); // Read 1024 bytes

// Check file size and position
console.log(`Size: ${file.getSize()}, Position: ${file.getPosition()}`);

// Close the file when done
file.close();
```

With `using`:

```typescript
{
  using file = archive.openFile('war3map.j');
  const content = file.readAll();
  console.log(`Size: ${file.getSize()}`);
} // file.close() runs here
```

### Creating and Modifying Archives

```typescript
import { Archive } from '@jamiephan/stormlib';

// Create a new archive (overwrites an existing file)
const archive = Archive.create('/path/to/new-archive.mpq', {
  maxFileCount: 1000,
  flags: 0
});

// Add a file from disk
archive.addFile('/path/to/local-file.txt', 'archive-file.txt');

// Write in-memory data (Buffer or string) directly — no temp file needed
archive.writeFile('data/blob.bin', Buffer.from([1, 2, 3]));
archive.writeFile('readme.txt', 'Hello, MPQ!');

// Rename a file
archive.renameFile('old-name.txt', 'new-name.txt');

// Remove a file
archive.removeFile('unwanted-file.txt');

// Compact the archive (remove unused space)
archive.compact();

// Close when done
archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.create('/path/to/new-archive.mpq', { maxFileCount: 1000 });
  archive.writeFile('readme.txt', 'Hello, MPQ!');
  archive.compact();
} // archive.close() runs here
```

### Extracting Files

```typescript
const archive = Archive.open('/path/to/game.mpq');

// Extract a file to disk
const success = archive.extractFile('Data\\main.xml', '/output/main.xml');
if (success) {
  console.log('File extracted successfully!');
}

archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.open('/path/to/game.mpq');
  archive.extractFile('Data\\main.xml', '/output/main.xml');
} // archive.close() runs here
```

### Complete Example

```typescript
import { Archive } from '@jamiephan/stormlib';
import * as fs from 'fs';

function processArchive() {
  const archive = Archive.open('/path/to/warcraft3.mpq');

  try {
    if (archive.hasFile('war3map.j')) {
      // Read the entire file
      const file = archive.openFile('war3map.j');
      const content = file.readAll();
      
      console.log(`File size: ${file.getSize()} bytes`);
      console.log(`Current position: ${file.getPosition()}`);
      
      // Save to disk
      fs.writeFileSync('/output/war3map.j', content);
      
      file.close();
    }
    
    // Add a new file
    archive.addFile('/local/custom.txt', 'custom.txt');
    
    // Compact to save space
    archive.compact();
  } finally {
    archive.close();
  }
}

processArchive();
```

With `using`:

```typescript
import { Archive } from '@jamiephan/stormlib';
import * as fs from 'fs';

function processArchive() {
  using archive = Archive.open('/path/to/warcraft3.mpq');

  if (archive.hasFile('war3map.j')) {
    using file = archive.openFile('war3map.j');
    const content = file.readAll();
    console.log(`File size: ${file.getSize()} bytes`);
    fs.writeFileSync('/output/war3map.j', content);
  } // file.close() runs here

  archive.addFile('/local/custom.txt', 'custom.txt');
  archive.compact();
} // archive.close() runs here

processArchive();
```

### Advanced Examples

#### Listing All Files in an Archive

```typescript
import { Archive } from '@jamiephan/stormlib';

const archive = Archive.open('/path/to/game.mpq');

// List all files
const files = archive.listFiles();
console.log(`Archive contains ${files.length} files`);

files.forEach(fileInfo => {
  console.log(`${fileInfo.name}`);
  console.log(`  Size: ${fileInfo.fileSize} bytes`);
  console.log(`  Compressed: ${fileInfo.compSize} bytes`);
  console.log(`  Flags: 0x${fileInfo.fileFlags.toString(16)}`);
  console.log(`  Locale: ${fileInfo.locale}`);
});

// Filter with an MPQ wildcard mask (native) or a RegExp tested against the name
const xmlNames = archive.listFiles(/\.xml$/i).map(f => f.name);
console.log('XML files:', xmlNames.join(', '));

// Or iterate lazily without building an array
for (const entry of archive.files('*.j')) {
  console.log(entry.name);
}

archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.open('/path/to/game.mpq');
  for (const entry of archive.files('*.j')) {
    console.log(entry.name);
  }
} // archive.close() runs here
```

#### Working with Patches

```typescript
import { Archive, MPQ_OPEN_READ_ONLY } from '@jamiephan/stormlib';

// Patching requires the base archive to be opened read-only
const archive = Archive.open('/path/to/base.mpq', { flags: MPQ_OPEN_READ_ONLY });

// Open patch archives
archive.openPatchArchive('/path/to/patch-1.mpq');
archive.openPatchArchive('/path/to/patch-2.mpq', { prefix: 'base' });

// Check if patched
if (archive.isPatchedArchive()) {
  console.log('Archive has patches applied');
}

// Files will be read with patches applied
const file = archive.openFile('some-file.txt');
const content = file.readAll();
file.close();

archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.open('/path/to/base.mpq', { flags: MPQ_OPEN_READ_ONLY });
  archive.openPatchArchive('/path/to/patch-1.mpq');

  using file = archive.openFile('some-file.txt');
  const content = file.readAll();
} // file.close(), then archive.close(), run here
```

#### Creating Files Programmatically

For data already in memory, `archive.writeFile(name, data)` does all of this in
one call. Use `createFile()` when you want to stream the content in pieces:

```typescript
import { Archive, MPQ_FILE_COMPRESS, MPQ_COMPRESSION_ZLIB } from '@jamiephan/stormlib';

const archive = Archive.create('/path/to/new.mpq', { maxFileCount: 100 });

// Create a new file in the archive; the size must be known up front
const data = Buffer.from('Hello, World!', 'utf-8');
const file = archive.createFile('greeting.txt', data.length, {
  fileTime: Date.now(),
  flags: MPQ_FILE_COMPRESS
});

// Write data (compression defaults to MPQ_COMPRESSION_ZLIB)
file.write(data, MPQ_COMPRESSION_ZLIB);

// Finish and close the file
file.finish();

archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.create('/path/to/new.mpq', { maxFileCount: 100 });
  const data = Buffer.from('Hello, World!', 'utf-8');

  const file = archive.createFile('greeting.txt', data.length, { flags: MPQ_FILE_COMPRESS });
  file.write(data, MPQ_COMPRESSION_ZLIB);
  file.finish(); // finish() commits and closes the file
} // archive.close() runs here
```

#### Archive Verification and Signing

```typescript
import { Archive, SFILE_VERIFY_ALL } from '@jamiephan/stormlib';

const archive = Archive.open('/path/to/archive.mpq');

// Verify archive signature
const signatureResult = archive.verifyArchive();
console.log(`Signature verification: ${signatureResult}`);

// Verify a specific file
const fileResult = archive.verifyFile('war3map.j', SFILE_VERIFY_ALL);
console.log(`File verification: ${fileResult}`);

// Get file checksums
const checksums = archive.getFileChecksums('war3map.j');
console.log(`CRC32: 0x${checksums.crc32.toString(16)}`);
console.log(`MD5: ${checksums.md5}`);

// Sign the archive
archive.signArchive();

archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.open('/path/to/archive.mpq');
  console.log(`Signature verification: ${archive.verifyArchive()}`);
  console.log(`File verification: ${archive.verifyFile('war3map.j', SFILE_VERIFY_ALL)}`);
} // archive.close() runs here
```

#### Batch Operations and Utilities

```typescript
import { Archive } from '@jamiephan/stormlib';
import * as fs from 'fs';
import * as path from 'path';

const archive = Archive.open('/path/to/game.mpq');

// Extract all XML files, preserving directory structure
const { extracted, failed } = archive.extractFiles('/output/data', '*.xml');
console.log(`Extracted ${extracted.length} XML files (${failed.length} failed)`);

// Read configuration as JSON
if (archive.hasFile('config.json')) {
  const config = JSON.parse(archive.readFile('config.json', 'utf-8'));
  console.log('Configuration:', config);
}

// Get compression statistics (optionally for a pattern: getStats('*.xml'))
const { fileCount, totalSize, compressedSize, compressionRatio: ratio } = archive.getStats();

console.log(`Files: ${fileCount}`);
console.log(`Total size: ${(totalSize / 1024 / 1024).toFixed(2)} MB`);
console.log(`Compressed: ${(compressedSize / 1024 / 1024).toFixed(2)} MB`);
console.log(`Compression: ${(ratio * 100).toFixed(1)}%`);
console.log(`Space saved: ${((1 - ratio) * 100).toFixed(1)}%`);

archive.close();
```

With `using`:

```typescript
{
  using archive = Archive.open('/path/to/game.mpq');
  const { extracted, failed } = archive.extractFiles('/output/data', '*.xml');
  console.log(`Extracted ${extracted.length} XML files (${failed.length} failed)`);
  console.log(`Compression: ${(archive.getStats().compressionRatio * 100).toFixed(1)}%`);
} // archive.close() runs here
```

## API Reference

### Archive

#### Opening and Creating

An `Archive` is always open: obtain one from a static factory, and it stays
open until `close()`.

```typescript
const archive = Archive.open('/path/to/archive.mpq');
try {
  // ...
} finally {
  archive.close();
}
```

With `using`:

```typescript
{
  using archive = Archive.open('/path/to/archive.mpq');
  // ...
} // archive.close() runs here
```

##### `Archive.open(path: string, options?: ArchiveOpenOptions): Archive`
Opens an existing MPQ archive. Throws `StormError` if it cannot be opened.

**Parameters:**
- `path`: Path to the MPQ archive file
- `options`: Optional opening options
  - `flags`: Opening flags (`MPQ_OPEN_*` / `STREAM_FLAG_*`, default: 0)

**Example:**
```typescript
const archive = Archive.open('/path/to/archive.mpq');
const readOnly = Archive.open('/path/to/archive.mpq', { flags: MPQ_OPEN_READ_ONLY });
```

##### `Archive.openAsync(path: string, options?: ArchiveOpenOptions): Promise<Archive>`
Like `Archive.open()`, but opens on a worker thread (does not block the event loop).

**Example:**
```typescript
const archive = await Archive.openAsync('/path/to/archive.mpq');
```

##### `Archive.create(path: string, options?: ArchiveCreateOptions): Archive`
Creates a new, empty MPQ archive (overwrites an existing file) and returns it open.

**Parameters:**
- `path`: Path for the new archive
- `options`: Optional creation options
  - `maxFileCount`: Maximum number of files (default: 1000)
  - `flags`: Creation flags (`MPQ_CREATE_*`, default: 0)

**Example:**
```typescript
const archive = Archive.create('/path/to/new.mpq', {
  maxFileCount: 1000,
  flags: MPQ_CREATE_LISTFILE
});
```

##### `new Archive(binding: MPQArchive)`
Wraps an already-open low-level `MPQArchive` binding. Use the static factories
instead unless you are supplying your own `MPQArchive` implementation (for
example an in-memory fake in tests).

##### `isOpen: boolean`
`true` from the moment the archive is returned until `close()` succeeds.

##### `close(): boolean`
Closes the archive and releases resources. Files and nested archives opened
from it stay usable until they are closed themselves. Throws if an async
operation on this archive is still pending.

**Returns:** `true` if it was open, `false` if it was already closed

**Example:**
```typescript
const closed = archive.close();
```

##### `[Symbol.dispose](): void`
Calls `close()`, so `using archive = Archive.open(...)` closes it at the end of the block.

##### `flush(): boolean`
Flushes any pending changes to disk without closing the archive.

**Returns:** `true` if flushed successfully

**Example:**
```typescript
archive.flush();
```

##### `compact(): boolean`
Compacts the archive to remove unused space and optimize storage.

**Returns:** `true` if compacted successfully

**Example:**
```typescript
archive.compact();
```

##### `getMaxFileCount(): number`
Gets the maximum number of files the archive can contain.

**Returns:** Maximum file count

**Example:**
```typescript
const maxFiles = archive.getMaxFileCount();
console.log(`Archive can hold up to ${maxFiles} files`);
```

##### `setMaxFileCount(maxFileCount: number): boolean`
Sets the maximum number of files the archive can contain.

**Parameters:**
- `maxFileCount`: New maximum file count

**Returns:** `true` if set successfully

**Example:**
```typescript
archive.setMaxFileCount(2000);
```

##### `getAttributes(): number`
Gets the attributes flags for the archive.

**Returns:** Attributes flags (MPQ_ATTRIBUTE_*)

**Example:**
```typescript
const attrs = archive.getAttributes();
```

##### `setAttributes(attributes: number): boolean`
Sets the attributes flags for the archive.

**Parameters:**
- `attributes`: Attributes flags to set

**Returns:** `true` if set successfully

**Example:**
```typescript
import { MPQ_ATTRIBUTE_CRC32, MPQ_ATTRIBUTE_FILETIME } from '@jamiephan/stormlib';
archive.setAttributes(MPQ_ATTRIBUTE_CRC32 | MPQ_ATTRIBUTE_FILETIME);
```

##### `verifyFile(filename: string, flags: number): number`
Verifies a file in the archive against its checksums.

**Parameters:**
- `filename`: Name of the file to verify
- `flags`: Verification flags (SFILE_VERIFY_*)

**Returns:** Verification result flags

**Example:**
```typescript
import { SFILE_VERIFY_ALL } from '@jamiephan/stormlib';
const result = archive.verifyFile('war3map.j', SFILE_VERIFY_ALL);
```

##### `verifyArchive(): number`
Verifies the archive signature.

**Returns:** Verification result code:
- `ERROR_NO_SIGNATURE` (0): No signature
- `ERROR_WEAK_SIGNATURE_OK` (2): Weak signature valid
- `ERROR_WEAK_SIGNATURE_ERROR` (3): Weak signature invalid
- `ERROR_STRONG_SIGNATURE_OK` (4): Strong signature valid
- `ERROR_STRONG_SIGNATURE_ERROR` (5): Strong signature invalid

**Example:**
```typescript
const result = archive.verifyArchive();
console.log(`Verification result: ${result}`);
```

##### `signArchive(signatureType?: number): boolean`
Signs the archive with a digital signature.

**Parameters:**
- `signatureType`: Type of signature to apply (default: 0)

**Returns:** `true` if signed successfully

**Example:**
```typescript
archive.signArchive();
```

##### `getFileChecksums(filename: string): { crc32: number; md5: string }`
Gets the CRC32 checksum and MD5 hash for a file.

**Parameters:**
- `filename`: Name of the file

**Returns:** Object containing `crc32` (number) and `md5` (string)

**Example:**
```typescript
const checksums = archive.getFileChecksums('war3map.j');
console.log(`CRC32: ${checksums.crc32}, MD5: ${checksums.md5}`);
```

##### `addListFile(listfilePath: string): number`
Adds a listfile to the archive.

**Parameters:**
- `listfilePath`: Path to the listfile

**Returns:** Number of entries added

**Example:**
```typescript
const added = archive.addListFile('/path/to/listfile.txt');
console.log(`Added ${added} listfile entries`);
```

##### `openPatchArchive(patchPath: string, options?: PatchArchiveOptions): boolean`
Applies a patch archive on top of this one. The base archive must be opened
with `MPQ_OPEN_READ_ONLY`.

**Parameters:**
- `patchPath`: Path to the patch archive
- `options`: Optional patch options
  - `prefix`: Patch path prefix
  - `flags`: Open flags (default: 0)

**Returns:** `true` if patch opened successfully

**Example:**
```typescript
archive.openPatchArchive('/path/to/patch.mpq');
archive.openPatchArchive('/path/to/patch.mpq', { prefix: 'base' });
```

##### `isPatchedArchive(): boolean`
Checks if the archive has patches applied.

**Returns:** `true` if archive has patches

**Example:**
```typescript
if (archive.isPatchedArchive()) {
  console.log('This archive has patches');
}
```

##### `files(pattern?: string | RegExp): IterableIterator<FileInfo>`
Lazily iterates the files in the archive. A string pattern is an MPQ wildcard
mask filtered natively; a RegExp is tested against each file's `name` (its
`g`/`y` flags are ignored, so reusing a global regex is safe). Iterating the
archive itself (`for (const f of archive)`) is `files()`.

**Parameters:**
- `pattern`: Mask like `'*.j'` or a RegExp (default: `'*'`, all files)

**Example:**
```typescript
for (const entry of archive.files('*.txt')) {
  console.log(`${entry.name} - ${entry.fileSize} bytes`);
}
for (const entry of archive.files(/\.xml$/i)) { /* ... */ }
```

##### `listFiles(pattern?: string | RegExp): FileInfo[]`
Every file matching a pattern, as an array (same patterns as `files()`).

**Returns:** Array of file information objects (empty array if nothing matches)

**Example:**
```typescript
const files = archive.listFiles();
files.forEach(file => {
  console.log(`${file.name}: ${file.fileSize} bytes (compressed: ${file.compSize})`);
});

const scripts = archive.listFiles(/\.xml$/i);
const names = archive.listFiles('*.j').map(f => f.name);
```

##### `getStats(pattern?: string | RegExp): ArchiveStats`
File count and size totals for the files matching a pattern, computed in one enumeration.

**Returns:** `{ fileCount, totalSize, compressedSize, compressionRatio }` — sizes
in bytes, `compressionRatio` is `compressedSize / totalSize` (0 when nothing matched;
it can exceed 1 for small files where compression overhead outweighs savings)

**Example:**
```typescript
const { fileCount, totalSize, compressionRatio } = archive.getStats();
console.log(`${fileCount} files, ${(totalSize / 1024 / 1024).toFixed(2)} MB`);
console.log(`Space saved: ${((1 - compressionRatio) * 100).toFixed(1)}%`);

const xml = archive.getStats('*.xml');
```

##### `enumLocales(filename: string, searchScope?: number): number[]`
Enumerates available locales for a specific file.

**Parameters:**
- `filename`: Name of the file
- `searchScope`: Search scope (default: 0)

**Returns:** Array of locale IDs

**Example:**
```typescript
const locales = archive.enumLocales('war3map.j');
console.log(`Available locales: ${locales.join(', ')}`);
```

##### `createFile(filename: string, fileSize: number, options?: CreateFileOptions): File`
Creates a file for streaming writes: call `write()` until exactly `fileSize`
bytes are written, then `finish()`. For in-memory data use `writeFile()`.

**Parameters:**
- `filename`: Name of the file to create
- `fileSize`: Exact size of the data that will be written
- `options`: Optional settings
  - `fileTime`: File timestamp (default: 0)
  - `locale`: Locale ID (default: 0)
  - `flags`: File flags, `MPQ_FILE_*` (default: 0, stored uncompressed)

**Returns:** File object for writing

**Example:**
```typescript
const data = Buffer.from('Hello, world!');
const file = archive.createFile('newfile.txt', data.length, { fileTime: Date.now() });
file.write(data);
file.finish();
```

##### `addWave(sourcePath: string, archiveName: string, options?: AddWaveOptions): boolean`
Adds a WAVE audio file from disk with lossy ADPCM compression.

**Parameters:**
- `sourcePath`: Path to the wave file on disk
- `archiveName`: Name for the file in the archive
- `options`: Optional settings
  - `flags`: File flags (default: 0)
  - `quality`: `MPQ_WAVE_QUALITY_*` (default: 1, `MPQ_WAVE_QUALITY_MEDIUM`; range 0-2)

**Returns:** `true` if added successfully

**Example:**
```typescript
import { MPQ_FILE_COMPRESS, MPQ_WAVE_QUALITY_HIGH } from '@jamiephan/stormlib';
archive.addWave('/audio/sound.wav', 'sound.wav', {
  flags: MPQ_FILE_COMPRESS,
  quality: MPQ_WAVE_QUALITY_HIGH
});
```

##### `updateFileAttributes(filename: string): boolean`
Updates attributes for a specific file in the archive.

**Parameters:**
- `filename`: Name of the file

**Returns:** `true` if updated successfully

**Example:**
```typescript
archive.updateFileAttributes('war3map.j');
```

##### `getFileInfo(infoClass: number): Buffer | null`
Gets archive or file information.

**Parameters:**
- `infoClass`: Information class to retrieve

**Returns:** Buffer containing the info data, or `null` if unavailable

**Example:**
```typescript
const info = archive.getFileInfo(0);
```

##### Static Methods

###### `Archive.getLocale(): number`
Gets the current locale setting for archive operations.

**Returns:** Current locale ID

**Example:**
```typescript
const locale = Archive.getLocale();
```

###### `Archive.setLocale(locale: number): number`
Sets the locale for archive operations.

**Parameters:**
- `locale`: Locale ID to set

**Returns:** The locale ID now in effect

**Example:**
```typescript
import { LANG_NEUTRAL } from '@jamiephan/stormlib';
Archive.setLocale(LANG_NEUTRAL);
```

#### File Operations

##### `openFile(filename: string, options?: FileOpenOptions): File`
Opens a file from the archive.

**Parameters:**
- `filename`: Name of the file to open
- `options`: Optional opening options
  - `flags`: Open flags (number)

**Returns:** An `File` object

**Example:**
```typescript
const file = archive.openFile('war3map.j');
```

##### `openFileArchive(fileName: string, options?: FileArchiveOpenOptions): Archive`
Opens an MPQ archive that is itself stored as a file inside this archive (a nested/embedded archive), e.g. a patch or DLC archive shipped inside a base MPQ.

**Parameters:**
- `fileName`: Name of the nested archive file within this archive
- `options`: Optional opening options
  - `priority`: Archive priority (used when the nested archive participates in a patch chain)
  - `flags`: Open flags (number)

**Returns:** A new, independently-owned `Archive` for the nested MPQ — close it separately from the archive it was opened from.

**Example:**
```typescript
const archive = Archive.open('/path/to/base.mpq');
const nested = archive.openFileArchive('patch.mpq');
console.log(nested.listFiles());
nested.close();
archive.close();
```

##### `openFileArchiveAsync(fileName: string, options?: FileArchiveOpenOptions): Promise<Archive>`
Worker-thread variant of `openFileArchive()` — does not block the event loop.

**Example:**
```typescript
const nested = await archive.openFileArchiveAsync('patch.mpq');
```

##### `readFile(filename: string, options?: BufferEncoding | ReadFileOptions): Buffer | string`
Reads a whole file. Like `fs.readFileSync`, it returns a `Buffer`, or a
`string` when an encoding is given (either as the encoding string itself or as
`{ encoding }`).

**Parameters:**
- `filename`: Name of the file to read
- `options`: An encoding such as `'utf-8'`, or an options object
  - `flags`: Open flags (default: 0)
  - `encoding`: Text encoding; omit to get a Buffer

**Example:**
```typescript
const bytes = archive.readFile('war3map.j');                    // Buffer
const text = archive.readFile('war3map.j', 'utf-8');            // string
const same = archive.readFile('war3map.j', { encoding: 'utf-8' });

interface Config { version: string }
const config: Config = JSON.parse(archive.readFile('config.json', 'utf-8'));
```

##### `readFileAsync(filename: string, options?: BufferEncoding | ReadFileOptions): Promise<Buffer | string>`
Like `readFile()`, but reads and decompresses on a worker thread (does not block the event loop).

**Example:**
```typescript
const text = await archive.readFileAsync('script.xml', 'utf-8');
```

##### `writeFile(archiveName: string, data: Buffer | string, options?: WriteFileOptions): boolean`
Writes in-memory data as a file in the archive — the `createFile` → `write` →
`finish` sequence, without a temp file on disk.

**Parameters:**
- `archiveName`: Name for the file in the archive
- `data`: File contents (a Buffer, or a string encoded with `encoding`)
- `options`: Optional settings:
  - `flags`: File flags (default: `MPQ_FILE_COMPRESS | MPQ_FILE_REPLACEEXISTING`)
  - `compression`: Compression method (default: `MPQ_COMPRESSION_ZLIB`)
  - `fileTime`: File timestamp (default: 0)
  - `locale`: Locale ID (default: 0)
  - `encoding`: Encoding used when `data` is a string (default: `'utf-8'`)

**Returns:** `true` if successful

**Example:**
```typescript
archive.writeFile('data/blob.bin', Buffer.from([1, 2, 3]));
archive.writeFile('readme.txt', 'Hello, MPQ!');
archive.writeFile('utf16.txt', 'wide text', { encoding: 'utf16le' });
```

##### `hasFile(filename: string): boolean`
Checks if a file exists in the archive. Throws if the archive is closed.

**Parameters:**
- `filename`: Name of the file to check

**Returns:** `true` if file exists, `false` otherwise

**Example:**
```typescript
if (archive.hasFile('war3map.j')) {
  console.log('File exists!');
}
```

##### `extractFile(source: string, destination: string): boolean`
Extracts a file from the archive to disk.

**Parameters:**
- `source`: Source filename in the archive
- `destination`: Destination path on disk

**Returns:** `true` if extracted successfully

**Example:**
```typescript
const success = archive.extractFile('war3map.j', '/output/war3map.j');
```

##### `extractFileAsync(source: string, destination: string): Promise<boolean>`
Like `extractFile()`, on a worker thread.

##### `extractFiles(outputDir: string, pattern?: string | RegExp): ExtractResult`
Extracts every file matching an MPQ mask (string) or regular expression to a directory, preserving the archive's directory structure (subdirectories are created as needed). Names that would escape `outputDir` and files that cannot be extracted are skipped and reported in `failed`.

**Parameters:**
- `outputDir`: Output directory
- `pattern`: Mask like `'*.txt'` or a RegExp tested against the file name (default: all files)

**Returns:** `ExtractResult` — the file names that were `extracted` and the ones that `failed`

**Example:**
```typescript
const { extracted, failed } = archive.extractFiles('/output/dir', /\.xml$/i);
console.log(`Extracted ${extracted.length} files (${failed.length} failed)`);

// Extract only .j files using a native mask
const result = archive.extractFiles('/output/dir', '*.j');
```

##### `extractFilesAsync(outputDir: string, pattern?: string | RegExp): Promise<ExtractResult>`
Like `extractFiles`, but extracts on a worker thread without blocking the event loop. Files are extracted sequentially — MPQ handles must not run concurrent operations.

**Example:**
```typescript
const { extracted } = await archive.extractFilesAsync('/output/dir', '*.xml');
```

##### `addFile(sourcePath: string, archiveName: string, options?: AddFileOptions): boolean`
Adds a file to the archive from disk.

**Parameters:**
- `sourcePath`: Path to the file on disk
- `archiveName`: Name for the file in the archive
- `options`: Optional add file options
  - `flags`: File flags (compression, encryption, etc.)
  - `compression`: Compression method for first sector
  - `compressionNext`: Compression method for subsequent sectors

**Note:** If `compression` or `compressionNext` are provided in options, this method automatically uses the extended version (`SFileAddFileEx`)

**Returns:** `true` if added successfully

**Example:**
```typescript
import { MPQ_FILE_COMPRESS, MPQ_COMPRESSION_ZLIB } from '@jamiephan/stormlib';

// Simple add (calls SFileAddFile internally)
archive.addFile('/local/file.txt', 'archive-file.txt');

// With specific flags
archive.addFile('/local/file.txt', 'archive-file.txt', { 
  flags: MPQ_FILE_COMPRESS 
});

// With compression options (calls SFileAddFileEx internally)
archive.addFile('/local/file.txt', 'archive-file.txt', {
  flags: MPQ_FILE_COMPRESS,
  compression: MPQ_COMPRESSION_ZLIB,
  compressionNext: MPQ_COMPRESSION_ZLIB
});
```

##### `removeFile(filename: string): boolean`
Removes a file from the archive.

**Parameters:**
- `filename`: Name of the file to remove

**Returns:** `true` if removed successfully

**Example:**
```typescript
const removed = archive.removeFile('unwanted-file.txt');
```

##### `renameFile(oldName: string, newName: string): boolean`
Renames a file in the archive.

**Parameters:**
- `oldName`: Current filename
- `newName`: New filename

**Returns:** `true` if renamed successfully

**Example:**
```typescript
archive.renameFile('old-name.txt', 'new-name.txt');
```

---

### File

#### Constructor

`File` objects come from `archive.openFile()` (reading) and `archive.createFile()` (writing). Do not construct them directly. `File` implements `Symbol.dispose`, so `using file = archive.openFile(...)` closes it at the end of the block.

#### File Reading

##### `read(bytesToRead?: number): Buffer`
Reads data from the file at the current position.

**Parameters:**
- `bytesToRead`: Number of bytes to read (default: 4096)

**Returns:** Buffer containing the read data

**Example:**
```typescript
const chunk = file.read(1024); // Read 1024 bytes
const defaultChunk = file.read(); // Read 4096 bytes
```

##### `readAll(): Buffer`
Reads all data from the file from the current position to the end.

**Returns:** Buffer containing all remaining file data

**Example:**
```typescript
const content = file.readAll();
console.log(content.toString());
```

##### `readAllAsync(): Promise<Buffer>`
Like `readAll()`, but reads and decompresses on a worker thread. Other calls on the file (including `close()`) throw until it settles.

#### File Information

##### `getSize(): number`
Gets the file size in bytes.

**Returns:** File size as a number

**Example:**
```typescript
const size = file.getSize();
console.log(`File size: ${size} bytes`);
```

#### File Position

##### `getPosition(): number`
Gets the current file position.

**Returns:** Current position in bytes

**Example:**
```typescript
const pos = file.getPosition();
console.log(`Current position: ${pos}`);
```

##### `setPosition(position: number): number`
Sets the file position (seek).

**Parameters:**
- `position`: New position in bytes (from the beginning of the file)

**Returns:** The new position

**Example:**
```typescript
file.setPosition(0); // Reset to beginning
file.setPosition(100); // Jump to byte 100
```

#### File Operations

##### `close(): boolean`
Closes the file and releases resources. Throws if an async read is still pending.

**Returns:** `true` if it was open, `false` if it was already closed

**Example:**
```typescript
file.close();
```

##### `write(data: Buffer, compression?: number): boolean`
Writes data to the file (for files created with `archive.createFile()`).

**Parameters:**
- `data`: Buffer containing data to write
- `compression`: Compression method, `MPQ_COMPRESSION_*` (default: `MPQ_COMPRESSION_ZLIB`)

**Returns:** `true` if written successfully

**Example:**
```typescript
import { MPQ_COMPRESSION_ZLIB } from '@jamiephan/stormlib';
const file = archive.createFile('newfile.txt', 13);
file.write(Buffer.from('Hello, world!'), MPQ_COMPRESSION_ZLIB);
file.finish();
```

##### `finish(): boolean`
Finishes writing to the file and closes it.

**Returns:** `true` if finished successfully

**Example:**
```typescript
file.write(Buffer.from('data'));
file.finish();
```

##### `getFileName(): string`
Gets the filename of the currently open file.

**Returns:** The filename as a string

**Example:**
```typescript
const name = file.getFileName();
console.log(`Current file: ${name}`);
```

##### `setLocale(locale: number): boolean`
Sets the locale for the file.

**Parameters:**
- `locale`: Locale ID to set

**Returns:** `true` if set successfully

**Example:**
```typescript
file.setLocale(0);
```

##### `getFileInfo(infoClass: number): Buffer | null`
Gets file information.

**Parameters:**
- `infoClass`: Information class to retrieve

**Returns:** Buffer containing the info data, or `null` if unavailable

**Example:**
```typescript
const info = file.getFileInfo(0);
```

##### `getArchive(): Archive`
Gets the archive that owns this open file.

The returned `Archive` is a *borrowed* reference: it shares the underlying handle with whichever archive originally served this file (the archive it was opened from, or a patch archive in its chain). Calling `close()` on it is a safe no-op — the handle stays owned by the original opener either way.

**Returns:** The owning `Archive`

**Example:**
```typescript
const file = archive.openFile('war3map.j');
const owner = file.getArchive();
console.log(owner.listFiles());
```

---

## TypeScript Interfaces

```typescript
interface ArchiveOpenOptions {
  /** Flags for opening the archive */
  flags?: number;
}

interface ArchiveCreateOptions {
  /** Maximum number of files the archive can contain */
  maxFileCount?: number;
  /** Creation flags */
  flags?: number;
}

interface FileOpenOptions {
  /** Open flags */
  flags?: number;
}

/** readFile()/readFileAsync(): pass an encoding to get a string */
interface ReadFileOptions extends FileOpenOptions {
  encoding?: BufferEncoding;
}

interface FileArchiveOpenOptions {
  /** Archive priority (for nested archives in a patch chain) */
  priority?: number;
  /** Open flags */
  flags?: number;
}

interface AddFileOptions {
  /** File flags (compression, encryption, etc.) */
  flags?: number;
  /** Compression method for first sector (selects SFileAddFileEx) */
  compression?: number;
  /** Compression method for subsequent sectors (selects SFileAddFileEx) */
  compressionNext?: number;
}

interface WriteFileOptions {
  /** File flags (default: MPQ_FILE_COMPRESS | MPQ_FILE_REPLACEEXISTING) */
  flags?: number;
  /** Compression method (default: MPQ_COMPRESSION_ZLIB) */
  compression?: number;
  /** File timestamp (default: 0) */
  fileTime?: number;
  /** Locale ID (default: 0) */
  locale?: number;
  /** Encoding used when data is a string (default: 'utf-8') */
  encoding?: BufferEncoding;
}

interface CreateFileOptions {
  fileTime?: number;   // default: 0
  locale?: number;     // default: 0
  flags?: number;      // default: 0 (stored uncompressed)
}

interface AddWaveOptions {
  flags?: number;      // default: 0
  quality?: number;    // MPQ_WAVE_QUALITY_*, default: 1 (medium)
}

interface PatchArchiveOptions {
  prefix?: string;
  flags?: number;
}

/** An MPQ wildcard mask ("*.txt") or a RegExp tested against the file name */
type FilePattern = string | RegExp;

interface ExtractResult {
  /** Archive names written to disk */
  extracted: string[];
  /** Archive names that were unsafe or failed to extract */
  failed: string[];
}

interface ArchiveStats {
  fileCount: number;
  /** Sum of uncompressed sizes in bytes */
  totalSize: number;
  /** Sum of stored (compressed) sizes in bytes */
  compressedSize: number;
  /** compressedSize / totalSize (0 when nothing matched) */
  compressionRatio: number;
}

interface FileInfo {
  /** Full file name in the archive */
  name: string;
  /** Plain file name without path */
  plainName: string;
  /** Hash table index */
  hashIndex: number;
  /** Block table index */
  blockIndex: number;
  /** Uncompressed file size in bytes */
  fileSize: number;
  /** File flags (MPQ_FILE_*) */
  fileFlags: number;
  /** Compressed file size in bytes */
  compSize: number;
  /** File time (low 32 bits) */
  fileTimeLo: number;
  /** File time (high 32 bits) */
  fileTimeHi: number;
  /** Locale ID */
  locale: number;
}
```

The `FileInfo` interface is yielded by `archive.files()` and returned by `archive.listFiles()` and contains comprehensive metadata about files in the archive.

## Exported Constants

The library exports all StormLib constants. Here are the most commonly used:

### StormLib Version
- `STORMLIB_VERSION`: Version number (0x0929)
- `STORMLIB_VERSION_STRING`: Version string ("9.41")

### Error Codes
- `ERROR_AVI_FILE`: File is AVI, not MPQ (10000)
- `ERROR_UNKNOWN_FILE_KEY`: Cannot find file key (10001)
- `ERROR_CHECKSUM_ERROR`: Checksum mismatch (10002)
- `ERROR_FILE_INCOMPLETE`: File part missing (10006)

### Hash Table Sizes
- `HASH_TABLE_SIZE_MIN`: Minimum hash table size (4)
- `HASH_TABLE_SIZE_DEFAULT`: Default hash table size (4096)
- `HASH_TABLE_SIZE_MAX`: Maximum hash table size (524288)

### File Open Flags
- `SFILE_OPEN_FROM_MPQ`: Open from MPQ (0x00000000)
- `SFILE_OPEN_CHECK_EXISTS`: Only check if exists (0xFFFFFFFC)
- `SFILE_OPEN_ANY_LOCALE`: Open any locale (0xFFFFFFFE)
- `SFILE_OPEN_LOCAL_FILE`: Open local file (0xFFFFFFFF)

### Invalid Return Values
- `SFILE_INVALID_SIZE`: Invalid file size (0xFFFFFFFF)
- `SFILE_INVALID_POS`: Invalid file position (0xFFFFFFFF)
- `SFILE_INVALID_ATTRIBUTES`: Invalid attributes (0xFFFFFFFF)

### Verification Result Flags
- `VERIFY_OPEN_ERROR`: Failed to open (0x0001)
- `VERIFY_READ_ERROR`: Failed to read (0x0002)
- `VERIFY_FILE_HAS_SECTOR_CRC`: Has sector CRC (0x0004)
- `VERIFY_FILE_SECTOR_CRC_ERROR`: Sector CRC error (0x0008)
- `VERIFY_FILE_HAS_CHECKSUM`: Has CRC32 (0x0010)
- `VERIFY_FILE_CHECKSUM_ERROR`: CRC32 error (0x0020)
- `VERIFY_FILE_HAS_MD5`: Has MD5 (0x0040)
- `VERIFY_FILE_MD5_ERROR`: MD5 error (0x0080)

### Signature Types
- `SIGNATURE_TYPE_NONE`: No signature (0x0000)
- `SIGNATURE_TYPE_WEAK`: Weak signature (0x0001)
- `SIGNATURE_TYPE_STRONG`: Strong signature (0x0002)

### Archive Verification Results
- `ERROR_NO_SIGNATURE`: No signature (0)
- `ERROR_VERIFY_FAILED`: Verification failed (1)
- `ERROR_WEAK_SIGNATURE_OK`: Weak signature OK (2)
- `ERROR_WEAK_SIGNATURE_ERROR`: Weak signature error (3)
- `ERROR_STRONG_SIGNATURE_OK`: Strong signature OK (4)
- `ERROR_STRONG_SIGNATURE_ERROR`: Strong signature error (5)

### Locale
- `LANG_NEUTRAL`: Neutral locale (0x00)

### File Seek Methods
- `FILE_BEGIN`: Seek from beginning (0)
- `FILE_CURRENT`: Seek from current position (1)
- `FILE_END`: Seek from end (2)

For a complete list of all constants, see [lib/constants.ts](lib/constants.ts).

## Common File Flags

The library exports all StormLib constants. Import them to use in your code:

```typescript
import {
  // File flags
  MPQ_FILE_IMPLODE,
  MPQ_FILE_COMPRESS,
  MPQ_FILE_ENCRYPTED,
  MPQ_FILE_FIX_KEY,
  MPQ_FILE_SINGLE_UNIT,
  MPQ_FILE_SECTOR_CRC,
  MPQ_FILE_REPLACEEXISTING,
  
  // Compression types
  MPQ_COMPRESSION_HUFFMANN,
  MPQ_COMPRESSION_ZLIB,
  MPQ_COMPRESSION_PKWARE,
  MPQ_COMPRESSION_BZIP2,
  MPQ_COMPRESSION_LZMA,
  
  // Archive open flags
  MPQ_OPEN_NO_LISTFILE,
  MPQ_OPEN_NO_ATTRIBUTES,
  MPQ_OPEN_CHECK_SECTOR_CRC,
  MPQ_OPEN_READ_ONLY,
  
  // Archive create flags
  MPQ_CREATE_LISTFILE,
  MPQ_CREATE_ATTRIBUTES,
  MPQ_CREATE_ARCHIVE_V1,
  MPQ_CREATE_ARCHIVE_V2,
  
  // Verification flags
  SFILE_VERIFY_SECTOR_CRC,
  SFILE_VERIFY_FILE_CRC,
  SFILE_VERIFY_FILE_MD5,
  SFILE_VERIFY_ALL,
  
  // And many more...
} from '@jamiephan/stormlib';
```

### File Flags

```typescript
// Compression and storage
const MPQ_FILE_IMPLODE = 0x00000100;        // Implode compression (old)
const MPQ_FILE_COMPRESS = 0x00000200;       // Compress using multiple methods
const MPQ_FILE_ENCRYPTED = 0x00010000;      // File is encrypted
const MPQ_FILE_FIX_KEY = 0x00020000;        // File encryption key is fixed
const MPQ_FILE_PATCH_FILE = 0x00100000;     // File is a patch file
const MPQ_FILE_SINGLE_UNIT = 0x01000000;    // File stored as single unit
const MPQ_FILE_DELETE_MARKER = 0x02000000;  // File is a deletion marker
const MPQ_FILE_SECTOR_CRC = 0x04000000;     // File has sector CRC
const MPQ_FILE_SIGNATURE = 0x10000000;      // File is a signature
const MPQ_FILE_EXISTS = 0x80000000;         // File exists
const MPQ_FILE_REPLACEEXISTING = 0x80000000;// Replace existing file

// Example: Add a compressed file
archive.addFile('/local/file.txt', 'file.txt', { 
  flags: MPQ_FILE_COMPRESS 
});

// Example: Add compressed and encrypted file
archive.addFile('/local/secret.txt', 'secret.txt', { 
  flags: MPQ_FILE_COMPRESS | MPQ_FILE_ENCRYPTED 
});
```

### Compression Types

```typescript
const MPQ_COMPRESSION_HUFFMANN = 0x01;      // Huffman compression
const MPQ_COMPRESSION_ZLIB = 0x02;          // ZLIB compression
const MPQ_COMPRESSION_PKWARE = 0x08;        // PKWARE DCL compression
const MPQ_COMPRESSION_BZIP2 = 0x10;         // BZIP2 compression
const MPQ_COMPRESSION_SPARSE = 0x20;        // Sparse compression
const MPQ_COMPRESSION_ADPCM_MONO = 0x40;    // ADPCM mono compression
const MPQ_COMPRESSION_ADPCM_STEREO = 0x80;  // ADPCM stereo compression
const MPQ_COMPRESSION_LZMA = 0x12;          // LZMA compression

// Example: Use ZLIB compression (routes through SFileAddFileEx)
archive.addFile('/local/file.txt', 'file.txt', {
  flags: MPQ_FILE_COMPRESS,
  compression: MPQ_COMPRESSION_ZLIB,
  compressionNext: MPQ_COMPRESSION_ZLIB
});
```

### Archive Flags

```typescript
// Open flags
const MPQ_OPEN_NO_LISTFILE = 0x00010000;      // Don't load listfile
const MPQ_OPEN_NO_ATTRIBUTES = 0x00020000;    // Don't load attributes
const MPQ_OPEN_NO_HEADER_SEARCH = 0x00040000; // Don't search for header
const MPQ_OPEN_FORCE_MPQ_V1 = 0x00080000;     // Force MPQ v1 format
const MPQ_OPEN_CHECK_SECTOR_CRC = 0x00100000; // Check sector CRC
const MPQ_OPEN_READ_ONLY = 0x00000100;        // Read-only access

// Create flags
const MPQ_CREATE_LISTFILE = 0x00100000;       // Create listfile
const MPQ_CREATE_ATTRIBUTES = 0x00200000;     // Create attributes file
const MPQ_CREATE_SIGNATURE = 0x00400000;      // Create signature
const MPQ_CREATE_ARCHIVE_V1 = 0x00000000;     // MPQ v1 (up to 4GB)
const MPQ_CREATE_ARCHIVE_V2 = 0x01000000;     // MPQ v2 (larger than 4GB)
const MPQ_CREATE_ARCHIVE_V3 = 0x02000000;     // MPQ v3
const MPQ_CREATE_ARCHIVE_V4 = 0x03000000;     // MPQ v4

// Example: Create archive with listfile
const archive = Archive.create('/path/to/archive.mpq', {
  maxFileCount: 1000,
  flags: MPQ_CREATE_LISTFILE | MPQ_CREATE_ATTRIBUTES
});
```

## Advanced Usage

### Direct Binding Access

For advanced users who need direct access to the native bindings:

```typescript
import { MPQArchiveBinding, MPQArchive, MPQFile } from '@jamiephan/stormlib';

const archive: MPQArchive = new MPQArchiveBinding();
archive.SFileOpenArchive('/path/to/archive.mpq', 0);

const file: MPQFile = archive.SFileOpenFileEx('filename.txt', 0);
const size = file.SFileGetFileSize();
const content = file.SFileReadFile(size);
file.SFileCloseFile();

archive.SFileCloseArchive();
```

### Binding Naming Convention

The low-level bindings use **exact names from StormLib.h**:
- C++ function: `SFileOpenArchive` → JS binding: `SFileOpenArchive`
- C++ function: `SFileGetFileSize` → JS binding: `SFileGetFileSize`
- Interfaces are prefixed with `MPQ`: `MPQArchive`, `MPQFile`, etc.

The high-level wrapper simplifies these names:
- Binding: `SFileOpenArchive` → Wrapper: `Archive.open()`
- Binding: `SFileGetFileSize` → Wrapper: `getSize()`

See [BINDING_NAMING_CONVENTION.md](BINDING_NAMING_CONVENTION.md) for complete details.

## Performance Tips

1. **Use `readAll()` for small files**: More efficient than multiple `read()` calls
2. **Use `read(size)` for large files**: Better memory management for streaming
3. **Call `compact()` after modifications**: Removes unused space and optimizes the archive
4. **Close files and archives**: Always close resources when done (`try/finally` or `using`) to prevent handle leaks
5. **Batch operations**: Make all modifications before compacting for better performance

## Error Handling

Methods that fail throw (or reject with) a `StormError` carrying the numeric
StormLib `code` and its symbolic `codeName`. Close archives and files with
`try/finally` or `using`:

```typescript
import { Archive, StormError, StormErrorCode } from '@jamiephan/stormlib';

let archive: Archive | undefined;
try {
  archive = Archive.open('/path/to/archive.mpq');

  if (archive.hasFile('some-file.txt')) {
    const file = archive.openFile('some-file.txt');
    try {
      const content = file.readAll();
    } finally {
      file.close();
    }
  }
} catch (error) {
  if (error instanceof StormError && error.code === StormErrorCode.FileNotFound) {
    console.error('Archive not found');
  } else {
    throw error;
  }
} finally {
  archive?.close();
}
```

With `using`:

```typescript
try {
  using archive = Archive.open('/path/to/archive.mpq');

  if (archive.hasFile('some-file.txt')) {
    using file = archive.openFile('some-file.txt');
    const content = file.readAll();
  }
} catch (error) {
  if (error instanceof StormError && error.code === StormErrorCode.FileNotFound) {
    console.error('Archive not found');
  } else {
    throw error;
  }
} // file and archive are closed before the catch block runs
```

## License

MIT

## Credits

- [StormLib](https://github.com/ladislav-zezula/StormLib) by Ladislav Zezula
