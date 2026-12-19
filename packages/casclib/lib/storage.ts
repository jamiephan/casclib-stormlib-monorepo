import * as fs from 'fs';
import * as nodePath from 'path';
import {
  CascStorageBinding,
  CascFindData,
  CascStorageInfo,
  CascStorageInfoClass,
  CascOpenStorageExOptions,
  CascStorage
} from './bindings';
import { invoke, invokeAsync } from './errors';
import { File } from './file';

/**
 * Options for opening a CASC storage
 */
export interface StorageOpenOptions {
  /** Flags for opening the storage */
  flags?: number;
}

/**
 * Information about a file in CASC storage
 */
export interface FileInfo {
  /** File name */
  name: string;
  /** File size in bytes */
  size: number;
}

/**
 * Options for opening a file from storage
 */
export interface FileOpenOptions {
  /** Open flags */
  flags?: number;
}

/**
 * Options for {@link Storage.readFile}. Like `fs.readFileSync`, passing an
 * `encoding` (or the encoding string itself) returns a string instead of a Buffer.
 */
export interface ReadFileOptions extends FileOpenOptions {
  encoding?: BufferEncoding;
}

/** Which files to enumerate: a CASC wildcard mask (`"*.txt"`) or a RegExp tested against `fileName`. */
export type FilePattern = string | RegExp;

/** Result of {@link Storage.extractFiles}. */
export interface ExtractResult {
  /** Storage names written to disk */
  extracted: string[];
  /** Storage names that were unsafe or failed to read/write */
  failed: string[];
}

/**
 * An open CASC storage.
 *
 * Obtain one from a static factory; a Storage is open from the moment it
 * exists until `close()` (or the end of a `using` block):
 * ```typescript
 * using storage = Storage.open('C:/Games/Heroes of the Storm');
 * using online = await Storage.openOnlineAsync('/tmp/casc-cache*hero');
 * ```
 */
export class Storage {
  private readonly binding: CascStorage;
  private closed = false;

  /**
   * Wrap an already-open low-level binding. Use the static factories
   * instead unless you are supplying your own `CascStorage` implementation
   * (e.g. the in-memory fake in this package's tests).
   */
  constructor(binding: CascStorage) {
    this.binding = binding;
  }

  // ---------------------------------------------------------------------------
  // Opening
  // ---------------------------------------------------------------------------

  /**
   * Open a local CASC storage.
   * @param path - Path to the game install / CASC storage directory
   */
  static open(path: string, options?: StorageOpenOptions): Storage {
    const binding = new CascStorageBinding();
    invoke(() => binding.CascOpenStorage(path, options?.flags ?? 0));
    return new Storage(binding);
  }

  /** Open a local CASC storage on a worker thread (does not block the event loop). */
  static async openAsync(path: string, options?: StorageOpenOptions): Promise<Storage> {
    const binding = new CascStorageBinding();
    await invokeAsync(() => binding.openAsync(path, options?.flags ?? 0));
    return new Storage(binding);
  }

  /**
   * Open an online CASC storage. Prefer {@link Storage.openOnlineAsync}:
   * opening downloads manifests/indexes from Blizzard's CDN and can block
   * for minutes.
   *
   * @param connection - `local_cache_folder[*cdn_server_url]*code_name[*region]`
   *   - `local_cache_folder`: cache directory for downloaded data (reusable), e.g. `C:/Temp/CASC/Cache`, `/tmp/casc/cache`
   *   - `cdn_server_url`: optional CDN server, e.g. `http://us.patch.battle.net:1119`
   *   - `code_name`: TACT product code, e.g. `hero`, `wow` (see https://wowdev.wiki/TACT)
   *   - `region`: optional region, e.g. `us`, `eu`, `kr`, `tw`, `cn`
   * @example
   * ```typescript
   * Storage.openOnline('/tmp/casc/cache*hero');
   * Storage.openOnline('/tmp/casc/cache*hero*us');
   * Storage.openOnline('C:/Temp/CASC/Cache*http://us.patch.battle.net:1119*hero*us');
   * ```
   */
  static openOnline(connection: string, options?: StorageOpenOptions): Storage {
    const binding = new CascStorageBinding();
    invoke(() => binding.CascOpenOnlineStorage(connection, options?.flags ?? 0));
    return new Storage(binding);
  }

