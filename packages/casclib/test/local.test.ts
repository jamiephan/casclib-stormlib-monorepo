/**
 * Offline tests — no Blizzard CDN access required.
 *
 * Covers the error-translation layer, the File wrapper (via CascOpenLocalFile,
 * which works on plain disk files), and storage lifecycle/error paths.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  Storage,
  File,
  CascError,
  CascErrorCode,
  CascOpenLocalFile,
  FILE_BEGIN,
  FILE_CURRENT,
  FILE_END,
  CASCLIB_VERSION,
  CASCLIB_VERSION_STRING
} from "../lib";
import { invoke, invokeAsync } from "../lib/errors";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

const TEST_DIR = path.join(os.tmpdir(), `CASCLIB_TESTS_local_${process.pid}`);

beforeAll(() => {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEST_DIR, { recursive: true });
});

afterAll(() => {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
});

describe("CascError", () => {
  it("defaults code to 0 and codeName to UNKNOWN", () => {
    const err = new CascError("plain message");
    expect(err.name).toBe("CascError");
    expect(err.message).toBe("plain message");
    expect(err.code).toBe(0);
    expect(err.codeName).toBe("UNKNOWN");
  });

  it("exposes well-known error codes", () => {
    expect(CascErrorCode.FileNotFound).toBe(2);
    expect(CascErrorCode.FileCorrupt).toBe(1004);
  });

  describe("CascError.from()", () => {
    it("passes through existing CascError instances unchanged", () => {
      const original = new CascError("already wrapped", 2, "ERROR_FILE_NOT_FOUND");
      expect(CascError.from(original)).toBe(original);
    });

    it("wraps native-shaped errors, preserving code, codeName and stack", () => {
      const native = {
        message: "native failure",
        code: 1004,
        codeName: "ERROR_FILE_CORRUPT",
        stack: "fake native stack"
      };
      const wrapped = CascError.from(native) as CascError;
      expect(wrapped).toBeInstanceOf(CascError);
      expect(wrapped.message).toBe("native failure");
      expect(wrapped.code).toBe(1004);
      expect(wrapped.codeName).toBe("ERROR_FILE_CORRUPT");
      expect(wrapped.stack).toBe("fake native stack");
    });

    it("defaults codeName to UNKNOWN when the native error has none", () => {
      const wrapped = CascError.from({ message: "no name", code: 5 }) as CascError;
      expect(wrapped).toBeInstanceOf(CascError);
      expect(wrapped.codeName).toBe("UNKNOWN");
    });

    it("passes through values that don't look like native errors", () => {
      const plain = new Error("no code property");
      expect(CascError.from(plain)).toBe(plain);
      expect(CascError.from("a string")).toBe("a string");
      expect(CascError.from(null)).toBe(null);
    });
  });

  describe("invoke / invokeAsync", () => {
    it("invoke returns the function result on success", () => {
      expect(invoke(() => 42)).toBe(42);
    });

    it("invoke translates thrown native-shaped errors", () => {
      expect(() =>
        invoke(() => {
          throw { message: "boom", code: 6, codeName: "ERROR_INVALID_HANDLE" };
        })
      ).toThrow(CascError);
    });

    it("invokeAsync resolves with the promise value on success", async () => {
      await expect(invokeAsync(() => Promise.resolve("ok"))).resolves.toBe("ok");
    });

    it("invokeAsync translates native-shaped rejections", async () => {
      const start = () => Promise.reject({ message: "boom", code: 2, codeName: "ERROR_FILE_NOT_FOUND" });
      await expect(invokeAsync(start)).rejects.toBeInstanceOf(CascError);
    });

    it("invokeAsync translates a synchronous throw from the starter into a rejection", async () => {
      const start = (): Promise<never> => {
        throw { message: "not open", code: 6, codeName: "ERROR_INVALID_HANDLE" };
      };
      await expect(invokeAsync(start)).rejects.toBeInstanceOf(CascError);
    });
  });
});

describe("Storage error paths (offline)", () => {
  const missing = path.join(TEST_DIR, "no-such-storage");

  it("Storage.open() on a non-existent path throws CascError with a code", () => {
    try {
      Storage.open(missing);
      expect.unreachable("expected Storage.open() to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(CascError);
      expect((err as CascError).code).toBeGreaterThan(0);
    }
  });

  it("Storage.openAsync() on a non-existent path rejects with CascError", async () => {
    await expect(Storage.openAsync(missing)).rejects.toBeInstanceOf(CascError);
  });

  it("Storage.openEx() on a non-existent path throws CascError", () => {
    expect(() => Storage.openEx(missing)).toThrow(CascError);
  });
});

describe("CascOpenLocalFile (offline)", () => {
  it("throws for a non-existent local file", () => {
    expect(() => CascOpenLocalFile(path.join(TEST_DIR, "missing.blte"))).toThrow();
  });

  it("opens an existing file and the File wrapper can close it", () => {
    // CascOpenLocalFile expects BLTE-encoded CASC data files, so reads on a
    // plain file fail — but open/close lifecycle still works and is covered here.
    const localPath = path.join(TEST_DIR, "local-file.bin");
    fs.writeFileSync(localPath, "not a BLTE file");
    const file = new File(CascOpenLocalFile(localPath));
    expect(file.close()).toBe(true);
    // Closing again reports failure because the handle is gone
    expect(file.close()).toBe(false);
  });

  it("Symbol.dispose closes the file", () => {
    const localPath = path.join(TEST_DIR, "local-file-dispose.bin");
    fs.writeFileSync(localPath, "not a BLTE file");
    const file = new File(CascOpenLocalFile(localPath));
    (file as any)[(Symbol as any).dispose]();
    expect(file.close()).toBe(false);
  });

  it("rejects other calls on a file while its async read is pending", async () => {
    const localPath = path.join(TEST_DIR, "local-file-busy.bin");
    fs.writeFileSync(localPath, Buffer.alloc(64 * 1024, 7));
    const file = new File(CascOpenLocalFile(localPath));
    const pending = file.readAllAsync();
    // The worker thread owns the handle until the Promise settles: close()
    // must not free it underneath the read.
    expect(() => file.close()).toThrow(/pending async operation/);
    expect(() => file.getSize()).toThrow(/pending async operation/);
    expect(() => file.getSize()).toThrow(CascError);
    try { file.getSize(); } catch (err) {
      expect((err as CascError).codeName).toBe("ERROR_CAN_NOT_COMPLETE");
    }
    // Plain files aren't BLTE, so the read itself fails — with the same
    // message format as the sync path.
    const err = await pending.catch(e => e);
    expect(err).toBeInstanceOf(CascError);
    expect(err.message).toMatch(/CascError=\d+ \w+, errno=/);
    expect(file.close()).toBe(true);
  });

  it("setFileFlags() sets flags on the open file", () => {
    const localPath = path.join(TEST_DIR, "local-file-flags.bin");
    fs.writeFileSync(localPath, "not a BLTE file");
    const file = new File(CascOpenLocalFile(localPath));
    expect(typeof file.setFileFlags(0)).toBe("boolean");
    file.close();
  });

  it("read() defaults bytesToRead to 4096 when omitted", () => {
    const localPath = path.join(TEST_DIR, "local-file-read-default.bin");
    fs.writeFileSync(localPath, "not a BLTE file");
    const file = new File(CascOpenLocalFile(localPath));
    // Reads on a non-BLTE file fail, but that still exercises the
    // `bytesToRead || 4096` default-value branch before the native call.
    expect(() => file.read()).toThrow();
    file.close();
  });
});

describe("Constants (offline)", () => {
  it("exposes file positioning constants from the native addon", () => {
    expect(FILE_BEGIN).toBe(0);
    expect(FILE_CURRENT).toBe(1);
    expect(FILE_END).toBe(2);
  });

  it("version constants match the compiled CascLib.h", () => {
    const header = fs.readFileSync(
      path.join(__dirname, "../thirdparty/CascLib/src/CascLib.h"), "utf8");
    const num = /#define\s+CASCLIB_VERSION\s+(0x[0-9a-fA-F]+)/.exec(header)![1];
    const str = /#define\s+CASCLIB_VERSION_STRING\s+"([^"]+)"/.exec(header)![1];
    expect(CASCLIB_VERSION).toBe(Number(num));
    expect(CASCLIB_VERSION_STRING).toBe(str);
  });
});

