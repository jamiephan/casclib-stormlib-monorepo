# CascLib API reference

## Storage

### Opening (static factories)

A `Storage` is open from the moment a factory returns it until `close()`. There is no unopened state and no instance `open()` method. Every factory throws (or rejects with) a `CascError` if the storage cannot be opened.

#### `Storage.open(path: string, options?: StorageOpenOptions): Storage`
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

#### `Storage.openAsync(path: string, options?: StorageOpenOptions): Promise<Storage>`
Like `Storage.open`, but opens on a worker thread (does not block the event loop).

#### `Storage.openEx(params: string, options?: CascOpenStorageExOptions): Storage`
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

#### `Storage.openOnline(connection: string, options?: StorageOpenOptions): Storage`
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

#### `Storage.openOnlineAsync(connection: string, options?: StorageOpenOptions): Promise<Storage>`
Like `Storage.openOnline`, but opens on a worker thread. Same connection string format.

#### `new Storage(binding: CascStorage)`
Wraps an already-open low-level binding. Only needed when supplying your own `CascStorage` implementation (for example an in-memory fake in tests); use the static factories otherwise.

### Lifecycle

#### `isOpen: boolean`
`true` from creation until `close()` succeeds.

#### `close(): boolean`
Closes the storage and releases resources. Files opened from it stay readable until they are closed themselves (CascLib reference-counts the storage). Throws if an async operation on this storage is still pending.

**Returns:** `true` if it was open, `false` if it was already closed.

```typescript
storage.close(); // true
storage.close(); // false
```

#### `[Symbol.dispose](): void`
Calls `close()`, so `using storage = Storage.open(...)` closes it at the end of the block.

### Storage Information

#### `getStorageInfo(infoClass: CascStorageInfoClass): CascStorageInfo`
Gets storage information (`CascGetStorageInfo`).

**Parameters:**
- `infoClass`: The type of information to retrieve

**Returns:** Storage information object

#### `getTotalFileCount(): number`
Gets the total number of files in the storage. Convenience wrapper over `getStorageInfo`.

**Example:**
```typescript
console.log(`Storage contains ${storage.getTotalFileCount()} files`);
```

#### `getProductInfo(): { codeName: string; buildNumber: number }`
Gets the product code name and build number of the storage. Convenience wrapper over `getStorageInfo`.

**Example:**
```typescript
const { codeName, buildNumber } = storage.getProductInfo();
// { codeName: 'hero', buildNumber: 93571 }
```

### File Operations

#### `openFile(filename: string, options?: FileOpenOptions): File`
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

#### `hasFile(filename: string): boolean`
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

#### `getFileInfo(filename: string): FileInfo | null`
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

#### `getFileSize(filename: string): number`
Gets the size of a file without reading its contents. Throws `CascError` if the file does not exist.

**Example:**
```typescript
const size = storage.getFileSize('some-file.txt');
```

### Reading & Extracting

#### `readFile(filename: string, options?: FileOpenOptions): Buffer`
#### `readFile(filename: string, options: BufferEncoding | ReadFileOptions): string`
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

#### `readFileAsync(filename: string, options?: FileOpenOptions): Promise<Buffer>`
#### `readFileAsync(filename: string, options: BufferEncoding | ReadFileOptions): Promise<string>`
Like `readFile`, but the read runs on a worker thread (does not block the event loop). Same return convention.

```typescript
const text = await storage.readFileAsync('mods/core.stormmod/base.stormdata/DataBuildId.txt', 'utf-8');
```

#### `extractFile(filename: string, destination: string): number`
Extracts a file from storage to a path on disk. Returns the number of bytes written.

#### `extractFileAsync(filename: string, destination: string): Promise<number>`
Like `extractFile`, but reads and writes without blocking the event loop.

#### `extractFiles(outputDir: string, pattern?: FilePattern): ExtractResult`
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

#### `extractFilesAsync(outputDir: string, pattern?: FilePattern): Promise<ExtractResult>`
Like `extractFiles`, but reads and writes on worker threads without blocking the event loop. Files are extracted sequentially — a storage handle must not run concurrent operations.

### File Enumeration

A `FilePattern` is either a CASC wildcard mask string (e.g. `*.xml`, `Interface\\*`), filtered natively, or a `RegExp` tested against each entry's `fileName`. CASC find data normalizes file names to lowercase, so case-insensitive regexes (`/i`) are usually what you want.

