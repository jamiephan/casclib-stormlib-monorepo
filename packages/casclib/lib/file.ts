import { CascFile, CascFileInfoClass, CascFileInfoResult } from './bindings';
import { invoke, invokeAsync } from './errors';

/**
 * CascLib File wrapper class
 * Represents an open file in CASC storage.
 *
 * Files are obtained from `Storage.openFile()`. Always `close()` the file
 * when done, or declare it with `using`.
 */
export class File {
  private file: CascFile;

  /** @internal — use `Storage.openFile()` */
  constructor(file: CascFile) {
    this.file = file;
  }

  /**
   * Read up to `bytesToRead` bytes from the current position.
   * Returns a shorter (possibly empty) Buffer at end of file.
   */
  read(bytesToRead = 4096): Buffer {
    return invoke(() => this.file.CascReadFile(bytesToRead));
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
   * The read runs on a libuv worker thread — for online storages this can
   * include CDN downloads, so prefer this over `readAll()` in servers.
   *
   * Other calls on this file (including `close()`) throw until it settles.
   */
  readAllAsync(): Promise<Buffer> {
    return invokeAsync(() => this.file.readAllAsync());
  }

  /** File size in bytes (64-bit). */
  getSize(): number {
    return invoke(() => this.file.CascGetFileSize64());
  }

  /** Current read position in bytes (64-bit). */
  getPosition(): number {
    return invoke(() => this.file.CascGetFilePointer64());
  }

  /**
   * Move the read position (64-bit).
   * @param position - Offset in bytes
   * @param moveMethod - FILE_BEGIN (default), FILE_CURRENT or FILE_END
   * @returns The new position
   */
  setPosition(position: number, moveMethod?: number): number {
    return invoke(() => this.file.CascSetFilePointer64(position, moveMethod));
  }

  /**
   * Get detailed file information
   * @param infoClass - The type of information to retrieve
   * @returns File information object
   */
  getFileInfo(infoClass: CascFileInfoClass): CascFileInfoResult {
    return invoke(() => this.file.CascGetFileInfo(infoClass));
  }

  /**
   * Set file flags
   * @param flags - Flags to set
   * @returns true if set successfully
   */
  setFileFlags(flags: number): boolean {
    return invoke(() => this.file.CascSetFileFlags(flags));
  }

  /**
   * Close the file. Throws if an async read is still pending.
   * @returns false if it was already closed
   */
  close(): boolean {
    return invoke(() => this.file.CascCloseFile());
  }

  [Symbol.dispose](): void {
    this.close();
  }
}
