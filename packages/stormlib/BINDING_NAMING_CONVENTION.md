# StormLib Binding Naming Convention

This document describes the naming convention used for JavaScript bindings of StormLib C++ functions.

## Convention

The JavaScript binding names follow this pattern:
- **Use the exact function name from `StormLib.h`** (including `SFile` prefix)
- **Keep the original casing** (PascalCase for the main function name)
- **Interface names use `MPQ` prefix** (e.g., `MPQArchive`, `MPQFile`)

This ensures direct correspondence between the C++ API and JavaScript bindings for advanced users who need precise control.

The high-level wrapper (`Archive` / `File`) uses simplified camelCase names. The
"Wrapper" column shows which wrapper method calls each binding.

## Archive Class Methods (MPQArchive)

| C++ Function | JS Binding | Wrapper | Description |
|---|---|---|---|
| `SFileOpenArchive` | `SFileOpenArchive` | `Archive.open()` (static) | Open an MPQ archive |
| `SFileCreateArchive` | `SFileCreateArchive` | `Archive.create()` (static) | Create a new MPQ archive |
| `SFileCloseArchive` | `SFileCloseArchive` | `close()` / `[Symbol.dispose]()` | Close the archive |
| `SFileOpenFileEx` | `SFileOpenFileEx` | `openFile()`, `readFile()` | Open a file from archive |
| `SFileOpenFileArchive` | `SFileOpenFileArchive` | `openFileArchive()` | Open an MPQ stored as a file inside this archive |
| `SFileHasFile` | `SFileHasFile` | `hasFile()` | Check if file exists |
| `SFileExtractFile` | `SFileExtractFile` | `extractFile()`, `extractFiles()` | Extract file to disk |
| `SFileAddFile` | `SFileAddFile` | `addFile()` | Add file to archive |
| `SFileAddFileEx` | `SFileAddFileEx` | `addFile()` with `compression`/`compressionNext` | Add file with compression |
| `SFileRemoveFile` | `SFileRemoveFile` | `removeFile()` | Remove file from archive |
| `SFileRenameFile` | `SFileRenameFile` | `renameFile()` | Rename file in archive |
| `SFileCompactArchive` | `SFileCompactArchive` | `compact()` | Compact archive |
| `SFileFlushArchive` | `SFileFlushArchive` | `flush()` | Flush changes to disk |
| `SFileGetMaxFileCount` | `SFileGetMaxFileCount` | `getMaxFileCount()` | Get max file count |
| `SFileSetMaxFileCount` | `SFileSetMaxFileCount` | `setMaxFileCount()` | Set max file count |
| `SFileGetAttributes` | `SFileGetAttributes` | `getAttributes()` | Get archive attributes |
| `SFileSetAttributes` | `SFileSetAttributes` | `setAttributes()` | Set archive attributes |
| `SFileVerifyFile` | `SFileVerifyFile` | `verifyFile()` | Verify file integrity |
| `SFileVerifyArchive` | `SFileVerifyArchive` | `verifyArchive()` | Verify archive integrity |
| `SFileSignArchive` | `SFileSignArchive` | `signArchive()` | Sign archive with signature |
| `SFileGetFileChecksums` | `SFileGetFileChecksums` | `getFileChecksums()` | Get file CRC32 and MD5 |
| `SFileAddListFile` | `SFileAddListFile` | `addListFile()` | Add listfile to archive |
| `SFileOpenPatchArchive` | `SFileOpenPatchArchive` | `openPatchArchive()` | Open patch archive |
| `SFileIsPatchedArchive` | `SFileIsPatchedArchive` | `isPatchedArchive()` | Check if patched |
| `SFileFindFirstFile` | `SFileFindFirstFile` | `files()`, `listFiles()`, `getStats()`, `[Symbol.iterator]()` | Find files in archive (returns every match as an array) |
| `SFileEnumLocales` | `SFileEnumLocales` | `enumLocales()` | Enumerate file locales |
| `SFileCreateFile` | `SFileCreateFile` | `createFile()`, `writeFile()` | Create file in archive |
| `SFileAddWave` | `SFileAddWave` | `addWave()` | Add wave file |
| `SFileUpdateFileAttributes` | `SFileUpdateFileAttributes` | `updateFileAttributes()` | Update file attributes |
| `SFileGetFileInfo` | `SFileGetFileInfo` | `getFileInfo()` | Get archive/file info |
| `SFileGetLocale` | `SFileGetLocale` | `Archive.getLocale()` (static) | Get locale (static) |
| `SFileSetLocale` | `SFileSetLocale` | `Archive.setLocale()` (static) | Set locale (static) |
| N/A (helper) | `openAsync` | `Archive.openAsync()` (static) | Promise-based `SFileOpenArchive` on a libuv worker thread |
| N/A (helper) | `openFileArchiveAsync` | `openFileArchiveAsync()` | Promise-based `SFileOpenFileArchive` on a libuv worker thread |
| N/A (helper) | `extractFileAsync` | `extractFileAsync()`, `extractFilesAsync()` | Promise-based `SFileExtractFile` on a libuv worker thread |