#### `files(pattern?: FilePattern, listFile?: string): IterableIterator<CascFindData>`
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

#### `listFiles(pattern?: FilePattern, listFile?: string): CascFindData[]`
Every file matching a pattern, as an array.

**Example:**
```typescript
const allFiles = storage.listFiles();
const xmlFiles = storage.listFiles('*.xml');
const maps = storage.listFiles(/\.stormmap$/i).map(f => f.fileName);
console.log(`Found ${xmlFiles.length}/${allFiles.length} files`);
```

#### `[Symbol.iterator](): IterableIterator<CascFindData>`
Iterating a `Storage` yields every file in it (same as `files()`).

```typescript
for (const entry of storage) console.log(entry.fileName);
```

The upstream single-cursor `CascFindFirstFile` / `CascFindNextFile` / `CascFindClose` trio is not part of the wrapper; it remains available on the low-level `CascStorageBinding` (see [Direct Binding Access](guide.md#direct-binding-access)).

### Encryption Key Management

#### `addEncryptionKey(keyName: number, key: Buffer): boolean`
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

#### `addStringEncryptionKey(keyName: number, keyStr: string): boolean`
Adds an encryption key from a string.

**Parameters:**
- `keyName`: Name/ID of the key
- `keyStr`: Key as string

**Returns:** `true` if added successfully

**Example:**
```typescript
storage.addStringEncryptionKey(0x12345678, 'your-key-string');
```

#### `importKeysFromString(keyList: string): boolean`
Imports encryption keys from a string.

**Parameters:**
- `keyList`: String containing key list

**Returns:** `true` if imported successfully

#### `importKeysFromFile(filePath: string): boolean`
Imports encryption keys from a file.

**Parameters:**
- `filePath`: Path to the key file

**Returns:** `true` if imported successfully

**Example:**
```typescript
storage.importKeysFromFile('/path/to/keys.txt');
```

#### `findEncryptionKey(keyName: number): Buffer | null`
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

#### `getNotFoundEncryptionKey(): number | null`
Gets the name of an encryption key that was not found.

**Returns:** Key name or `null`

---

## File

### Constructor

The `File` class is instantiated by calling `storage.openFile()`. Do not construct it directly.

### File Reading

#### `read(bytesToRead?: number): Buffer`
Reads data from the file at the current position.

**Parameters:**
- `bytesToRead`: Number of bytes to read (default: 4096)

**Returns:** Buffer containing the read data

**Example:**
```typescript
const chunk = file.read(1024); // Read 1024 bytes
```

#### `readAll(): Buffer`
Reads all data from the file.

**Returns:** Buffer containing all file data

**Example:**
```typescript
const content = file.readAll();
console.log(content.toString());
```

#### `readAllAsync(): Promise<Buffer>`
Like `readAll()`, but the read runs on a worker thread. Other calls on this file (including `close()`) throw until it settles.

### File Information

#### `getSize(): number`
Gets the file size in bytes (64-bit).

**Example:**
```typescript
const size = file.getSize();
console.log(`File size: ${size} bytes`);
```

#### `getFileInfo(infoClass: CascFileInfoClass): CascFileInfoResult`
Gets detailed file information (`CascGetFileInfo`).

**Parameters:**
- `infoClass`: The type of information to retrieve, e.g. `CascFileInfoClass.FullInfo`

**Returns:** File information result object

```typescript
import { CascFileInfoClass } from '@jamiephan/casclib';
const { contentSize, encodedSize } = file.getFileInfo(CascFileInfoClass.FullInfo);
```

### File Position

#### `getPosition(): number`
Gets the current read position in bytes (64-bit).

**Example:**
```typescript
const pos = file.getPosition();
console.log(`Current position: ${pos}`);
```

#### `setPosition(position: number, moveMethod?: number): number`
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

### File Operations

#### `setFileFlags(flags: number): boolean`
Sets file flags.

**Parameters:**
- `flags`: Flags to set

**Returns:** `true` if set successfully

#### `close(): boolean`
Closes the file and releases resources. Throws if an async read is still pending.

**Returns:** `true` if it was open, `false` if it was already closed

**Example:**
```typescript
file.close();
```

#### `[Symbol.dispose](): void`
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

See [lib/bindings.ts](../lib/bindings.ts) for a complete list of available constants.
