import * as fs from 'fs';
import * as path from 'path';
import {
  MPQArchiveBinding,
  MPQArchive,
  FileInfo
} from './bindings';
import { invoke, invokeAsync } from './errors';
import { File } from './file';
import { MPQ_FILE_COMPRESS, MPQ_FILE_REPLACEEXISTING, MPQ_COMPRESSION_ZLIB } from './constants';

/**
 * Options for opening an MPQ archive
 */
export interface ArchiveOpenOptions {
  /** Flags for opening the archive (MPQ_OPEN_* / STREAM_FLAG_*) */
  flags?: number;
}

/**
 * Options for creating an MPQ archive
 */
export interface ArchiveCreateOptions {
  /** Maximum number of files the archive can contain (default: 1000) */
  maxFileCount?: number;
  /** Creation flags (MPQ_CREATE_*) */
  flags?: number;
}

/**
 * Options for opening a file from archive
 */
export interface FileOpenOptions {
  /** Open flags */
  flags?: number;
}

/**
 * Options for {@link Archive.readFile}. Like `fs.readFileSync`, passing an
 * `encoding` (or the encoding string itself) returns a string instead of a Buffer.
 */
export interface ReadFileOptions extends FileOpenOptions {
  encoding?: BufferEncoding;
}

/**
 * Options for opening a nested MPQ archive stored as a file inside another archive
 */
export interface FileArchiveOpenOptions {
  /** Archive priority (used when the nested archive participates in a patch chain) */
  priority?: number;
  /** Open flags */
  flags?: number;
}

/**
 * Options for {@link Archive.addFile}
 */
export interface AddFileOptions {
  /** File flags (MPQ_FILE_*: compression, encryption, ...) */
  flags?: number;
  /** Compression method for the first sector (selects SFileAddFileEx) */
  compression?: number;
  /** Compression method for subsequent sectors (selects SFileAddFileEx) */
  compressionNext?: number;
}

/**
 * Options for {@link Archive.writeFile}
 */
export interface WriteFileOptions {
  /** File flags (default: MPQ_FILE_COMPRESS | MPQ_FILE_REPLACEEXISTING) */
  flags?: number;
  /** Compression method (default: MPQ_COMPRESSION_ZLIB) */
  compression?: number;
  /** File timestamp (default: 0) */
  fileTime?: number;
  /** Locale ID (default: 0) */
  locale?: number;
  /** Encoding used when `data` is a string (default: 'utf-8') */
  encoding?: BufferEncoding;
}

/**
 * Options for {@link Archive.createFile}
 */
export interface CreateFileOptions {
  /** File timestamp (default: 0) */
  fileTime?: number;
  /** Locale ID (default: 0) */
  locale?: number;
  /** File flags, MPQ_FILE_* (default: 0, stored uncompressed) */
  flags?: number;
}

/**
 * Options for {@link Archive.addWave}
 */
export interface AddWaveOptions {
  /** File flags, MPQ_FILE_* (default: 0) */
  flags?: number;
  /** MPQ_WAVE_QUALITY_* (default: 1, MPQ_WAVE_QUALITY_MEDIUM) */
  quality?: number;
}

/**
 * Options for {@link Archive.openPatchArchive}
 */
export interface PatchArchiveOptions {
  /** Patch path prefix */
  prefix?: string;
  /** Open flags */
  flags?: number;
}

/** Which files to enumerate: an MPQ wildcard mask (`"*.txt"`) or a RegExp tested against `name`. */
export type FilePattern = string | RegExp;

/** Result of {@link Archive.extractFiles}. */
export interface ExtractResult {
  /** Archive names written to disk */
  extracted: string[];
  /** Archive names that were unsafe or failed to extract */
  failed: string[];
}

/** Totals from {@link Archive.getStats}. */
export interface ArchiveStats {
  fileCount: number;
  /** Sum of uncompressed sizes in bytes */
  totalSize: number;
  /** Sum of stored (compressed) sizes in bytes */
  compressedSize: number;
  /** compressedSize / totalSize (0 when nothing matched) */
  compressionRatio: number;
}

