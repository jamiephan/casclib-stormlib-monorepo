# StormLib usage guide

Installation and a first example are in the [README](../README.md). Every method is listed in the [API reference](api.md).

## API layers

This package provides two layers of API:

1. **High-level Wrapper API** (Recommended) - `Archive` and `File` classes with simplified method names
2. **Low-level Bindings API** (Advanced) - Direct access to native bindings with exact StormLib.h naming (interfaces: `MPQArchive`, `MPQFile`)

Most users should use the high-level wrapper API as shown in all examples in this guide. The low-level bindings use exact function names from StormLib.h (e.g., `SFileOpenArchive`, `SFileReadFile`).

For more details, see [BINDING_NAMING_CONVENTION.md](../BINDING_NAMING_CONVENTION.md).

## Opening an MPQ Archive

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

## Reading Files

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

## Creating and Modifying Archives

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

## Extracting Files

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

## Complete Example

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

## Advanced Examples

### Listing All Files in an Archive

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

### Working with Patches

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

### Creating Files Programmatically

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

### Archive Verification and Signing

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

### Batch Operations and Utilities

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

## Performance Tips

1. **Use `readAll()` for small files**: More efficient than multiple `read()` calls
2. **Use `read(size)` for large files**: Better memory management for streaming
3. **Call `compact()` after modifications**: Removes unused space and optimizes the archive
4. **Close files and archives**: Always close resources when done (`try/finally` or `using`) to prevent handle leaks
5. **Batch operations**: Make all modifications before compacting for better performance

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

See [BINDING_NAMING_CONVENTION.md](../BINDING_NAMING_CONVENTION.md) for complete details.
