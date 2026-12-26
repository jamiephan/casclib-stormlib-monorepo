/**
 * Low-level native bindings for CascLib.
 *
 * Method names on these interfaces match the upstream C function names
 * exactly (see BINDING_NAMING_CONVENTION.md). Helpers that have no upstream
 * equivalent (e.g. `fileExists`, `readFileAll`, `openAsync`) use camelCase.
 *
 * Most consumers should use the high-level `Storage` / `File` classes from
 * the package entry point instead.
 */
import * as addon from '#addon';

/** Which build of the addon a package contains. */
export type Runtime = 'native' | 'wasm';

export const native: any = addon.native;
/** `'native'` in `@jamiephan/casclib`, `'wasm'` in `@jamiephan/casclib-wasm`. */
export const runtime: Runtime = addon.runtime;

// Storage info classes
export enum CascStorageInfoClass {
  LocalFileCount = 0,
  TotalFileCount = 1,
  Features = 2,
  InstalledLocales = 3,
  Product = 4,
  Tags = 5,
  PathProduct = 6
}

// File info classes
export enum CascFileInfoClass {
  ContentKey = 0,
  EncodedKey = 1,
  FullInfo = 2,
  SpanInfo = 3
}

// Name type enum
export enum CascNameType {
  Full = 0,
  DataId = 1,
  CKey = 2,
  EKey = 3
}

// Find data structure
export interface CascFindData {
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

// Storage product info
export interface CascStorageProductData {
  codeName: string;
  buildNumber: number;
}

// Storage info result
export interface CascStorageInfo {
  fileCount?: number;
  features?: number;
  codeName?: string;
  buildNumber?: number;
}

// File full info
export interface CascFileFullInfoData {
  ckey: Buffer;
  ekey: Buffer;
  dataFileName: string;
  storageOffset: number;
  segmentOffset: number;
  tagBitMask: number;
  fileNameHash: number;
  contentSize: number;
  encodedSize: number;
  segmentIndex: number;
  spanCount: number;
  fileDataId: number;
  localeFlags: number;
  contentFlags: number;
}

// File span info
export interface CascFileSpanInfoData {
  ckey: Buffer;
  ekey: Buffer;
  startOffset: number;
  endOffset: number;
  archiveIndex: number;
  archiveOffs: number;
  headerSize: number;
  frameCount: number;
}

// File info result
export interface CascFileInfoResult {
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

export interface CascOpenStorageExOptions {
  localPath?: string;
  codeName?: string;
  region?: string;
  localeMask?: number;
  flags?: number;
  buildKey?: string;
  cdnHostUrl?: string;
  online?: boolean;
}

export interface CascStorage {
  // Basic operations
  CascOpenStorage(path: string, flags: number): boolean;
  CascOpenOnlineStorage(path: string, flags: number): boolean;
  CascOpenStorageEx(params: string, options?: CascOpenStorageExOptions): boolean;
  CascCloseStorage(): boolean;

  // Async helpers (no upstream equivalent — run on a libuv worker thread)
  openAsync(path: string, flags: number): Promise<boolean>;
  openOnlineAsync(path: string, flags: number): Promise<boolean>;

  // File operations
  /** `filename` is a name (CASC_OPEN_BY_NAME), a 16-byte key Buffer (CASC_OPEN_BY_CKEY/EKEY) or a FileDataId (CASC_OPEN_BY_FILEID). */
  CascOpenFile(filename: string | Buffer | number, flags: number): CascFile;
  CascGetFileInfo(filename: string): { name: string; size: number } | null;
  fileExists(filename: string): boolean;  // Helper function, not in CascLib.h

  // Storage info
  CascGetStorageInfo(infoClass: number): CascStorageInfo;

  // Find operations — stateful single cursor per storage (upstream trio).
  // Starting a new CascFindFirstFile replaces the previous search.
  CascFindFirstFile(mask?: string, listFile?: string): CascFindData | null;
  CascFindNextFile(): CascFindData | null;
  CascFindClose(): boolean;

  // Independent search with its own handle (helper, not in CascLib.h).
  // Any number can be open at once, so iterations can nest.
  findFiles(mask?: string, listFile?: string): CascFind;

  // Encryption key operations
  CascAddEncryptionKey(keyName: number, key: Buffer): boolean;
  CascAddStringEncryptionKey(keyName: number, keyStr: string): boolean;
  CascImportKeysFromString(keyList: string): boolean;
  CascImportKeysFromFile(filePath: string): boolean;
  CascFindEncryptionKey(keyName: number): Buffer | null;
  CascGetNotFoundEncryptionKey(): number | null;
}

/**
 * One independent file search returned by {@link CascStorage.findFiles}.
 * Owns its own CascLib find handle.
 */
export interface CascFind {
  /** Next match, or null when exhausted. The first call returns the first match. */
  next(): CascFindData | null;
  /** Release the find handle. Idempotent; also happens on exhaustion and GC. */
  close(): boolean;
}

export interface CascFile {
  // Basic read operations
  CascReadFile(bytesToRead: number): Buffer;
  readFileAll(): Buffer;  // Helper function, not in CascLib.h
  readAllAsync(): Promise<Buffer>;  // Helper function, worker-thread variant

  // Size operations
  CascGetFileSize(): number;
  CascGetFileSize64(): number;

  // Position operations
  CascGetFilePointer(): number;  // Helper function, uses CascSetFilePointer
  CascGetFilePointer64(): number;  // Helper function, uses CascSetFilePointer64
  CascSetFilePointer(position: number): number;
  CascSetFilePointer64(position: number, moveMethod?: number): number;

  // File info and flags
  CascGetFileInfo(infoClass: number): CascFileInfoResult;
  CascSetFileFlags(flags: number): boolean;

  // Close
  CascCloseFile(): boolean;
}

export const CascStorageBinding: new () => CascStorage = native.Storage;
export const CascFileBinding: new () => CascFile = native.File;

// Utility functions
export const CascOpenLocalFile: (filename: string, flags?: number) => CascFile = native.CascOpenLocalFile;
export const GetCascError: () => number = native.GetCascError;
export const SetCascError: (error: number) => void = native.SetCascError;

// CDN functions
export const CascCdnGetDefault: () => string | null = native.CascCdnGetDefault;
export const CascCdnDownload: (cdnHostUrl: string, product: string, fileName: string) => Buffer | null = native.CascCdnDownload;
