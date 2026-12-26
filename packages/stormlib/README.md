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

On a platform with neither a prebuilt binary nor a compiler, or in a browser, use
[`@jamiephan/stormlib-wasm`](../stormlib-wasm/README.md), the WebAssembly build with the same API.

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
`try/finally` + `close()` pair. `using` is optional: examples in this documentation that
open an archive or file show the explicit `close()` form first and the `using` form after it.

```typescript
import { Archive } from '@jamiephan/stormlib';

async function main() {
  using archive = await Archive.openAsync('/path/to/war3map.w3x');

  const script = await archive.readFileAsync('war3map.j', 'utf-8');
  await archive.extractFileAsync('war3map.j', '/tmp/war3map.j');
} // archive.close() runs here
```

## Command Line

```bash
npx @jamiephan/stormlib --help
npx @jamiephan/stormlib info ./war3map.w3x
npx @jamiephan/stormlib list ./war3map.w3x --mask "*.j" --long
npx @jamiephan/stormlib cat ./war3map.w3x war3map.j
npx @jamiephan/stormlib extract ./war3map.w3x --output ./war3map
npx @jamiephan/stormlib verify ./war3map.w3x
```

Every command and option: [docs/cli.md](docs/cli.md).

## Documentation

| Document | Contents |
| --- | --- |
| [Usage guide](docs/guide.md) | Tasks with complete examples, error handling, performance, low-level bindings |
| [API reference](docs/api.md) | Every class, method, interface and constant |
| [Command line](docs/cli.md) | Commands, options, file selection, exit codes |
| [Binding naming convention](BINDING_NAMING_CONVENTION.md) | How wrapper methods map to StormLib.h functions |

## License

MIT

## Credits

- [StormLib](https://github.com/ladislav-zezula/StormLib) by Ladislav Zezula