  /**
   * Open an online CASC storage on a worker thread.
   * See {@link Storage.openOnline} for the connection string format.
   */
  static async openOnlineAsync(connection: string, options?: StorageOpenOptions): Promise<Storage> {
    const binding = new CascStorageBinding();
    await invokeAsync(() => binding.openOnlineAsync(connection, options?.flags ?? 0));
    return new Storage(binding);
  }

  /**
   * Open a CASC storage with extended parameters (`CascOpenStorageEx`).
   * @param params - Path or parameter string
   */
  static openEx(params: string, options?: CascOpenStorageExOptions): Storage {
    const binding = new CascStorageBinding();
    invoke(() => binding.CascOpenStorageEx(params, options));
    return new Storage(binding);
  }

  /** False once `close()` has succeeded. */
  get isOpen(): boolean {
    return !this.closed;
  }

  /**
   * Close the storage. Files opened from it stay readable until they are
   * closed themselves (CascLib reference-counts the storage).
   * Throws if an async operation on this storage is still pending.
   * @returns false if it was already closed
   */
  close(): boolean {
    const wasOpen = invoke(() => this.binding.CascCloseStorage());
    this.closed = true;
    return wasOpen;
  }

  [Symbol.dispose](): void {
    this.close();
  }

  // ---------------------------------------------------------------------------
  // File access
  // ---------------------------------------------------------------------------

  /**
   * Open a file for streaming reads. Close it when done.
   * @param filename - A file name; with `flags` CASC_OPEN_BY_CKEY / CASC_OPEN_BY_EKEY
   *   a 16-byte key Buffer, with CASC_OPEN_BY_FILEID a FileDataId number.
   */
  openFile(filename: string | Buffer | number, options?: FileOpenOptions): File {
    const file = invoke(() => this.binding.CascOpenFile(filename, options?.flags ?? 0));
    return new File(file);
  }

  /**
   * Name and size of a file, or null if it does not exist.
   */
  getFileInfo(filename: string): FileInfo | null {
    return invoke(() => this.binding.CascGetFileInfo(filename));
  }

  /** Whether the storage contains a file with this name. */
  hasFile(filename: string): boolean {
    return invoke(() => this.binding.fileExists(filename));
  }

  /**
   * Read a whole file. Returns a Buffer, or a string when an encoding is given
   * (same convention as `fs.readFileSync`).
   * @example
   * ```typescript
   * const bytes = storage.readFile('mods/core.stormmod/base.stormdata/GameData.xml');
   * const text  = storage.readFile('buildid.txt', 'utf-8');
   * const json  = JSON.parse(storage.readFile('config.json', 'utf-8'));
   * ```
   */
  readFile(filename: string, options?: FileOpenOptions & { encoding?: undefined }): Buffer;
  readFile(filename: string, options: BufferEncoding | (ReadFileOptions & { encoding: BufferEncoding })): string;
  readFile(filename: string, options?: BufferEncoding | ReadFileOptions): Buffer | string;
  readFile(filename: string, options?: BufferEncoding | ReadFileOptions): Buffer | string {
    const opts = normalizeReadOptions(options);
    using file = this.openFile(filename, opts);
    return decode(file.readAll(), opts.encoding);
  }

  /**
   * Read a whole file on a worker thread (does not block the event loop —
   * for online storages the read can include CDN downloads).
   * Same return convention as {@link Storage.readFile}.
   */
  readFileAsync(filename: string, options?: FileOpenOptions & { encoding?: undefined }): Promise<Buffer>;
  readFileAsync(filename: string, options: BufferEncoding | (ReadFileOptions & { encoding: BufferEncoding })): Promise<string>;
  readFileAsync(filename: string, options?: BufferEncoding | ReadFileOptions): Promise<Buffer | string>;
  async readFileAsync(filename: string, options?: BufferEncoding | ReadFileOptions): Promise<Buffer | string> {
    const opts = normalizeReadOptions(options);
    using file = this.openFile(filename, opts);
    return decode(await file.readAllAsync(), opts.encoding);
  }