/**
 * An open MPQ archive.
 *
 * Obtain one from a static factory; an Archive is open from the moment it
 * exists until `close()` (or the end of a `using` block):
 * ```typescript
 * using archive = Archive.open('/path/to/war3map.w3x');
 * using fresh   = Archive.create('/tmp/new.mpq', { maxFileCount: 100 });
 * ```
 */
export class Archive {
  private readonly archive: MPQArchive;
  private closed = false;

  /**
   * Wrap an already-open low-level binding. Use the static factories
   * instead unless you are supplying your own `MPQArchive` implementation.
   */
  constructor(archive: MPQArchive) {
    this.archive = archive;
  }

  // ---------------------------------------------------------------------------
  // Opening, locale
  // ---------------------------------------------------------------------------

  /** Open an existing MPQ archive. */
  static open(archivePath: string, options?: ArchiveOpenOptions): Archive {
    const binding = new MPQArchiveBinding();
    invoke(() => binding.SFileOpenArchive(archivePath, options?.flags ?? 0));
    return new Archive(binding);
  }

  /** Open an existing MPQ archive on a worker thread (does not block the event loop). */
  static async openAsync(archivePath: string, options?: ArchiveOpenOptions): Promise<Archive> {
    const binding = new MPQArchiveBinding();
    await invokeAsync(() => binding.openAsync(archivePath, options?.flags ?? 0));
    return new Archive(binding);
  }

  /** Create a new, empty MPQ archive (overwrites an existing file). */
  static create(archivePath: string, options?: ArchiveCreateOptions): Archive {
    const binding = new MPQArchiveBinding();
    invoke(() => binding.SFileCreateArchive(archivePath, options?.maxFileCount ?? 1000, options?.flags ?? 0));
    return new Archive(binding);
  }

  /** The process-wide locale StormLib uses when opening files. */
  static getLocale(): number {
    return MPQArchiveBinding.SFileGetLocale();
  }

  /**
   * Set the process-wide locale StormLib uses when opening files.
   * @returns The locale ID that is now in effect
   */
  static setLocale(locale: number): number {
    return MPQArchiveBinding.SFileSetLocale(locale);
  }

  /** False once `close()` has succeeded. */
  get isOpen(): boolean {
    return !this.closed;
  }

  /**
   * Close the archive. Files and nested archives opened from it stay usable
   * until they are closed themselves (StormLib reference-counts the archive).
   * Throws if an async operation on this archive is still pending.
   * @returns false if it was already closed
   */
  close(): boolean {
    const wasOpen = invoke(() => this.archive.SFileCloseArchive());
    this.closed = true;
    return wasOpen;
  }

  [Symbol.dispose](): void {
    this.close();
  }

  /** Write pending changes to disk. */
  flush(): boolean {
    return invoke(() => this.archive.SFileFlushArchive());
  }

  /** Rebuild the archive to reclaim space from deleted/replaced files. */
  compact(): boolean {
    return invoke(() => this.archive.SFileCompactArchive());
  }

  // ---------------------------------------------------------------------------
  // Single files
  // ---------------------------------------------------------------------------

  /** Open a file for streaming reads. Close it when done. */
  openFile(filename: string, options?: FileOpenOptions): File {
    const file = invoke(() => this.archive.SFileOpenFileEx(filename, options?.flags ?? 0));
    return new File(file);
  }

  /**
   * Open an MPQ archive that is itself stored as a file inside this archive
   * (a nested/embedded archive). The returned Archive owns an independent
   * handle; close it separately from this one.
   */
  openFileArchive(fileName: string, options?: FileArchiveOpenOptions): Archive {
    const nested = invoke(() => this.archive.SFileOpenFileArchive(
      fileName, options?.priority ?? 0, options?.flags ?? 0
    ));
    return new Archive(nested);
  }

