/**
 * In-memory adapter for the low-level `CascStorage` interface (lib/bindings.ts).
 *
 * The native `CascStorageBinding` is the production adapter; this one lets the
 * high-level `Storage` module be tested offline through its real interface —
 * `fakeStorage({ "a.txt": "hi" })` opens a `FakeCascStorage` and wraps it in
 * `new Storage(binding)` — instead of spying on
 * Storage's own methods or hitting the Blizzard CDN.
 *
 * It models only what the wrapper relies on: open/close state, open-file
 * reads, independent finds, wildcard masks, and storage info. Unsupported
 * methods throw so a test can't silently depend on them.
 */
import type {
  CascFile,
  CascFind,
  CascFindData,
  CascNameType,
  CascStorage,
  CascStorageInfo,
} from "../lib/bindings";

/** Native-shaped error (what the addon throws): message + code + codeName. */
function nativeError(message: string, code = 2, codeName = "ERROR_FILE_NOT_FOUND") {
  return Object.assign(new Error(message), { code, codeName });
}

function maskToRegExp(mask: string): RegExp {
  const escaped = mask.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i");
}

function findData(fileName: string, content: Buffer): CascFindData {
  const plain = fileName.split(/[\\/]/).pop() ?? fileName;
  return {
    fileName,
    ckey: Buffer.alloc(16),
    ekey: Buffer.alloc(16),
    tagBitMask: 0,
    fileSize: content.length,
    plainName: plain,
    fileDataId: 0,
    localeFlags: 0,
    contentFlags: 0,
    spanCount: 1,
    available: true,
    nameType: 0 as CascNameType,
  };
}

class FakeCascFile implements CascFile {
  private open = true;
  private pos = 0;
  constructor(private readonly content: Buffer, private readonly failRead: boolean) {}

  private check(): void {
    if (!this.open) throw new Error("File is not open");
  }
  private readRest(): Buffer {
    this.check();
    if (this.failRead) throw nativeError("Failed to read file", 1004, "ERROR_FILE_CORRUPT");
    const out = this.content.subarray(this.pos);
    this.pos = this.content.length;
    return Buffer.from(out);
  }

  CascReadFile(bytesToRead: number): Buffer {
    this.check();
    const out = this.content.subarray(this.pos, this.pos + bytesToRead);
    this.pos += out.length;
    return Buffer.from(out);
  }
  readFileAll(): Buffer { return this.readRest(); }
  readAllAsync(): Promise<Buffer> {
    try { return Promise.resolve(this.readRest()); } catch (e) { return Promise.reject(e); }
  }
  CascGetFileSize(): number { this.check(); return this.content.length; }
  CascGetFileSize64(): number { this.check(); return this.content.length; }
  CascGetFilePointer(): number { this.check(); return this.pos; }
  CascGetFilePointer64(): number { this.check(); return this.pos; }
  CascSetFilePointer(position: number): number { this.check(); return (this.pos = position); }
  CascSetFilePointer64(position: number): number { this.check(); return (this.pos = position); }
  CascGetFileInfo(): never { throw new Error("FakeCascFile: CascGetFileInfo not modelled"); }
  CascSetFileFlags(): boolean { this.check(); return true; }
  CascCloseFile(): boolean {
    const was = this.open;
    this.open = false;
    return was;
  }
}

export interface FakeStorageOptions {
  /** File names whose reads fail with ERROR_FILE_CORRUPT (e.g. missing keys). */
  unreadable?: string[];
  info?: CascStorageInfo;
}

export class FakeCascStorage implements CascStorage {
  private readonly files: Map<string, Buffer>;
  private open = false;
  private cursor: Iterator<CascFindData> | null = null;
  /** Number of finds started via findFiles() that have not been closed. */
  openFinds = 0;

  constructor(files: Record<string, string | Buffer> = {}, private readonly options: FakeStorageOptions = {}) {
    this.files = new Map(Object.entries(files).map(([k, v]) => [k, Buffer.from(v)]));
  }

  private check(): void {
    if (!this.open) throw new Error("Storage is not open");
  }
  private matches(mask = "*"): CascFindData[] {
    const re = maskToRegExp(mask);
    return [...this.files].filter(([name]) => re.test(name)).map(([name, buf]) => findData(name, buf));
  }

  CascOpenStorage(): boolean { this.open = true; return true; }
  CascOpenOnlineStorage(): boolean { this.open = true; return true; }
  CascOpenStorageEx(): boolean { this.open = true; return true; }
  openAsync(): Promise<boolean> { this.open = true; return Promise.resolve(true); }
  openOnlineAsync(): Promise<boolean> { this.open = true; return Promise.resolve(true); }
  CascCloseStorage(): boolean {
    const was = this.open;
    this.open = false;
    return was;
  }

  CascOpenFile(filename: string): CascFile {
    this.check();
    const content = this.files.get(filename);
    if (!content) throw nativeError(`Failed to open file: ${filename}`);
    return new FakeCascFile(content, this.options.unreadable?.includes(filename) ?? false);
  }
  CascGetFileInfo(filename: string): { name: string; size: number } | null {
    this.check();
    const content = this.files.get(filename);
    return content ? { name: filename, size: content.length } : null;
  }
  fileExists(filename: string): boolean { this.check(); return this.files.has(filename); }

  CascGetStorageInfo(_infoClass: number): CascStorageInfo { this.check(); return this.options.info ?? {}; }

  CascFindFirstFile(mask?: string): CascFindData | null {
    this.check();
    this.cursor = this.matches(mask)[Symbol.iterator]();
    return this.CascFindNextFile();
  }
  CascFindNextFile(): CascFindData | null {
    if (!this.cursor) throw new Error("Find operation is not active");
    const r = this.cursor.next();
    return r.done ? null : r.value;
  }
  CascFindClose(): boolean {
    const was = this.cursor !== null;
    this.cursor = null;
    return was;
  }

  findFiles(mask?: string): CascFind {
    this.check();
    const it = this.matches(mask)[Symbol.iterator]();
    let open = true;
    this.openFinds++;
    const close = () => {
      if (!open) return false;
      open = false;
      this.openFinds--;
      return true;
    };
    return {
      next: () => {
        if (!open) return null;
        const r = it.next();
        return r.done ? null : r.value;
      },
      close,
    };
  }

  CascAddEncryptionKey(): boolean { return true; }
  CascAddStringEncryptionKey(): boolean { return true; }
  CascImportKeysFromString(): boolean { return true; }
  CascImportKeysFromFile(): boolean { return true; }
  CascFindEncryptionKey(): Buffer | null { return null; }
  CascGetNotFoundEncryptionKey(): number | null { return null; }
}

/** An opened Storage backed by the in-memory adapter. */
export async function fakeStorage(
  files: Record<string, string | Buffer>,
  options?: FakeStorageOptions
) {
  const { Storage } = await import("../lib/storage.js");
  const binding = new FakeCascStorage(files, options);
  // Storage wraps an already-open binding, as the static factories do.
  binding.CascOpenStorage();
  return { storage: new Storage(binding), binding };
}