## File Class Methods (MPQFile)

| C++ Function | JS Binding | Wrapper | Description |
|---|---|---|---|
| `SFileReadFile` | `SFileReadFile` | `read()` | Read data from file |
| N/A (helper) | `readFileAll` | `readAll()`, `Archive.readFile()` | Read all file data (helper function) |
| N/A (helper) | `readAllAsync` | `readAllAsync()`, `Archive.readFileAsync()` | Promise-based `readFileAll` on a libuv worker thread |
| `SFileWriteFile` | `SFileWriteFile` | `write()` | Write data to file |
| `SFileFinishFile` | `SFileFinishFile` | `finish()` | Finish writing file |
| `SFileGetFileSize` | `SFileGetFileSize` | `getSize()` | Get file size |
| `SFileGetFilePointer` | `SFileGetFilePointer` | `getPosition()` | Get current position |
| `SFileSetFilePointer` | `SFileSetFilePointer` | `setPosition()` | Set file position |
| `SFileGetFileName` | `SFileGetFileName` | `getFileName()` | Get file name |
| `SFileSetFileLocale` | `SFileSetFileLocale` | `setLocale()` | Set file locale |
| `SFileGetFileInfo` | `SFileGetFileInfo` | `getFileInfo()` | Get file info |
| `SFileGetFileArchive` | `SFileGetFileArchive` | `getArchive()` | Get the archive that owns the file |
| `SFileCloseFile` | `SFileCloseFile` | `close()` / `[Symbol.dispose]()` | Close the file |

## Examples

### Direct Binding Usage (Low-level API)

```typescript
import { MPQArchiveBinding, MPQArchive, MPQFile } from '@jamiephan/stormlib';

// Use type aliases to avoid confusion with wrapper classes
const archive: MPQArchive = new MPQArchiveBinding();
archive.SFileOpenArchive('/path/to/archive.mpq', 0);

const file: MPQFile = archive.SFileOpenFileEx('file.txt', 0);
const size = file.SFileGetFileSize();
const content = file.SFileReadFile(size);
file.SFileCloseFile();

archive.SFileCloseArchive();
```

### Wrapper Class Usage (High-level API - Recommended)

The high-level wrapper classes (`Archive` and `File`) provide a cleaner API with simplified method names:

```typescript
import { Archive } from '@jamiephan/stormlib';

const archive = Archive.open('/path/to/archive.mpq'); // Calls SFileOpenArchive internally

const file = archive.openFile('file.txt'); // Calls archive.SFileOpenFileEx internally
const size = file.getSize(); // Calls file.SFileGetFileSize internally
const content = file.read(size); // Calls file.SFileReadFile internally
file.close(); // Calls file.SFileCloseFile internally

archive.close(); // Calls archive.SFileCloseArchive internally
```

An already-open binding can also be wrapped directly with `new Archive(binding)`
(for example to supply an in-memory `MPQArchive` implementation in tests).

## Notes

- The low-level bindings (in `lib/bindings.ts`) use exact StormLib.h function names
- Interfaces are prefixed with `MPQ` (e.g., `MPQArchive`, `MPQFile`) to indicate MPQ archive types
- The high-level wrapper classes (`lib/archive.ts`, `lib/file.ts`) provide simplified method names,
  Promise-based async variants, static factories (`Archive.open(...)`), and structured `StormError`s
- Errors thrown by the native layer carry `code` (numeric StormLib error code) and `codeName`
  (e.g. `"ERROR_FILE_NOT_FOUND"`) properties; the wrapper converts them to `StormError` instances
- Helper functions not in StormLib.h (like `readFileAll`, `openAsync`) use descriptive camelCase names
- Constants and flags are exported with their original names (e.g., `MPQ_FILE_COMPRESS`, `MPQ_FILE_ENCRYPTED`)

## TypeScript layer layout

| File | Contents |
|---|---|
| `lib/addon.ts` | Native loader (`node-gyp-build`), imported as `#addon` |
| `lib/bindings.ts` | Raw binding interfaces |
| `lib/constants.ts` | MPQ flags / locales / compression constants |
| `lib/errors.ts` | `StormError`, `StormErrorCode`, native error translation |
| `lib/archive.ts` | High-level `Archive` class + its option/result types |
| `lib/file.ts` | High-level `File` class |
| `lib/index.ts` | Public entry point re-exporting both layers |