  /** Like {@link Archive.openFileArchive}, on a worker thread. */
  async openFileArchiveAsync(fileName: string, options?: FileArchiveOpenOptions): Promise<Archive> {
    const nested = await invokeAsync(() => this.archive.openFileArchiveAsync(
      fileName, options?.priority ?? 0, options?.flags ?? 0
    ));
    return new Archive(nested);
  }

  /** Whether the archive contains a file with this name. */
  hasFile(filename: string): boolean {
    return invoke(() => this.archive.SFileHasFile(filename));
  }

  /**
   * Read a whole file. Returns a Buffer, or a string when an encoding is given
   * (same convention as `fs.readFileSync`).
   * @example
   * ```typescript
   * const bytes = archive.readFile('war3map.j');
   * const text  = archive.readFile('war3map.j', 'utf-8');
   * const json  = JSON.parse(archive.readFile('data.json', 'utf-8'));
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
   * Read a whole file on a worker thread (does not block the event loop).
   * Same return convention as {@link Archive.readFile}.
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
   * Write in-memory data (Buffer or string) as a file in the archive:
   * the createFile → write → finish sequence, without a temp file on disk.
   * By default the file is zlib-compressed and replaces an existing one.
   * @returns true if successful
   *
   * @example
   * ```typescript
   * archive.writeFile('data/blob.bin', Buffer.from([1, 2, 3]));
   * archive.writeFile('readme.txt', 'hello');
   * ```
   */
  writeFile(archiveName: string, data: Buffer | string, options?: WriteFileOptions): boolean {
    const buffer = typeof data === 'string' ? Buffer.from(data, options?.encoding ?? 'utf-8') : data;
    const file = this.createFile(archiveName, buffer.length, {
      fileTime: options?.fileTime,
      locale: options?.locale,
      flags: options?.flags ?? (MPQ_FILE_COMPRESS | MPQ_FILE_REPLACEEXISTING)
    });
    try {
      if (buffer.length > 0) {
        file.write(buffer, options?.compression ?? MPQ_COMPRESSION_ZLIB);
      }
      return file.finish();
    } catch (err) {
      try { file.close(); } catch { /* best effort on failure */ }
      throw err;
    }
  }

  /**
   * Create a file for streaming writes: call `write()` until `fileSize`
   * bytes are written, then `finish()`. For in-memory data use
   * {@link Archive.writeFile}.
   * @param fileSize - Exact size of the data that will be written
   */
  createFile(filename: string, fileSize: number, options?: CreateFileOptions): File {
    const file = invoke(() => this.archive.SFileCreateFile(
      filename, options?.fileTime ?? 0, fileSize, options?.locale ?? 0, options?.flags ?? 0
    ));
    return new File(file);
  }

  /**
   * Extract a file to disk.
   * @returns true if successful
   */
  extractFile(source: string, destination: string): boolean {
    return invoke(() => this.archive.SFileExtractFile(source, destination));
  }

  /** Like {@link Archive.extractFile}, on a worker thread. */
  extractFileAsync(source: string, destination: string): Promise<boolean> {
    return invokeAsync(() => this.archive.extractFileAsync(source, destination));
  }

  /**
   * Add a file from disk. Giving `compression`/`compressionNext` uses
   * `SFileAddFileEx`; otherwise `SFileAddFile` applies StormLib's defaults.
   * @returns true if successful
   */
  addFile(sourcePath: string, archiveName: string, options?: AddFileOptions): boolean {
    if (options?.compression !== undefined || options?.compressionNext !== undefined) {
      return invoke(() => this.archive.SFileAddFileEx(
        sourcePath,
        archiveName,
        options.flags ?? 0,
        options.compression ?? 0,
        options.compressionNext ?? 0
      ));
    }
    return invoke(() => this.archive.SFileAddFile(sourcePath, archiveName, options?.flags));
  }