  /**
   * Size of a file in bytes, without reading it.
   * Throws CascError if the file does not exist.
   */
  getFileSize(filename: string): number {
    using file = this.openFile(filename);
    return file.getSize();
  }

  /**
   * Write one file to disk.
   * @returns The number of bytes written
   */
  extractFile(filename: string, destination: string): number {
    const buf = this.readFile(filename);
    fs.writeFileSync(destination, buf);
    return buf.length;
  }

  /** Like {@link Storage.extractFile}, without blocking the event loop. */
  async extractFileAsync(filename: string, destination: string): Promise<number> {
    const buf = await this.readFileAsync(filename);
    await fs.promises.writeFile(destination, buf);
    return buf.length;
  }

  // ---------------------------------------------------------------------------
  // Storage info
  // ---------------------------------------------------------------------------

  /** Raw `CascGetStorageInfo` for an info class. */
  getStorageInfo(infoClass: CascStorageInfoClass): CascStorageInfo {
    return invoke(() => this.binding.CascGetStorageInfo(infoClass));
  }

  /** Total number of files in the storage. */
  getTotalFileCount(): number {
    return this.getStorageInfo(CascStorageInfoClass.TotalFileCount).fileCount ?? 0;
  }

  /**
   * Product code name and build number.
   * @example
   * ```typescript
   * storage.getProductInfo(); // { codeName: 'hero', buildNumber: 93571 }
   * ```
   */
  getProductInfo(): { codeName: string; buildNumber: number } {
    const info = this.getStorageInfo(CascStorageInfoClass.Product);
    return { codeName: info.codeName ?? '', buildNumber: info.buildNumber ?? 0 };
  }

  // ---------------------------------------------------------------------------
  // File enumeration
  // ---------------------------------------------------------------------------

  /**
   * Lazily iterate files. A string pattern is a CASC wildcard mask filtered
   * natively; a RegExp is tested against each `fileName`. Every iteration
   * owns its own native find handle, so iterations can nest or interleave;
   * the handle is released on exhaustion, `break`, or throw.
   *
   * @example
   * ```typescript
   * for (const entry of storage.files('*.txt')) console.log(entry.fileName, entry.fileSize);
   * for (const entry of storage.files(/\.stormmap$/i)) { ... }
   * ```
   */
  *files(pattern: FilePattern = '*', listFile?: string): IterableIterator<CascFindData> {
    const match = matcher(pattern);
    const find = invoke(() => this.binding.findFiles(typeof pattern === 'string' ? pattern : '*', listFile));
    try {
      let entry: CascFindData | null;
      while ((entry = invoke(() => find.next()))) {
        if (match(entry.fileName)) yield entry;
      }
    } finally {
      find.close();
    }
  }

  /** Iterating a Storage yields every file in it. */
  [Symbol.iterator](): IterableIterator<CascFindData> {
    return this.files();
  }

  /** Every file matching a pattern, as an array. See {@link Storage.files}. */
  listFiles(pattern: FilePattern = '*', listFile?: string): CascFindData[] {
    return [...this.files(pattern, listFile)];
  }

  /**
   * Extract every file matching a pattern into a directory, preserving
   * the storage's directory structure. Names that would escape `outputDir`
   * and files that cannot be read (e.g. encrypted without keys) are
   * skipped and reported in `failed`.
   *
   * @example
   * ```typescript
   * const { extracted, failed } = storage.extractFiles('./out', /\.xml$/i);
   * ```
   */
  extractFiles(outputDir: string, pattern: FilePattern = '*'): ExtractResult {
    const { jobs, result } = this.planExtraction(outputDir, pattern);
    for (const { fileName, destination } of jobs) {
      try {
        fs.mkdirSync(nodePath.dirname(destination), { recursive: true });
        this.extractFile(fileName, destination);
        result.extracted.push(fileName);
      } catch {
        result.failed.push(fileName);
      }
    }
    return result;
  }

