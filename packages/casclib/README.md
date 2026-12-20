# @jamiephan/casclib

[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fcasclib?logo=npm&label=%40jamiephan%2Fcasclib)](https://www.npmjs.com/package/@jamiephan/casclib)
[![NPM Last Update](https://img.shields.io/npm/last-update/%40jamiephan%2Fcasclib?logo=npm&label=%40jamiephan%2Fcasclib)](https://www.npmjs.com/package/@jamiephan/casclib)
[![NPM Type Definitions](https://img.shields.io/npm/types/%40jamiephan%2Fcasclib?logo=npm&label=%40jamiephan%2Fcasclib)](https://www.npmjs.com/package/@jamiephan/casclib)
[![NPM Unpacked Size](https://img.shields.io/npm/unpacked-size/%40jamiephan%2Fcasclib?logo=npm&label=%40jamiephan%2Fcasclib)](https://www.npmjs.com/package/@jamiephan/casclib)

Node.js native bindings for [CascLib](https://github.com/ladislav-zezula/CascLib) - A library to read CASC (Content Addressable Storage Container) from modern Blizzard games.

## Features

- Read CASC storage archives (local and online)
- Extract files from modern Blizzard games
- Promise-based async API — storage opening and file reads run on worker threads, never blocking the event loop
- Structured errors (`CascError` with numeric `code` and symbolic `codeName`)
- Static factories (`Storage.open(...)`) and lazy file iteration (`for (const f of storage.files('*.xml'))`)
- TypeScript support with full type definitions
- Cross-platform prebuilt binaries: Windows, Linux, and macOS (x64 and arm64)
- Both CommonJS and ES Module support
- High-level wrapper API for ease of use
- Low-level bindings for advanced usage

## Supported Games

Any game using CASC storage format, including but not limited to:
- Heroes of the Storm
- World of Warcraft
- Diablo III & IV
- Overwatch
- Starcraft II
- Warcraft III: Reforged

## Command Line

If you wish to use the command line interface instead of the library, you can run the following commands. Skip this section if you only intend to use the library programmatically.

```bash
npx @jamiephan/casclib --help
npx @jamiephan/casclib info "/path/to/HeroesData"
npx @jamiephan/casclib list "/path/to/HeroesData" --mask "*.xml" --long
npx @jamiephan/casclib cat "/path/to/HeroesData" "mods/core.stormmod/base.stormdata/DataBuildId.txt"
npx @jamiephan/casclib extract "/path/to/HeroesData" --mask "*.xml" --output ./out
```

| Command | Output / behavior |
| --- | --- |
| `info <storage>` | Product code, build number and total file count; `--json` for JSON |
| `list <storage>` | File names, one per line; `-l` adds sizes, `--json` prints an array of `{ name, size }`, `--json-lines` one object per line |
| `cat <storage> <file>` | Raw file bytes on stdout, with no added newline |
| `extract <storage> [files...]` | Extracts the named files, or all files matching `--mask` (default `*`, all files), into `-o, --output <dir>` (default `.`), keeping their paths |

### Online storage

With `--online`, `<storage>` is a [TACT product code](https://wowdev.wiki/TACT)
(`hero`, `s2`, `wow`, ...) and data is downloaded from Blizzard's CDN. The first
run can take several minutes; downloads are cached for later runs. Without options,
this connects to region `us` through `http://us.patch.battle.net:1119` and caches
under the system temp directory.

```bash
npx @jamiephan/casclib info hero --online
npx @jamiephan/casclib list hero --online --region eu --mask "*.xml"
npx @jamiephan/casclib extract hero --online --cache ./casc-cache --mask "*.txt" -o ./out
```

| Option | Meaning |
| --- | --- |
| `--region <code>` | Region such as `us`, `eu`, `kr` (default `us`) |
| `--cache <dir>` | Download cache (default `$CASCLIB_CACHE_DIR`, else `casclib` in the system temp directory, e.g. `/tmp/casclib`). The OS may clear temp, so point this at a lasting directory to keep downloads between sessions |
| `--cdn <url>` | CDN server (default `http://us.patch.battle.net:1119`) |

A raw CascLib connection string (`cache*product[*region]`) is still accepted in
place of the product code.

### Selecting files

`list` and `extract` take `-m, --mask <pattern>` (default `*`, all files) and
`-x, --exclude <pattern>`, both repeatable: a file is selected when it matches any mask and no exclude. `*` matches
any run of characters (including path separators) and `?` one character. Matching
ignores case and treats `/` and `\` as the same. Quote patterns so the shell does not
expand them. `--listfile <path>` supplies an external listfile to resolve file names.

### Conventions

- `extract` never overwrites existing files unless `-f, --force` is given. Names
  that would escape the output directory are skipped. A failed file is reported and
  extraction continues; the exit status is then 1.
- `-v, --verbose` lists each extracted file and shows full native error details.
- Errors go to stderr as `casclib: <file>: <reason>`. Exit status is 0 on success,
  1 on failure and 2 for invalid usage.
- `cat` and `extract` read each file into memory, so memory use scales with file size.
- Use `casclib <command> --help` for every option and `--version` for the package version.

Note: When installed globally (using `npm install -g @jamiephan/casclib`), the executable is named `casclib`.

## Installation

```bash
npm install @jamiephan/casclib
```

Or with pnpm:

```bash
pnpm add @jamiephan/casclib
```

Prebuilt binaries are included for Windows, macOS, and Linux (glibc and musl/Alpine), each on x64 and arm64, so no compiler is needed there. On any other platform the install script compiles the addon from source, which requires Python 3 and a C/C++ toolchain (e.g. `build-essential` on Debian/Ubuntu, `build-base` on Alpine).

pnpm 10+ and Bun don't run dependency install scripts by default. If a source build is needed, allow it with `pnpm approve-builds` (pnpm) or by adding `@jamiephan/casclib` to `trustedDependencies` (Bun).

### WebAssembly fallback (experimental)

When no native build can be loaded (no matching prebuild and no compiler), the package falls back to a WebAssembly build of the same addon (`prebuilds/wasm32/casclib.{js,wasm}`, built with Emscripten + [emnapi](https://github.com/toyobayashi/emnapi)). It runs in Node.js only, with the same API, and reads and writes the host filesystem directly. Expect it to be somewhat slower than native. Async methods run on worker threads. Set `CASCLIB_FORCE_WASM=1` to force it, and check which one is in use with:

```ts
import { runtime } from '@jamiephan/casclib';
console.log(runtime); // 'native' or 'wasm'
```

The wasm build has no network layer: `Storage.openOnline`, `openOnlineAsync` and `openEx(…, { online: true })` throw a `CascError` with `codeName` `ERROR_NOT_SUPPORTED`. Local storages work.


## Architecture

This package provides two layers of API:

1. **High-level Wrapper API** (Recommended) - `Storage` and `File` classes with simplified method names
2. **Low-level Bindings API** (Advanced) - Direct access to native bindings with CascLib.h names (interfaces: `CascStorage`, `CascFile`)

Most users should use the high-level wrapper API as shown in all examples below. The low-level bindings use exact function names from CascLib.h (e.g., `CascOpenStorage`, `CascOpenFile`).

For more details, see [BINDING_NAMING_CONVENTION.md](BINDING_NAMING_CONVENTION.md).

## Usage

### Import

The package supports both CommonJS and ES Module imports:

```javascript
// ES Module (recommended)
import { Storage, File } from '@jamiephan/casclib';

// CommonJS
const { Storage, File } = require('@jamiephan/casclib');

// Advanced: Direct binding access (low-level API)
import { CascStorageBinding, CascStorage, CascFile } from '@jamiephan/casclib';

// Import constants and enums
import { 
  CASC_OPEN_BY_NAME, 
  CASC_LOCALE_ENUS, 
  CascStorageInfoClass,
  CascFileInfoClass 
} from '@jamiephan/casclib';
```

### Quick start

```typescript
import { Storage, CascError } from '@jamiephan/casclib';

// Static factories return an already-opened storage.
// Async variants run on a worker thread — opening an online storage can
// take minutes (CDN downloads), so never use the sync variant in a server.
const storage = await Storage.openOnlineAsync('/tmp/casc-cache*hero*us');

try {
  // Promise-based file read (decompression/downloads off the event loop)
  const buf = await storage.readFileAsync('mods/core.stormmod/base.stormdata/DataBuildId.txt');
  console.log(buf.toString('utf-8'));

  // Lazy iteration — the native find handle is released even on early break
  for (const entry of storage.files('*.xml')) {
    console.log(entry.fileName, entry.fileSize);
  }
} catch (err) {
  if (err instanceof CascError) {
    // Structured error info from GetCascError()
    console.error(err.code, err.codeName, err.message);
  }
  throw err;
} finally {
  storage.close();
}
```

#### Automatic cleanup with `using`

`Storage` and `File` implement `Symbol.dispose`, so they also work with the JavaScript
[`using` declaration](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/using)
(Node ≥24, TypeScript ≥5.2). A `using` variable is closed automatically when its
enclosing block or function exits, including when it throws, so it replaces the
`try/finally` + `close()` pair. `using` is optional: examples in this README that
open a storage or file show the explicit `close()` form first and the `using` form after it.

```typescript
import { Storage } from '@jamiephan/casclib';

async function main() {
  using storage = await Storage.openOnlineAsync('/tmp/casc-cache*hero*us');

  const buf = await storage.readFileAsync('mods/core.stormmod/base.stormdata/DataBuildId.txt');
  console.log(buf.toString('utf-8'));
} // storage.close() runs here
```

### Opening a CASC Storage

A `Storage` is always open: obtain one from a static factory, and close it when done.

```typescript
import { Storage } from '@jamiephan/casclib';

const storage = Storage.open('/path/to/heroes/HeroesData');
// or, without blocking the event loop:
// const storage = await Storage.openAsync('/path/to/heroes/HeroesData');

// Check if a file exists
if (storage.hasFile('mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml')) {
  console.log('File exists!');
}

// Get file information
const info = storage.getFileInfo('mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml');
if (info) {
  console.log(`File: ${info.name}, Size: ${info.size} bytes`);
}

storage.close();
```

With `using`, the storage closes at the end of the block, even if it throws:

```typescript
{
  using storage = Storage.open('/path/to/heroes/HeroesData');
  console.log(storage.getProductInfo());
} // storage.close() runs here
```

### Reading Files

```typescript
// Whole file: a Buffer, or a string when an encoding is given (like fs.readFileSync)
const bytes = storage.readFile('mods/core.stormmod/base.stormdata/DataBuildId.txt');
const text = storage.readFile('mods/core.stormmod/base.stormdata/DataBuildId.txt', 'utf-8');
const json = JSON.parse(storage.readFile('some/config.json', 'utf-8'));

// Off the event loop (for online storages a read can include CDN downloads)
const asyncText = await storage.readFileAsync('mods/core.stormmod/base.stormdata/DataBuildId.txt', 'utf-8');

// Streaming reads through a File
const file = storage.openFile('mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml');
try {
  const chunk = file.read(1024); // Read up to 1024 bytes
  file.setPosition(0);           // Back to the beginning
  console.log(`Size: ${file.getSize()}, Position: ${file.getPosition()}`);
  const content = file.readAll();
} finally {
  file.close();
}
```

With `using`:

```typescript
{
  using file = storage.openFile('mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml');
  const chunk = file.read(1024);
  const content = file.readAll();
} // file.close() runs here
```

### Online Storage

```typescript
// Connect to online CASC storage
// Format: local_cache_folder[*cdn_server_url]*code_name[*region]
// Opening downloads manifests from the CDN and can take minutes — prefer the async factory.

// Windows - Basic usage with cache folder and product code
const storage = await Storage.openOnlineAsync('C:/Temp/CASC/Cache*hero');

// Linux - Basic usage
// await Storage.openOnlineAsync('/tmp/casc/cache*hero');

// With CDN server specified
// await Storage.openOnlineAsync('C:/Temp/CASC/Cache*http://us.patch.battle.net:1119*hero');

// With region specified (uses default CDN)
// await Storage.openOnlineAsync('/tmp/casc/cache*hero*us');

// Full format with all parameters
// await Storage.openOnlineAsync('C:/Temp/CASC/Cache*http://us.patch.battle.net:1119*hero*us');

try {
  const name = 'mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml';
  if (storage.hasFile(name)) {
    console.log(await storage.readFileAsync(name, 'utf-8'));
  }
} finally {
  storage.close();
}
```

With `using`:

```typescript
async function readOnline() {
  using storage = await Storage.openOnlineAsync('/tmp/casc/cache*hero*us');
  const name = 'mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml';
  if (storage.hasFile(name)) {
    console.log(await storage.readFileAsync(name, 'utf-8'));
  }
} // storage.close() runs here
```

### Finding Files

```typescript
// Lazy iteration with a CASC wildcard mask (filtered natively)
for (const entry of storage.files('*.xml')) {
  console.log(`Found: ${entry.fileName} (${entry.fileSize} bytes)`);
}

// Or a RegExp tested against each fileName
for (const entry of storage.files(/\.stormmap$/i)) {
  console.log(entry.fileName);
}

// Everything as an array
const xmlFiles = storage.listFiles('*.xml');
const names = storage.listFiles(/abathur/i).map(f => f.fileName);

// Iterating the storage itself yields every file
for (const entry of storage) { /* ... */ }
```

Each iteration owns its own native find handle, so loops can nest, and the handle is released on exhaustion, `break`, or throw.

### Encryption Keys

```typescript
// Add encryption key (for encrypted files)
storage.addEncryptionKey(0x12345678, Buffer.from('your-key-data'));

// Or add from string
storage.addStringEncryptionKey(0x12345678, 'your-key-string');

// Import keys from file
storage.importKeysFromFile('/path/to/keys.txt');

// Find a key
const keyData = storage.findEncryptionKey(0x12345678);
if (keyData) {
  console.log('Key found:', keyData);
}
```

### Complete Example

```typescript
import { Storage, CascError } from '@jamiephan/casclib';

async function readGameFile() {
  const storage = await Storage.openAsync('/path/to/heroes/HeroesData');

  try {
    const heroDataPath = 'mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml';
    if (!storage.hasFile(heroDataPath)) return;

    const content = await storage.readFileAsync(heroDataPath, 'utf-8');
    console.log(`File size: ${storage.getFileSize(heroDataPath)} bytes`);
    console.log('Content:', content);
  } catch (err) {
    if (err instanceof CascError) console.error(err.codeName, err.message);
    throw err;
  } finally {
    storage.close();
  }
}

readGameFile();
```

With `using`:

```typescript
import { Storage, CascError } from '@jamiephan/casclib';

async function readGameFile() {
  using storage = await Storage.openAsync('/path/to/heroes/HeroesData');

  const heroDataPath = 'mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml';
  if (!storage.hasFile(heroDataPath)) return;

  try {
    const content = await storage.readFileAsync(heroDataPath, 'utf-8');
    console.log(`File size: ${storage.getFileSize(heroDataPath)} bytes`);
    console.log('Content:', content);
  } catch (err) {
    if (err instanceof CascError) console.error(err.codeName, err.message);
    throw err;
  }
} // storage.close() runs here, on every exit path

readGameFile();
```

## API Reference

### Storage

#### Opening (static factories)

A `Storage` is open from the moment a factory returns it until `close()`. There is no unopened state and no instance `open()` method. Every factory throws (or rejects with) a `CascError` if the storage cannot be opened.

##### `Storage.open(path: string, options?: StorageOpenOptions): Storage`
Opens a local CASC storage.

**Parameters:**
- `path`: Path to the CASC storage directory (e.g., `/path/to/game/Data`)
- `options`: Optional opening options
  - `flags`: Opening flags (number)

**Example:**
```typescript
const storage = Storage.open('/path/to/heroes/HeroesData');
const withFlags = Storage.open('/path/to/heroes/HeroesData', { flags: 0 });
```

##### `Storage.openAsync(path: string, options?: StorageOpenOptions): Promise<Storage>`
Like `Storage.open`, but opens on a worker thread (does not block the event loop).

##### `Storage.openEx(params: string, options?: CascOpenStorageExOptions): Storage`
Opens a CASC storage with extended parameters (`CascOpenStorageEx`).

**Parameters:**
- `params`: Path or parameter string
- `options`: Extended opening options
  - `localPath`: Local path to storage
  - `codeName`: Product code name
  - `region`: Server region
  - `localeMask`: Locale mask for filtering files
  - `flags`: Opening flags
  - `buildKey`: Specific build key
  - `cdnHostUrl`: CDN host URL
  - `online`: Whether to use online mode

**Example:**
```typescript
const storage = Storage.openEx('/path/to/storage', {
  localPath: '/path/to/storage',
  codeName: 'hero',
  region: 'us',
  flags: 0
});
```

##### `Storage.openOnline(connection: string, options?: StorageOpenOptions): Storage`
Opens an online CASC storage. Opening downloads manifests and indexes from Blizzard's CDN and can block for minutes — prefer `Storage.openOnlineAsync`.

**Parameters:**
- `connection`: Connection string in the format: `local_cache_folder[*cdn_server_url]*code_name[*region]`
  - `local_cache_folder`: Local cache directory for downloaded game data (reusable across runs)
    - Windows: `C:/Temp/CASC/Cache`
    - Linux: `/tmp/casc/cache`
  - `cdn_server_url`: Optional CDN server URL (e.g., `http://us.patch.battle.net:1119`). If omitted, uses default CDN
  - `code_name`: TACT product code - see [TACT documentation](https://wowdev.wiki/TACT) for available codes
    - Examples: `hero` (Heroes of the Storm), `wow` (World of Warcraft), `s2` (StarCraft II), `d3` (Diablo III)
  - `region`: Optional server region (e.g., `us`, `eu`, `kr`, `tw`, `cn`). If omitted, defaults to `us`
- `options`: Optional opening options

**Examples:**
```typescript
// Windows - Minimal format: cache folder and product code
Storage.openOnline('C:/Temp/CASC/Cache*hero');

// Linux - Minimal format
Storage.openOnline('/tmp/casc/cache*hero');

// With CDN server specified
Storage.openOnline('C:/Temp/CASC/Cache*http://us.patch.battle.net:1119*hero');

// With region specified (uses default CDN)
Storage.openOnline('/tmp/casc/cache*hero*us');

// Full format with all parameters
Storage.openOnline('C:/Temp/CASC/Cache*http://us.patch.battle.net:1119*hero*us');

// World of Warcraft EU region
Storage.openOnline('/tmp/casc/cache*wow*eu');
```

##### `Storage.openOnlineAsync(connection: string, options?: StorageOpenOptions): Promise<Storage>`
Like `Storage.openOnline`, but opens on a worker thread. Same connection string format.

##### `new Storage(binding: CascStorage)`
Wraps an already-open low-level binding. Only needed when supplying your own `CascStorage` implementation (for example an in-memory fake in tests); use the static factories otherwise.

#### Lifecycle

##### `isOpen: boolean`
`true` from creation until `close()` succeeds.

##### `close(): boolean`
Closes the storage and releases resources. Files opened from it stay readable until they are closed themselves (CascLib reference-counts the storage). Throws if an async operation on this storage is still pending.

**Returns:** `true` if it was open, `false` if it was already closed.

```typescript
storage.close(); // true
storage.close(); // false
```

##### `[Symbol.dispose](): void`
Calls `close()`, so `using storage = Storage.open(...)` closes it at the end of the block.

#### Storage Information

##### `getStorageInfo(infoClass: CascStorageInfoClass): CascStorageInfo`
Gets storage information (`CascGetStorageInfo`).

**Parameters:**
- `infoClass`: The type of information to retrieve

**Returns:** Storage information object

##### `getTotalFileCount(): number`
Gets the total number of files in the storage. Convenience wrapper over `getStorageInfo`.

**Example:**
```typescript
console.log(`Storage contains ${storage.getTotalFileCount()} files`);
```

##### `getProductInfo(): { codeName: string; buildNumber: number }`
Gets the product code name and build number of the storage. Convenience wrapper over `getStorageInfo`.

**Example:**
```typescript
const { codeName, buildNumber } = storage.getProductInfo();
// { codeName: 'hero', buildNumber: 93571 }
```

#### File Operations

##### `openFile(filename: string, options?: FileOpenOptions): File`
Opens a file from the storage.

**Parameters:**
- `filename`: Name of the file to open (use backslashes for paths)
- `options`: Optional opening options
  - `flags`: Open flags (number)

**Returns:** A `File` object

**Example:**
```typescript
const file = storage.openFile('mods/heroesdata.stormmod/base.stormdata/gamedata/heroes/abathurdata/abathurdata.xml');
```

##### `hasFile(filename: string): boolean`
Checks if a file exists in the storage.

**Parameters:**
- `filename`: Name of the file to check

**Returns:** `true` if file exists, `false` otherwise

**Example:**
```typescript
if (storage.hasFile('some-file.txt')) {
  console.log('File exists!');
}
```

##### `getFileInfo(filename: string): FileInfo | null`
Gets information about a file.

**Parameters:**
- `filename`: Name of the file

**Returns:** File information object or `null` if file doesn't exist

**TypeScript Interface:**
```typescript
interface FileInfo {
  name: string;
  size: number;
}
```

**Example:**
```typescript
const info = storage.getFileInfo('some-file.txt');
if (info) {
  console.log(`Name: ${info.name}, Size: ${info.size} bytes`);
}
```

##### `getFileSize(filename: string): number`
Gets the size of a file without reading its contents. Throws `CascError` if the file does not exist.

**Example:**
```typescript
const size = storage.getFileSize('some-file.txt');
```

#### Reading & Extracting

##### `readFile(filename: string, options?: FileOpenOptions): Buffer`
##### `readFile(filename: string, options: BufferEncoding | ReadFileOptions): string`
Reads a whole file from storage (opens and closes the file internally). Same convention as `fs.readFileSync`: returns a `Buffer`, or a `string` when an encoding is given — either as the second argument or as `encoding` in the options object.

**Parameters:**
- `filename`: Name of the file
- `options`: An encoding (e.g. `'utf-8'`), or an object with
  - `flags`: Open flags (number)
  - `encoding`: Decode the content to a string

**Example:**
```typescript
const bytes = storage.readFile('mods/core.stormmod/base.stormdata/DataBuildId.txt');
const buildId = storage.readFile('mods/core.stormmod/base.stormdata/DataBuildId.txt', 'utf-8');
const sameThing = storage.readFile('mods/core.stormmod/base.stormdata/DataBuildId.txt', { encoding: 'utf-8' });
const config = JSON.parse(storage.readFile('some/config.json', 'utf-8'));
```

##### `readFileAsync(filename: string, options?: FileOpenOptions): Promise<Buffer>`
##### `readFileAsync(filename: string, options: BufferEncoding | ReadFileOptions): Promise<string>`
Like `readFile`, but the read runs on a worker thread (does not block the event loop). Same return convention.

```typescript
const text = await storage.readFileAsync('mods/core.stormmod/base.stormdata/DataBuildId.txt', 'utf-8');
```

##### `extractFile(filename: string, destination: string): number`
Extracts a file from storage to a path on disk. Returns the number of bytes written.

##### `extractFileAsync(filename: string, destination: string): Promise<number>`
Like `extractFile`, but reads and writes without blocking the event loop.

##### `extractFiles(outputDir: string, pattern?: FilePattern): ExtractResult`
Extracts every file matching a CASC mask (string) or regular expression to a directory, preserving the storage's directory structure (subdirectories are created as needed). Files that cannot be extracted (e.g. encrypted without keys) and names that would escape `outputDir` are skipped and reported in `failed`.

**Parameters:**
- `outputDir`: Output directory
- `pattern`: CASC mask like `'*.txt'` or a RegExp tested against `fileName` (default: all files)

**Returns:** `ExtractResult` — the file names that were `extracted` and the ones that `failed`

**Example:**
```typescript
const { extracted, failed } = storage.extractFiles('./out', /\.xml$/i);
console.log(`Extracted ${extracted.length} files (${failed.length} failed)`);
```

##### `extractFilesAsync(outputDir: string, pattern?: FilePattern): Promise<ExtractResult>`
Like `extractFiles`, but reads and writes on worker threads without blocking the event loop. Files are extracted sequentially — a storage handle must not run concurrent operations.

#### File Enumeration

A `FilePattern` is either a CASC wildcard mask string (e.g. `*.xml`, `Interface\\*`), filtered natively, or a `RegExp` tested against each entry's `fileName`. CASC find data normalizes file names to lowercase, so case-insensitive regexes (`/i`) are usually what you want.

##### `files(pattern?: FilePattern, listFile?: string): IterableIterator<CascFindData>`
Lazily iterates matching files (default: all files). Every iteration owns its own native find handle, so iterations can nest or interleave; the handle is released on exhaustion, `break`, or throw.

**Parameters:**
- `pattern`: Mask string or RegExp (default: `'*'`)
- `listFile`: Optional external listfile used to resolve file names

**Example:**
```typescript
for (const entry of storage.files('*.xml')) {
  console.log(entry.fileName, entry.fileSize);
}

for (const entry of storage.files(/\.stormmap$/i)) {
  if (entry.fileSize > 1_000_000) break; // the find handle is released
}
```

##### `listFiles(pattern?: FilePattern, listFile?: string): CascFindData[]`
Every file matching a pattern, as an array.

**Example:**
```typescript
const allFiles = storage.listFiles();
const xmlFiles = storage.listFiles('*.xml');
const maps = storage.listFiles(/\.stormmap$/i).map(f => f.fileName);
console.log(`Found ${xmlFiles.length}/${allFiles.length} files`);
```

##### `[Symbol.iterator](): IterableIterator<CascFindData>`
Iterating a `Storage` yields every file in it (same as `files()`).

```typescript
for (const entry of storage) console.log(entry.fileName);
```

The upstream single-cursor `CascFindFirstFile` / `CascFindNextFile` / `CascFindClose` trio is not part of the wrapper; it remains available on the low-level `CascStorageBinding` (see [Direct Binding Access](#direct-binding-access)).

#### Encryption Key Management

##### `addEncryptionKey(keyName: number, key: Buffer): boolean`
Adds an encryption key to the storage.

**Parameters:**
- `keyName`: Name/ID of the key
- `key`: Key data as Buffer

**Returns:** `true` if added successfully

**Example:**
```typescript
const keyData = Buffer.from('your-key-bytes');
storage.addEncryptionKey(0x12345678, keyData);
```

##### `addStringEncryptionKey(keyName: number, keyStr: string): boolean`
Adds an encryption key from a string.

**Parameters:**
- `keyName`: Name/ID of the key
- `keyStr`: Key as string

**Returns:** `true` if added successfully

**Example:**
```typescript
storage.addStringEncryptionKey(0x12345678, 'your-key-string');
```

##### `importKeysFromString(keyList: string): boolean`
Imports encryption keys from a string.

**Parameters:**
- `keyList`: String containing key list

**Returns:** `true` if imported successfully

##### `importKeysFromFile(filePath: string): boolean`
Imports encryption keys from a file.

**Parameters:**
- `filePath`: Path to the key file

**Returns:** `true` if imported successfully

**Example:**
```typescript
storage.importKeysFromFile('/path/to/keys.txt');
```

##### `findEncryptionKey(keyName: number): Buffer | null`
Finds an encryption key by name.

**Parameters:**
- `keyName`: Name/ID of the key

**Returns:** Key data or `null` if not found

**Example:**
```typescript
const key = storage.findEncryptionKey(0x12345678);
if (key) {
  console.log('Key found:', key);
}
```

##### `getNotFoundEncryptionKey(): number | null`
Gets the name of an encryption key that was not found.

**Returns:** Key name or `null`

---

### File

#### Constructor

The `File` class is instantiated by calling `storage.openFile()`. Do not construct it directly.

#### File Reading

##### `read(bytesToRead?: number): Buffer`
Reads data from the file at the current position.

**Parameters:**
- `bytesToRead`: Number of bytes to read (default: 4096)

**Returns:** Buffer containing the read data

**Example:**
```typescript
const chunk = file.read(1024); // Read 1024 bytes
```

##### `readAll(): Buffer`
Reads all data from the file.

**Returns:** Buffer containing all file data

**Example:**
```typescript
const content = file.readAll();
console.log(content.toString());
```

##### `readAllAsync(): Promise<Buffer>`
Like `readAll()`, but the read runs on a worker thread. Other calls on this file (including `close()`) throw until it settles.

#### File Information

##### `getSize(): number`
Gets the file size in bytes (64-bit).

**Example:**
```typescript
const size = file.getSize();
console.log(`File size: ${size} bytes`);
```

##### `getFileInfo(infoClass: CascFileInfoClass): CascFileInfoResult`
Gets detailed file information (`CascGetFileInfo`).

**Parameters:**
- `infoClass`: The type of information to retrieve, e.g. `CascFileInfoClass.FullInfo`

**Returns:** File information result object

```typescript
import { CascFileInfoClass } from '@jamiephan/casclib';
const { contentSize, encodedSize } = file.getFileInfo(CascFileInfoClass.FullInfo);
```

#### File Position

##### `getPosition(): number`
Gets the current read position in bytes (64-bit).

**Example:**
```typescript
const pos = file.getPosition();
console.log(`Current position: ${pos}`);
```

##### `setPosition(position: number, moveMethod?: number): number`
Moves the read position (64-bit).

**Parameters:**
- `position`: Offset in bytes
- `moveMethod`: `FILE_BEGIN` (default), `FILE_CURRENT`, or `FILE_END`

**Returns:** The new position

**Example:**
```typescript
import { FILE_CURRENT, FILE_END } from '@jamiephan/casclib';
file.setPosition(0);               // Reset to beginning
file.setPosition(100);             // Jump to byte 100
file.setPosition(16, FILE_CURRENT); // Skip 16 bytes
file.setPosition(0, FILE_END);     // Seek to the end
```

#### File Operations

##### `setFileFlags(flags: number): boolean`
Sets file flags.

**Parameters:**
- `flags`: Flags to set

**Returns:** `true` if set successfully

##### `close(): boolean`
Closes the file and releases resources. Throws if an async read is still pending.

**Returns:** `true` if it was open, `false` if it was already closed

**Example:**
```typescript
file.close();
```

##### `[Symbol.dispose](): void`
Calls `close()`, so `using file = storage.openFile(...)` closes it at the end of the block.

---

## TypeScript Interfaces

```typescript
interface StorageOpenOptions {
  flags?: number;
}

interface FileOpenOptions {
  flags?: number;
}

interface ReadFileOptions extends FileOpenOptions {
  encoding?: BufferEncoding;
}

// CASC wildcard mask ('*.txt') or a RegExp tested against fileName
type FilePattern = string | RegExp;

interface ExtractResult {
  extracted: string[]; // storage names written to disk
  failed: string[];    // unsafe names, or files that failed to read/write
}

interface CascOpenStorageExOptions {
  localPath?: string;
  codeName?: string;
  region?: string;
  localeMask?: number;
  flags?: number;
  buildKey?: string;
  cdnHostUrl?: string;
  online?: boolean;
}

interface FileInfo {
  name: string;
  size: number;
}

interface CascFindData {
  fileName: string;
  ckey: Buffer;
  ekey: Buffer;
  tagBitMask: number;
  fileSize: number;
  plainName: string | null;
  fileDataId: number;
  localeFlags: number;
  contentFlags: number;
  spanCount: number;
  available: boolean;
  nameType: CascNameType;
}

interface CascStorageInfo {
  fileCount?: number;
  features?: number;
  codeName?: string;
  buildNumber?: number;
}

interface CascFileInfoResult {
  ckey?: Buffer;
  ekey?: Buffer;
  dataFileName?: string;
  storageOffset?: number;
  segmentOffset?: number;
  tagBitMask?: number;
  fileNameHash?: number;
  contentSize?: number;
  encodedSize?: number;
  segmentIndex?: number;
  spanCount?: number;
  fileDataId?: number;
  localeFlags?: number;
  contentFlags?: number;
}
```

## Enums

```typescript
enum CascStorageInfoClass {
  LocalFileCount = 0,
  TotalFileCount = 1,
  Features = 2,
  InstalledLocales = 3,
  Product = 4,
  Tags = 5,
  PathProduct = 6
}

enum CascFileInfoClass {
  ContentKey = 0,
  EncodedKey = 1,
  FullInfo = 2,
  SpanInfo = 3
}

enum CascNameType {
  Full = 0,
  DataId = 1,
  CKey = 2,
  EKey = 3
}
```

## Constants

The package exports numerous constants from CascLib. Here are some commonly used ones:

### File Open Flags
```typescript
CASC_OPEN_BY_NAME      // Open file by name
CASC_OPEN_BY_CKEY      // Open file by content key
CASC_OPEN_BY_EKEY      // Open file by encoded key
CASC_OPEN_BY_FILEID    // Open file by file ID
CASC_STRICT_DATA_CHECK // Enable strict data checking
CASC_OVERCOME_ENCRYPTED // Try to overcome encryption
```

### Locale Flags
```typescript
CASC_LOCALE_ALL        // All locales
CASC_LOCALE_ENUS       // English (US)
CASC_LOCALE_KOKR       // Korean
CASC_LOCALE_FRFR       // French
CASC_LOCALE_DEDE       // German
CASC_LOCALE_ZHCN       // Chinese (Simplified)
CASC_LOCALE_ESES       // Spanish (Spain)
CASC_LOCALE_ZHTW       // Chinese (Traditional)
CASC_LOCALE_ENGB       // English (GB)
// ... and more
```

### Content Flags
```typescript
CASC_CFLAG_INSTALL           // Install file
CASC_CFLAG_LOAD_ON_WINDOWS   // Load on Windows
CASC_CFLAG_LOAD_ON_MAC       // Load on macOS
CASC_CFLAG_ENCRYPTED         // File is encrypted
CASC_CFLAG_NO_COMPRESSION    // No compression
// ... and more
```

### Feature Flags
```typescript
CASC_FEATURE_FILE_NAMES          // Storage has file names
CASC_FEATURE_FILE_DATA_IDS       // Storage has file data IDs
CASC_FEATURE_LOCALE_FLAGS        // Storage has locale flags
CASC_FEATURE_ONLINE              // Online storage
// ... and more
```

### File Positioning
```typescript
FILE_BEGIN     // Beginning of file
FILE_CURRENT   // Current position
FILE_END       // End of file
```

See [lib/bindings.ts](lib/bindings.ts) for a complete list of available constants.

## Advanced Usage

### Direct Binding Access

For advanced users who need direct access to the native bindings with exact CascLib.h function names:

```typescript
import { 
  CascStorageBinding, 
  CascStorage, 
  CascFile, 
  CASC_OPEN_BY_NAME 
} from '@jamiephan/casclib';

// Use the low-level binding interface directly
const storage: CascStorage = new CascStorageBinding();
storage.CascOpenStorage('/path/to/storage', 0);

const file: CascFile = storage.CascOpenFile('filename.txt', CASC_OPEN_BY_NAME);
const size = file.CascGetFileSize64();
const content = file.readFileAll();
file.CascCloseFile();

storage.CascCloseStorage();
```

### Utility Functions

The package also exports some utility functions:

```typescript
import { 
  CascOpenLocalFile,
  GetCascError,
  SetCascError,
  CascCdnGetDefault,
  CascCdnDownload
} from '@jamiephan/casclib';

// Open a local file directly (outside of storage)
const localFile = CascOpenLocalFile('/path/to/file.txt');

// Get the last CASC error code
const errorCode = GetCascError();

// Get default CDN URL
const defaultCdn = CascCdnGetDefault();

// Download from CDN
const data = CascCdnDownload(
  'http://us.patch.battle.net:1119',
  'hero',
  'some-file.idx'
);
```

### Binding Naming Convention

The low-level bindings use **exact names from CascLib.h**:
- C++ function: `CascOpenStorageEx` → JS binding: `CascOpenStorageEx`
- C++ function: `CascGetFileSize64` → JS binding: `CascGetFileSize64`
- Interfaces are prefixed with `CASC`: `CascStorage`, `CascFile`, `CascFindData`, etc.

The high-level wrapper simplifies these names:
- Binding: `CascOpenStorageEx` → Wrapper: `openEx()`
- Binding: `CascGetFileSize64` → Wrapper: `getSize()` (the wrapper is always 64-bit)

See [BINDING_NAMING_CONVENTION.md](BINDING_NAMING_CONVENTION.md) for complete details.

## Performance Tips

1. **Use `readAll()` for small files**: More efficient than multiple `read()` calls
2. **Use `read(size)` for large files**: Better memory management for streaming
3. **Close files and storage**: Always close resources when done (`try/finally` or `using`) to prevent leaks
4. **Online storage caching**: First access downloads data to temp directory for better subsequent performance

## Error Handling

Every wrapper method that can fail throws a `CascError` (async methods reject with one), carrying the numeric CascLib `code` and its symbolic `codeName`:

```typescript
import { Storage, CascError, CascErrorCode } from '@jamiephan/casclib';

let storage: Storage | undefined;
try {
  storage = Storage.open('/path/to/storage');
  const content = storage.readFile('some-file.txt', 'utf-8');
  console.log(content);
} catch (error) {
  if (error instanceof CascError && error.code === CascErrorCode.FileNotFound) {
    console.error('Missing storage or file:', error.codeName);
  } else {
    throw error;
  }
} finally {
  storage?.close();
}
```

With `using`:

```typescript
try {
  using storage = Storage.open('/path/to/storage');
  console.log(storage.readFile('some-file.txt', 'utf-8'));
} catch (error) {
  if (error instanceof CascError && error.code === CascErrorCode.FileNotFound) {
    console.error('Missing storage or file:', error.codeName);
  } else {
    throw error;
  }
} // storage is closed before the catch block runs
```

## License

MIT

## Credits

- [CascLib](https://github.com/ladislav-zezula/CascLib) by Ladislav Zezula