  /**
   * Add a WAVE file from disk with lossy ADPCM compression.
   * @returns true if successful
   */
  addWave(sourcePath: string, archiveName: string, options?: AddWaveOptions): boolean {
    return invoke(() => this.archive.SFileAddWave(sourcePath, archiveName, options?.flags ?? 0, options?.quality ?? 1));
  }

  /** Remove a file. */
  removeFile(filename: string): boolean {
    return invoke(() => this.archive.SFileRemoveFile(filename));
  }

  /** Rename a file. */
  renameFile(oldName: string, newName: string): boolean {
    return invoke(() => this.archive.SFileRenameFile(oldName, newName));
  }

  // ---------------------------------------------------------------------------
  // Many files
  // ---------------------------------------------------------------------------

  /**
   * Iterate files. A string pattern is an MPQ wildcard mask filtered
   * natively; a RegExp is tested against each `name`.
   *
   * @example
   * ```typescript
   * for (const entry of archive.files('*.txt')) console.log(entry.name, entry.fileSize);
   * for (const entry of archive.files(/\.xml$/i)) { ... }
   * ```
   */
  *files(pattern: FilePattern = '*'): IterableIterator<FileInfo> {
    const match = matcher(pattern);
    const entries = invoke(() => this.archive.SFileFindFirstFile(typeof pattern === 'string' ? pattern : '*')) ?? [];
    for (const entry of entries) {
      if (match(entry.name)) yield entry;
    }
  }

  /** Iterating an Archive yields every file in it. */
  [Symbol.iterator](): IterableIterator<FileInfo> {
    return this.files();
  }

  /** Every file matching a pattern, as an array (empty when nothing matches). */
  listFiles(pattern: FilePattern = '*'): FileInfo[] {
    return [...this.files(pattern)];
  }

  /** File count and size totals for the files matching a pattern, in one enumeration. */
  getStats(pattern: FilePattern = '*'): ArchiveStats {
    let fileCount = 0, totalSize = 0, compressedSize = 0;
    for (const entry of this.files(pattern)) {
      fileCount++;
      totalSize += entry.fileSize;
      compressedSize += entry.compSize;
    }
    return { fileCount, totalSize, compressedSize, compressionRatio: totalSize ? compressedSize / totalSize : 0 };
  }

  /**
   * Extract every file matching a pattern into a directory, preserving
   * the archive's directory structure. Names that would escape `outputDir`
   * and files that fail to extract are skipped and reported in `failed`.
   *
   * @example
   * ```typescript
   * const { extracted, failed } = archive.extractFiles('./out', /\.xml$/i);
   * ```
   */
  extractFiles(outputDir: string, pattern: FilePattern = '*'): ExtractResult {
    const { jobs, result } = this.planExtraction(outputDir, pattern);
    for (const { name, destination } of jobs) {
      try {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        this.extractFile(name, destination);
        result.extracted.push(name);
      } catch {
        result.failed.push(name);
      }
    }
    return result;
  }

  /**
   * Like {@link Archive.extractFiles}, extracting on a worker thread without
   * blocking the event loop. Files are extracted one at a time.
   */
  async extractFilesAsync(outputDir: string, pattern: FilePattern = '*'): Promise<ExtractResult> {
    const { jobs, result } = this.planExtraction(outputDir, pattern);
    for (const { name, destination } of jobs) {
      try {
        await fs.promises.mkdir(path.dirname(destination), { recursive: true });
        await this.extractFileAsync(name, destination);
        result.extracted.push(name);
      } catch {
        result.failed.push(name);
      }
    }
    return result;
  }

  /**
   * Enumerate the matching entries and map each to a safe destination.
   * Names that would escape outputDir are reported as failed up front.
   */
  private planExtraction(outputDir: string, pattern: FilePattern): {
    jobs: { name: string; destination: string }[];
    result: ExtractResult;
  } {
    const jobs: { name: string; destination: string }[] = [];
    const result: ExtractResult = { extracted: [], failed: [] };
    for (const { name } of this.files(pattern)) {
      const destination = safeDestination(outputDir, name);
      if (destination) jobs.push({ name, destination });
      else result.failed.push(name);
    }
    return { jobs, result };
  }

