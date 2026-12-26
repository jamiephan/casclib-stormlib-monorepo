# CascLib Binding Naming Convention

This document describes the naming convention used for JavaScript bindings of CascLib C++ functions.

## Convention

The JavaScript binding names follow this pattern:
- **Use the exact same name** as in CascLib.h
- **No prefix removal, no case changes**
- Helper functions (not in CascLib.h) use descriptive camelCase names

## Storage Class Methods

| C++ Function | JS Binding | Description |
|---|---|---|
| `CascOpenStorage` | `CascOpenStorage` | Open local CASC storage |
| `CascOpenOnlineStorage` | `CascOpenOnlineStorage` | Open online CASC storage |
| `CascOpenStorageEx` | `CascOpenStorageEx` | Open storage with extended parameters |
| `CascCloseStorage` | `CascCloseStorage` | Close the storage |
| `CascOpenFile` | `CascOpenFile` | Open a file from storage |
| `CascGetFileInfo` | `CascGetFileInfo` | Get file information |
| `CascGetStorageInfo` | `CascGetStorageInfo` | Get storage information |
| `CascFindFirstFile` | `CascFindFirstFile` | Find first file matching pattern |
| `CascFindNextFile` | `CascFindNextFile` | Find next file in search |
| `CascFindClose` | `CascFindClose` | Close find operation |
| N/A (helper) | `findFiles` | Start an independent search; returns a `Find` object with its own handle |
| `CascAddEncryptionKey` | `CascAddEncryptionKey` | Add encryption key |
| `CascAddStringEncryptionKey` | `CascAddStringEncryptionKey` | Add encryption key from string |
| `CascImportKeysFromString` | `CascImportKeysFromString` | Import keys from string |
| `CascImportKeysFromFile` | `CascImportKeysFromFile` | Import keys from file |
| `CascFindEncryptionKey` | `CascFindEncryptionKey` | Find encryption key |
| `CascGetNotFoundEncryptionKey` | `CascGetNotFoundEncryptionKey` | Get not found key name |
| N/A (helper) | `fileExists` | Check if file exists (helper function) |
| N/A (helper) | `openAsync` | Promise-based `CascOpenStorage` on a libuv worker thread |
| N/A (helper) | `openOnlineAsync` | Promise-based `CascOpenOnlineStorage` on a libuv worker thread |

## File Class Methods

| C++ Function | JS Binding | Description |
|---|---|---|
| `CascReadFile` | `CascReadFile` | Read data from file |
| N/A (helper) | `readFileAll` | Read all file data (helper function) |
| N/A (helper) | `readAllAsync` | Promise-based `readFileAll` on a libuv worker thread |
| `CascGetFileSize` | `CascGetFileSize` | Get file size (32-bit) |
| `CascGetFileSize64` | `CascGetFileSize64` | Get file size (64-bit) |
| `CascSetFilePointer` | `CascGetFilePointer` | Get current position (32-bit, helper) |
| `CascSetFilePointer64` | `CascGetFilePointer64` | Get current position (64-bit, helper) |
| `CascSetFilePointer` | `CascSetFilePointer` | Set file position (32-bit) |
| `CascSetFilePointer64` | `CascSetFilePointer64` | Set file position (64-bit) |
| `CascGetFileInfo` | `CascGetFileInfo` | Get detailed file information |
| `CascSetFileFlags` | `CascSetFileFlags` | Set file flags |
| `CascCloseFile` | `CascCloseFile` | Close the file |

## Find Class Methods

Returned by the binding's `findFiles(mask, listFile)` (the high-level `Storage.files()` / `listFiles()` are built on it). Each `Find` owns its own CascLib find handle, so searches can nest (the storage-level `CascFindFirstFile`/`CascFindNextFile`/`CascFindClose` trio is a single cursor per storage).

| C++ Function | JS Binding | Description |
|---|---|---|
| `CascFindFirstFile` / `CascFindNextFile` | `next` (helper) | Next match, or `null` when exhausted; the first call returns the first match |
| `CascFindClose` | `close` (helper) | Release the find handle (idempotent; also on exhaustion and GC) |

## Global Functions

| C++ Function | JS Binding | Description |
|---|---|---|
| `CascOpenLocalFile` | `CascOpenLocalFile` | Open a local file directly |
| `GetCascError` | `GetCascError` | Get last error code |
| `SetCascError` | `SetCascError` | Set error code |
| `CascCdnGetDefault` | `CascCdnGetDefault` | Get default CDN URL |
| `CascCdnDownload` | `CascCdnDownload` | Download from CDN |

## Examples

### Direct Binding Usage (Low-level API)

