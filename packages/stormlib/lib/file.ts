import { MPQFile } from './bindings';
import { invoke, invokeAsync } from './errors';
import { Archive } from './archive';
import { MPQ_COMPRESSION_ZLIB } from './constants';

/**
 * StormLib File wrapper class
 * Represents an open file in an MPQ archive.
 *
 * Files are obtained from `Archive.openFile()` / `Archive.createFile()`.
 * Always `close()` (or `finish()` for written files) when done.
 */
export class File {
  private file: MPQFile;

  /** @internal — use `Archive.openFile()` / `Archive.createFile()` */
  constructor(file: MPQFile) {
    this.file = file;
  }

  /**
   * Read up to `bytesToRead` bytes from the current position.
   * Returns a shorter (possibly empty) Buffer at end of file.
   */
  read(bytesToRead = 4096): Buffer {
    return invoke(() => this.file.SFileReadFile(bytesToRead));
  }

  /**
   * Read all data from the file
   * @returns Buffer containing all file data
   */
  readAll(): Buffer {
    return invoke(() => this.file.readFileAll());
  }

  /**
   * Read all data from the file without blocking the event loop.
   * The read (and decompression) runs on a libuv worker thread.
   *
   * Other calls on this file (including `close()`) throw until it settles.
   */
  readAllAsync(): Promise<Buffer> {
    return invokeAsync(() => this.file.readAllAsync());
  }

  /**
   * Get the file size
   * @returns File size in bytes
   */
  getSize(): number {
    return invoke(() => this.file.SFileGetFileSize());
  }

  /**
   * Get the current file position
   * @returns Current position in bytes
   */
  getPosition(): number {
    return invoke(() => this.file.SFileGetFilePointer());
  }

  /**
   * Set the file position
   * @param position - New position in bytes
   * @returns The new position
   */
  setPosition(position: number): number {
    return invoke(() => this.file.SFileSetFilePointer(position));
  }

  /**
   * Close the file. Throws if an async read is still pending.
   * @returns false if it was already closed
   */
  close(): boolean {
    return invoke(() => this.file.SFileCloseFile());
  }

  /**
   * Append data to a file created with `Archive.createFile()`.
   * @param compression - MPQ_COMPRESSION_* (default: MPQ_COMPRESSION_ZLIB)
   * @returns true if successful
   */
  write(data: Buffer, compression: number = MPQ_COMPRESSION_ZLIB): boolean {
    return invoke(() => this.file.SFileWriteFile(data, compression));
  }

  /**
   * Finish writing to the file and close it
   * @returns true if successful
   */
  finish(): boolean {
    return invoke(() => this.file.SFileFinishFile());
  }

  /**
   * Get the filename
   * @returns The filename
   */
  getFileName(): string {
    return invoke(() => this.file.SFileGetFileName());
  }

  /**
   * Set the locale for the file
   * @param locale - Locale ID to set
   * @returns true if successful
   */
  setLocale(locale: number): boolean {
    return invoke(() => this.file.SFileSetFileLocale(locale));
  }

  /**
   * Get file information
   * @param infoClass - Information class to retrieve
   * @returns Buffer containing the info data or null
   */
  getFileInfo(infoClass: number): Buffer | null {
    return invoke(() => this.file.SFileGetFileInfo(infoClass));
  }

  /**
   * Get the archive that owns this open file.
   *
   * The returned Archive is a *borrowed* reference: it shares the
   * underlying handle with whichever archive originally served this file
   * (the archive it was opened from, or a patch archive in its chain).
   * Its `close()` is a safe no-op — the handle stays owned by the
   * original opener and is unaffected either way.
   *
   * It is only usable while this file is open: an open file is what keeps
   * the archive alive, so once this file is closed every call on the
   * returned Archive throws "Archive is not open".
   */
  getArchive(): Archive {
    const archive = invoke(() => this.file.SFileGetFileArchive());
    return new Archive(archive);
  }

  [Symbol.dispose](): void {
    this.close();
  }
}