  // ---------------------------------------------------------------------------
  // Archive metadata
  // ---------------------------------------------------------------------------

  /** Maximum number of files the archive can hold. */
  getMaxFileCount(): number {
    return invoke(() => this.archive.SFileGetMaxFileCount());
  }

  /** Change the maximum number of files (rebuilds the hash table). */
  setMaxFileCount(maxFileCount: number): boolean {
    return invoke(() => this.archive.SFileSetMaxFileCount(maxFileCount));
  }

  /** MPQ_ATTRIBUTE_* flags stored in the (attributes) file. */
  getAttributes(): number {
    return invoke(() => this.archive.SFileGetAttributes());
  }

  /** Set the MPQ_ATTRIBUTE_* flags. */
  setAttributes(attributes: number): boolean {
    return invoke(() => this.archive.SFileSetAttributes(attributes));
  }

  /** Recompute the (attributes) entry for one file. */
  updateFileAttributes(filename: string): boolean {
    return invoke(() => this.archive.SFileUpdateFileAttributes(filename));
  }

  /** Raw `SFileGetFileInfo` for an SFileInfo* class, or null. */
  getFileInfo(infoClass: number): Buffer | null {
    return invoke(() => this.archive.SFileGetFileInfo(infoClass));
  }

  /**
   * Verify a file's CRC32/MD5/sector checksums.
   * @param flags - SFILE_VERIFY_* flags to check
   * @returns VERIFY_* result flags
   */
  verifyFile(filename: string, flags: number): number {
    return invoke(() => this.archive.SFileVerifyFile(filename, flags));
  }

  /** Verify the archive signature; returns ERROR_NO_SIGNATURE, ERROR_WEAK_SIGNATURE_OK, ... */
  verifyArchive(): number {
    return invoke(() => this.archive.SFileVerifyArchive());
  }

  /** Sign the archive. */
  signArchive(signatureType: number = 0): boolean {
    return invoke(() => this.archive.SFileSignArchive(signatureType));
  }

  /** CRC32 and MD5 of a file. */
  getFileChecksums(filename: string): { crc32: number; md5: string } {
    return invoke(() => this.archive.SFileGetFileChecksums(filename));
  }

  /**
   * Merge an external listfile, so unnamed entries get names.
   * @returns Number of entries added
   */
  addListFile(listfilePath: string): number {
    return invoke(() => this.archive.SFileAddListFile(listfilePath));
  }

  /** Apply a patch archive on top of this one. */
  openPatchArchive(patchPath: string, options?: PatchArchiveOptions): boolean {
    return invoke(() => this.archive.SFileOpenPatchArchive(patchPath, options?.prefix || null, options?.flags ?? 0));
  }

  /** Whether any patch archive has been applied. */
  isPatchedArchive(): boolean {
    return invoke(() => this.archive.SFileIsPatchedArchive());
  }

  /** Locale IDs under which a file exists. */
  enumLocales(filename: string, searchScope: number = 0): number[] {
    return invoke(() => this.archive.SFileEnumLocales(filename, searchScope));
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
 * Map an archive file name to a destination path inside outputDir, or null
 * if the name would escape it. Archive names come from MPQ metadata and are
 * untrusted: reject `..` segments and drive letters, then verify the
 * resolved path stays under the output root (zip-slip guard).
 */
function safeDestination(outputDir: string, fileName: string): string | null {
  const parts = fileName.split(/[\\/]+/).filter(p => p && p !== '.');
  if (parts.length === 0 || parts.some(p => p === '..' || /^[a-zA-Z]:$/.test(p))) return null;
  const destination = path.resolve(outputDir, ...parts);
  const root = path.resolve(outputDir) + path.sep;
  return destination.startsWith(root) ? destination : null;
}