  /**
   * Like {@link Storage.extractFiles}, reading and writing off the event
   * loop. Files are extracted one at a time.
   */
  async extractFilesAsync(outputDir: string, pattern: FilePattern = '*'): Promise<ExtractResult> {
    const { jobs, result } = this.planExtraction(outputDir, pattern);
    for (const { fileName, destination } of jobs) {
      try {
        await fs.promises.mkdir(nodePath.dirname(destination), { recursive: true });
        await this.extractFileAsync(fileName, destination);
        result.extracted.push(fileName);
      } catch {
        result.failed.push(fileName);
      }
    }
    return result;
  }

  /**
   * Enumerate the matching entries and map each to a safe destination.
   * Names that would escape outputDir are reported as failed up front.
   */
  private planExtraction(outputDir: string, pattern: FilePattern): {
    jobs: { fileName: string; destination: string }[];
    result: ExtractResult;
  } {
    const jobs: { fileName: string; destination: string }[] = [];
    const result: ExtractResult = { extracted: [], failed: [] };
    for (const { fileName } of this.files(pattern)) {
      const destination = safeDestination(outputDir, fileName);
      if (destination) jobs.push({ fileName, destination });
      else result.failed.push(fileName);
    }
    return { jobs, result };
  }

  // ---------------------------------------------------------------------------
  // Encryption keys
  // ---------------------------------------------------------------------------

  /** Add a TACT encryption key. */
  addEncryptionKey(keyName: number, key: Buffer): boolean {
    return invoke(() => this.binding.CascAddEncryptionKey(keyName, key));
  }

  /** Add a TACT encryption key given as a hex string. */
  addStringEncryptionKey(keyName: number, keyStr: string): boolean {
    return invoke(() => this.binding.CascAddStringEncryptionKey(keyName, keyStr));
  }

  /** Import keys from a key-list string (one `name key` pair per line). */
  importKeysFromString(keyList: string): boolean {
    return invoke(() => this.binding.CascImportKeysFromString(keyList));
  }

  /** Import keys from a key-list file. */
  importKeysFromFile(filePath: string): boolean {
    return invoke(() => this.binding.CascImportKeysFromFile(filePath));
  }

  /** Key data for a key name, or null if unknown. */
  findEncryptionKey(keyName: number): Buffer | null {
    return invoke(() => this.binding.CascFindEncryptionKey(keyName));
  }

  /** The key name the last failed read needed, or null. */
  getNotFoundEncryptionKey(): number | null {
    return invoke(() => this.binding.CascGetNotFoundEncryptionKey());
  }
}

function normalizeReadOptions(options: BufferEncoding | ReadFileOptions | undefined): ReadFileOptions {
  return typeof options === 'string' ? { encoding: options } : options ?? {};
}

function decode(data: Buffer, encoding: BufferEncoding | undefined): Buffer | string {
  return encoding ? data.toString(encoding) : data;
}

/** Name predicate for a pattern; string masks are already filtered natively. */
function matcher(pattern: FilePattern): (name: string) => boolean {
  if (typeof pattern === 'string') return () => true;
  // Drop g/y so test() has no lastIndex state between names.
  const re = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''));
  return name => re.test(name);
}

/**
 * Map a storage file name to a destination path inside outputDir, or null
 * if the name would escape it. Storage names come from CASC metadata and are
 * untrusted: reject `..` segments and drive letters, then verify the resolved
 * path stays under the output root (zip-slip guard).
 */
function safeDestination(outputDir: string, fileName: string): string | null {
  const parts = fileName.split(/[\\/]+/).filter(p => p && p !== '.');
  if (parts.length === 0 || parts.some(p => p === '..' || /^[a-zA-Z]:$/.test(p))) return null;
  const destination = nodePath.resolve(outputDir, ...parts);
  const root = nodePath.resolve(outputDir) + nodePath.sep;
  return destination.startsWith(root) ? destination : null;
}