```typescript
import { CascStorageBinding, CascStorage, CascFile } from '@jamiephan/casclib';

const storage: CascStorage = new CascStorageBinding();
storage.CascOpenStorage('/path/to/storage', 0);

const file: CascFile = storage.CascOpenFile('file.txt', 0);
const size = file.CascGetFileSize64();
const content = file.readFileAll();
file.CascCloseFile();

storage.CascCloseStorage();
```

### Wrapper Class Usage (High-level API - Recommended)

The high-level wrapper classes (`Storage` and `File`) provide a cleaner API with simplified method names:

```typescript
import { Storage } from '@jamiephan/casclib';

const storage = Storage.open('/path/to/storage'); // new CascStorageBinding() + CascOpenStorage

const file = storage.openFile('file.txt'); // Calls storage.CascOpenFile internally
const size = file.getSize(); // Calls file.CascGetFileSize64 internally
const content = file.readAll(); // Calls file.readFileAll internally
file.close(); // Calls file.CascCloseFile internally

storage.close(); // Calls storage.CascCloseStorage internally
```

## Wrapper ↔ binding mapping

The wrapper collapses the 32/64-bit pairs to their 64-bit form and does not expose the legacy single-cursor find trio (use the binding directly for that).

| Wrapper (`Storage` / `File`) | Binding call(s) |
|---|---|
| `Storage.open(path, opts)` | `new CascStorageBinding()` + `CascOpenStorage` |
| `Storage.openAsync(path, opts)` | `new CascStorageBinding()` + `openAsync` |
| `Storage.openOnline(conn, opts)` | `new CascStorageBinding()` + `CascOpenOnlineStorage` |
| `Storage.openOnlineAsync(conn, opts)` | `new CascStorageBinding()` + `openOnlineAsync` |
| `Storage.openEx(params, opts)` | `new CascStorageBinding()` + `CascOpenStorageEx` |
| `new Storage(binding)` | wraps an already-open `CascStorage` |
| `storage.close()` | `CascCloseStorage` |
| `storage.openFile(name, opts)` | `CascOpenFile` |
| `storage.getFileInfo(name)` | `CascGetFileInfo` |
| `storage.hasFile(name)` | `fileExists` |
| `storage.readFile(name, enc?)` / `readFileAsync` | `CascOpenFile` + `readFileAll` / `readAllAsync` |
| `storage.getStorageInfo(cls)` | `CascGetStorageInfo` |
| `storage.files(pattern, listFile)` / `listFiles` / `[Symbol.iterator]` | `findFiles` → `next` / `close` |
| `storage.addEncryptionKey` … `getNotFoundEncryptionKey` | `CascAddEncryptionKey` … `CascGetNotFoundEncryptionKey` |
| `file.read(n)` | `CascReadFile` |
| `file.readAll()` / `readAllAsync()` | `readFileAll` / `readAllAsync` |
| `file.getSize()` | `CascGetFileSize64` |
| `file.getPosition()` | `CascGetFilePointer64` |
| `file.setPosition(pos, moveMethod?)` | `CascSetFilePointer64` |
| `file.getFileInfo(cls)` | `CascGetFileInfo` |
| `file.setFileFlags(flags)` | `CascSetFileFlags` |
| `file.close()` | `CascCloseFile` |
| — | `CascFindFirstFile` / `CascFindNextFile` / `CascFindClose`, `CascGetFileSize`, `CascGetFilePointer`, `CascSetFilePointer` (binding only) |

## Notes

- The low-level bindings (in `lib/bindings.ts`) use the **exact names from CascLib.h**
- **Interfaces and enums** are prefixed with `CASC` (e.g., `CascStorage`, `CascFile`, `CascFindData`)
- The high-level wrapper classes (`lib/storage.ts`, `lib/file.ts`) provide simplified method names,
  Promise-based async variants, static factories (`Storage.open(...)`), and structured `CascError`s
- Errors thrown by the native layer carry `code` (numeric CascLib error code) and `codeName`
  (e.g. `"ERROR_FILE_NOT_FOUND"`) properties; the wrapper converts them to `CascError` instances
- Helper functions not in CascLib.h (like `fileExists`, `readFileAll`, `openAsync`) use descriptive camelCase names
- Constants and enums are exported with their original names (e.g., `CASC_OPEN_BY_NAME`, `CASC_LOCALE_ENUS`)
  from `lib/constants.ts`

## TypeScript layer layout

| File | Contents |
|---|---|
| `lib/addon.ts` | Native loader (`node-gyp-build`), imported as `#addon` |
| `lib/bindings.ts` | Raw binding interfaces |
| `lib/constants.ts` | CascLib constants re-exported from the native addon |
| `lib/errors.ts` | `CascError`, `CascErrorCode`, native error translation |
| `lib/storage.ts` | High-level `Storage` class (static factories, reads, enumeration, extraction) |
| `lib/file.ts` | High-level `File` class |
| `lib/index.ts` | Public entry point re-exporting both layers |
