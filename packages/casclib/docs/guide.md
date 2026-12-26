# CascLib usage guide

Installation and a first example are in the [README](../README.md). Every method is listed in the [API reference](api.md).

## API layers

This package provides two layers of API:

1. **High-level Wrapper API** (Recommended) - `Storage` and `File` classes with simplified method names
2. **Low-level Bindings API** (Advanced) - Direct access to native bindings with CascLib.h names (interfaces: `CascStorage`, `CascFile`)

Most users should use the high-level wrapper API as shown in all examples in this guide. The low-level bindings use exact function names from CascLib.h (e.g., `CascOpenStorage`, `CascOpenFile`).

For more details, see [BINDING_NAMING_CONVENTION.md](../BINDING_NAMING_CONVENTION.md).

## Opening a CASC Storage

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

## Reading Files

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

## Online Storage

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

## Finding Files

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

## Encryption Keys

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

## Complete Example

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

## Performance Tips

1. **Use `readAll()` for small files**: More efficient than multiple `read()` calls
2. **Use `read(size)` for large files**: Better memory management for streaming
3. **Close files and storage**: Always close resources when done (`try/finally` or `using`) to prevent leaks
4. **Online storage caching**: First access downloads data to temp directory for better subsequent performance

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

See [BINDING_NAMING_CONVENTION.md](../BINDING_NAMING_CONVENTION.md) for complete details.
