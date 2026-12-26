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

On a platform with neither a prebuilt binary nor a compiler, or in a browser, use
[`@jamiephan/casclib-wasm`](../casclib-wasm/README.md), the WebAssembly build with the same API.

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
`try/finally` + `close()` pair. `using` is optional: examples in this documentation that
open a storage or file show the explicit `close()` form first and the `using` form after it.

```typescript
import { Storage } from '@jamiephan/casclib';

async function main() {
  using storage = await Storage.openOnlineAsync('/tmp/casc-cache*hero*us');

  const buf = await storage.readFileAsync('mods/core.stormmod/base.stormdata/DataBuildId.txt');
  console.log(buf.toString('utf-8'));
} // storage.close() runs here
```

## Command Line

```bash
npx @jamiephan/casclib --help
npx @jamiephan/casclib info "/path/to/HeroesData"
npx @jamiephan/casclib list "/path/to/HeroesData" --mask "*.xml" --long
npx @jamiephan/casclib cat "/path/to/HeroesData" "mods/core.stormmod/base.stormdata/DataBuildId.txt"
npx @jamiephan/casclib extract "/path/to/HeroesData" --mask "*.xml" --output ./out
```

Every command and option: [docs/cli.md](docs/cli.md).

## Documentation

| Document | Contents |
| --- | --- |
| [Usage guide](docs/guide.md) | Tasks with complete examples, error handling, performance, low-level bindings |
| [API reference](docs/api.md) | Every class, method, interface and constant |
| [Command line](docs/cli.md) | Commands, options, file selection, exit codes |
| [Binding naming convention](BINDING_NAMING_CONVENTION.md) | How wrapper methods map to CascLib.h functions |

## License

MIT

## Credits

- [CascLib](https://github.com/ladislav-zezula/CascLib) by Ladislav Zezula
