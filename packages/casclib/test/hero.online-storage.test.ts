import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  Storage,
  File,
  CascError,
  CascStorageBinding,
  CascFileInfoClass,
  FILE_CURRENT,
  FILE_END,
  CASC_OPEN_BY_CKEY,
  CASC_OPEN_BY_EKEY,
  CASC_OPEN_BY_FILEID
} from "../lib";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

const TEMP_DIR = os.tmpdir() + "/CASCLIB_TESTS_hero";

describe("CascLib - Heroes of the Storm (hero)", () => {
  describe("Online Storage", () => {
    let storage: Storage;

    const TEST_ONLINE_STORAGE = `${TEMP_DIR}*hero*us`;

    // Open storage once before all tests to reuse cached data
    beforeAll(() => {
      storage = Storage.openOnline(TEST_ONLINE_STORAGE);
    });

    // Clean up after all tests complete
    afterAll(() => {
      if (storage) {
        storage.close();
        // Delete temp directory if it exists
        if (fs.existsSync(TEMP_DIR)) {
          try {
            fs.rmSync(TEMP_DIR, { recursive: true, force: true });
          } catch (e) {
            // Ignore cleanup errors
          }
        }
      }
    });

    it("should return an open Storage instance", () => {
      expect(storage).toBeInstanceOf(Storage);
      expect(storage.isOpen).toBe(true);
    });

    it("should list XML files (total file count > 1)", () => {
      expect(storage.listFiles("*.xml").length).toBeGreaterThan(1);
    });

    it("the low-level legacy find cursor matches listFiles()", () => {
      // CascFindFirstFile / CascFindNextFile / CascFindClose are a single
      // cursor per storage and only exist on the binding. Reopening the same
      // connection reuses the cache downloaded by beforeAll.
      const binding = new CascStorageBinding();
      expect(binding.CascOpenOnlineStorage(TEST_ONLINE_STORAGE, 0)).toBe(true);
      try {
        let fileCount = 0;
        if (binding.CascFindFirstFile("*.xml")) {
          fileCount++;
          while (binding.CascFindNextFile()) fileCount++;
          expect(binding.CascFindClose()).toBe(true);
        }
        expect(fileCount).toBe(storage.listFiles("*.xml").length);
      } finally {
        binding.CascCloseStorage();
      }
    });

    it("should read DataBuildId.txt and content should start with 'B'", () => {
      const fileName = "mods/core.stormmod/base.stormdata/DataBuildId.txt";
      expect(storage.hasFile(fileName)).toBe(true);

      const file = storage.openFile(fileName);
      const content = file.readAll();
      const contentStr = content.toString("utf8");

      expect(contentStr.startsWith("B")).toBe(true);

      file.close();
    });

    it("should get file info for DataBuildId.txt", () => {
      const fileName = "mods/core.stormmod/base.stormdata/DataBuildId.txt";
      const info = storage.getFileInfo(fileName);

      expect(info).not.toBeNull();
      expect(info).toHaveProperty("name");
      expect(info).toHaveProperty("size");
      expect(typeof info?.size).toBe("number");
      expect(info?.size).toBeGreaterThan(0);
    });

    it("should verify file does not exist for invalid path", () => {
      const invalidFileName = "non/existent/file.txt";
      const exists = storage.hasFile(invalidFileName);

      expect(exists).toBe(false);
    });

    it("should throw when opening non-existent file", () => {
      expect(() => {
        storage.openFile("non/existent/file.txt");
      }).toThrow();
    });

    it("should read file in chunks", () => {
      const fileName = "mods/core.stormmod/base.stormdata/DataBuildId.txt";
      const file = storage.openFile(fileName);

      const chunk1 = file.read(5);
      const chunk2 = file.read(5);

      expect(Buffer.isBuffer(chunk1)).toBe(true);
      expect(Buffer.isBuffer(chunk2)).toBe(true);
      expect(chunk1.length).toBeLessThanOrEqual(5);
      expect(chunk2.length).toBeLessThanOrEqual(5);

      file.close();
    });

    it("should handle file positioning", () => {
      const fileName = "mods/core.stormmod/base.stormdata/DataBuildId.txt";
      const file = storage.openFile(fileName);
      const size = file.getSize();

      expect(size).toBeGreaterThan(0);

      // Set position to middle of file
      const midPos = Math.floor(size / 2);
      file.setPosition(midPos);
      const currentPos = file.getPosition();

      expect(currentPos).toBe(midPos);

      file.close();
    });

    it("should list multiple file types", () => {
      const patterns = ["*.xml", "*.txt"];
      const results: { [key: string]: number } = {};

      for (const pattern of patterns) {
        results[pattern] = storage.listFiles(pattern).length;
      }

      // Expect at least some files for each pattern
      expect(results["*.xml"]).toBeGreaterThan(0);
      expect(results["*.txt"]).toBeGreaterThan(0);
    });

    it("should verify file size matches between getFileInfo and file.getSize", () => {
      const fileName = "mods/core.stormmod/base.stormdata/DataBuildId.txt";
      const info = storage.getFileInfo(fileName);
      const file = storage.openFile(fileName);
      const fileSize = file.getSize();

      expect(info?.size).toBe(fileSize);

      file.close();
    });

    it("should handle multiple sequential file operations", () => {
      const fileName = "mods/core.stormmod/base.stormdata/DataBuildId.txt";

      // First operation
      const file1 = storage.openFile(fileName);
      const content1 = file1.readAll();
      file1.close();

      // Second operation
      const file2 = storage.openFile(fileName);
      const content2 = file2.readAll();
      file2.close();

      // Both should read the same content
      expect(content1.equals(content2)).toBe(true);
    });

    it("opens by CKey from a 16-byte Buffer and rejects other name types", () => {
      const fileName = "mods/core.stormmod/base.stormdata/DataBuildId.txt";
      const entry = storage.listFiles(/DataBuildId\.txt$/i)
        .find(e => e.fileName.replace(/\\/g, "/").toLowerCase() === fileName.toLowerCase());
      expect(entry).toBeDefined();

      const expected = storage.readFile(fileName);
      const byKey = storage.openFile(entry!.ckey, { flags: CASC_OPEN_BY_CKEY });
      try {
        expect(byKey.readAll().equals(expected)).toBe(true);
      } finally {
        byKey.close();
      }

      // A string or a short Buffer must not be read as a 16-byte key.
      expect(() => storage.openFile(fileName, { flags: CASC_OPEN_BY_CKEY })).toThrow(/16-byte Buffer/);
      expect(() => storage.openFile(Buffer.alloc(4), { flags: CASC_OPEN_BY_EKEY })).toThrow(/16-byte Buffer/);
      expect(() => storage.openFile(fileName, { flags: CASC_OPEN_BY_FILEID })).toThrow(/FileDataId number/);
      expect(() => storage.openFile(entry!.ckey)).toThrow(/Expected filename/);
    });

    it("rejects non-number key names for encryption keys", () => {
      const binding = storage as unknown as { binding: { CascAddStringEncryptionKey(a: unknown, b: unknown): boolean; CascAddEncryptionKey(a: unknown, b: unknown): boolean } };
      expect(() => binding.binding.CascAddStringEncryptionKey("x", "00".repeat(16))).toThrow(/keyName \(number\)/);
      expect(() => binding.binding.CascAddStringEncryptionKey(1, 5)).toThrow(/keyName \(number\)/);
      expect(() => binding.binding.CascAddEncryptionKey("x", Buffer.alloc(16))).toThrow(/keyName \(number\)/);
    });
  });

  describe("Storage.open", () => {
    it("should throw CascError when opening non-existent storage", () => {
      expect(() => Storage.open("/non/existent/path")).toThrow(CascError);
    });
  });

  describe("Module exports", () => {
    it("should export Storage", () => {
      expect(Storage).toBeDefined();
      expect(typeof Storage).toBe("function");
    });

    it("should export File", () => {
      expect(File).toBeDefined();
      expect(typeof File).toBe("function");
    });
  });

  describe("Helpers", () => {
    let helperStorage: Storage;
    const dataBuildId = "mods/core.stormmod/base.stormdata/DataBuildId.txt";
    const HELPERS_TEMP_DIR = os.tmpdir() + "/CASCLIB_TESTS_helpers_hero";
    const HELPERS_CONN = `${HELPERS_TEMP_DIR}*hero*us`;

    beforeAll(() => {
      helperStorage = Storage.openOnline(HELPERS_CONN);
    });

    afterAll(() => {
      if (helperStorage) {
        try { helperStorage.close(); } catch { /* ignore */ }
        if (fs.existsSync(HELPERS_TEMP_DIR)) {
          try { fs.rmSync(HELPERS_TEMP_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
        }
      }
    });

    describe("Storage.hasFile", () => {
      it("returns true for an existing file", () => {
        expect(helperStorage.hasFile(dataBuildId)).toBe(true);
      });

      it("returns false for missing file", () => {
        expect(helperStorage.hasFile("does/not/exist.xyz")).toBe(false);
      });
    });

    describe("Storage.readFile / readFileAsync", () => {
      it("readFile returns non-empty Buffer", () => {
        const buf = helperStorage.readFile(dataBuildId);
        expect(Buffer.isBuffer(buf)).toBe(true);
        expect(buf.length).toBeGreaterThan(0);
      });

      it("readFile with an encoding decodes the same bytes as readFile", () => {
        const buf = helperStorage.readFile(dataBuildId);
        const str = helperStorage.readFile(dataBuildId, "utf-8");
        expect(str).toBe(buf.toString("utf-8"));
        expect(str.startsWith("B")).toBe(true);
        expect(helperStorage.readFile(dataBuildId, { encoding: "utf-8" })).toBe(str);
      });

      it("readFileAsync with an encoding matches the sync variant", async () => {
        const sync = helperStorage.readFile(dataBuildId, "utf-8");
        await expect(helperStorage.readFileAsync(dataBuildId, "utf-8")).resolves.toBe(sync);
      });

    });

    describe("Storage.getFileSize", () => {
      it("matches the size reported by getFileInfo", () => {
        const size = helperStorage.getFileSize(dataBuildId);
        expect(size).toBeGreaterThan(0);
        expect(size).toBe(helperStorage.getFileInfo(dataBuildId)?.size);
      });

      it("throws CascError for missing files", () => {
        expect(() => helperStorage.getFileSize("does/not/exist.xyz")).toThrow(CascError);
      });
    });

    describe("Storage.getProductInfo", () => {
      it("returns the product code name and build number", () => {
        const info = helperStorage.getProductInfo();
        expect(info.codeName).toBe("hero");
        expect(info.buildNumber).toBeGreaterThan(0);
      });
    });

    describe("Storage.listFiles(RegExp)", () => {
      it("returns only entries whose fileName matches the regex", () => {
        // CASC find data normalizes file names to lowercase
        const pattern = /databuildid\.txt$/i;
        const matches = helperStorage.listFiles(pattern);
        expect(matches.length).toBeGreaterThan(0);
        expect(matches.every(f => pattern.test(f.fileName))).toBe(true);
        expect(matches.length).toBe(
          helperStorage.listFiles("*DataBuildId.txt").length
        );
      });

      it("returns an empty array when nothing matches", () => {
        expect(helperStorage.listFiles(/^no-such-file-anywhere$/)).toEqual([]);
      });
    });

    describe("Storage.extractFiles / extractFilesAsync", () => {
      it("extracts files matching a regex, preserving directory structure", () => {
        const outDir = path.join(os.tmpdir(), `casclib_extractFiles_${Date.now()}`);
        try {
          const { extracted, failed } = helperStorage.extractFiles(outDir, /databuildid\.txt$/i);
          expect(extracted.length).toBeGreaterThan(0);
          expect(failed).toEqual([]);
          for (const name of extracted) {
            const onDisk = path.join(outDir, ...name.split(/[\\/]+/));
            expect(fs.existsSync(onDisk)).toBe(true);
          }
        } finally {
          fs.rmSync(outDir, { recursive: true, force: true });
        }
      });

      it("accepts a CASC mask string and matches the sync regex variant", async () => {
        const outDir = path.join(os.tmpdir(), `casclib_extractFilesAsync_${Date.now()}`);
        try {
          const result = await helperStorage.extractFilesAsync(outDir, "*DataBuildId.txt");
          expect(result.extracted.length).toBeGreaterThan(0);
          expect(result.failed).toEqual([]);
          const onDisk = path.join(outDir, ...result.extracted[0].split(/[\\/]+/));
          expect(fs.existsSync(onDisk)).toBe(true);
        } finally {
          fs.rmSync(outDir, { recursive: true, force: true });
        }
      });
    });

    describe("Storage.extractFile", () => {
      it("writes contents to disk and returns byte count", () => {
        const out = path.join(os.tmpdir(), `casclib_extractFile_${Date.now()}.bin`);
        try {
          const written = helperStorage.extractFile(dataBuildId, out);
          const stat = fs.statSync(out);
          expect(written).toBe(stat.size);
          expect(written).toBeGreaterThan(0);
        } finally {
          if (fs.existsSync(out)) fs.unlinkSync(out);
        }
      });
    });

    describe("Storage.listFiles / files", () => {
      it("listFiles returns an array of CascFindData entries", () => {
        const entries = helperStorage.listFiles("*.xml");
        expect(Array.isArray(entries)).toBe(true);
        expect(entries.length).toBeGreaterThan(0);
        expect(entries[0]).toHaveProperty("fileName");
        expect(entries[0]).toHaveProperty("fileSize");
      });

      it("files() visits the same entries as listFiles, each exactly once", () => {
        const seen: string[] = [];
        for (const e of helperStorage.files("*.txt")) seen.push(e.fileName);
        const names = helperStorage.listFiles("*.txt").map(e => e.fileName);
        expect(seen.slice().sort()).toEqual(names.slice().sort());
      });
    });

    describe("Storage.getTotalFileCount", () => {
      it("returns a positive integer", () => {
        const total = helperStorage.getTotalFileCount();
        expect(Number.isInteger(total)).toBe(true);
        expect(total).toBeGreaterThan(0);
      });
    });

    describe("File positioning (64-bit) and info", () => {
      it("getSize / setPosition / getPosition with move methods", () => {
        // Query getFileInfo before opening: while another handle to the same
        // file is open (after its getSize), the native 32-bit
        // CascGetFileSize inside getFileInfo reports CASC_INVALID_SIZE.
        const expected = helperStorage.getFileInfo(dataBuildId)?.size;
        using file = helperStorage.openFile(dataBuildId);
        const size = file.getSize();
        expect(size).toBe(expected);

        expect(file.getPosition()).toBe(0);
        expect(file.setPosition(2)).toBe(2);
        expect(file.getPosition()).toBe(2);
        expect(file.setPosition(1, FILE_CURRENT)).toBe(3);
        expect(file.setPosition(0, FILE_END)).toBe(size);
        expect(file.getPosition()).toBe(size);
        expect(file.read(16).length).toBe(0);
      });

      it("getFileInfo(FullInfo) reports the content size", () => {
        using file = helperStorage.openFile(dataBuildId);
        const info = file.getFileInfo(CascFileInfoClass.FullInfo);
        expect(info).toBeDefined();
        expect(info.contentSize).toBe(file.getSize());
      });
    });

    describe("Encryption keys", () => {
      it("addEncryptionKey and findEncryptionKey round-trip", () => {
        const keyName = 0x1122334455;
        const key = Buffer.from("00112233445566778899AABBCCDDEEFF", "hex");
        expect(helperStorage.addEncryptionKey(keyName, key)).toBe(true);
        const found = helperStorage.findEncryptionKey(keyName);
        expect(found).not.toBeNull();
        expect(found!.equals(key)).toBe(true);
      });

      it("addEncryptionKey rejects a key buffer shorter than 16 bytes", () => {
        expect(() => helperStorage.addEncryptionKey(0x99887766, Buffer.alloc(4))).toThrow();
      });

      it("addStringEncryptionKey registers a hex-string key", () => {
        expect(
          helperStorage.addStringEncryptionKey(0x66778899, "FFEEDDCCBBAA99887766554433221100")
        ).toBe(true);
        expect(helperStorage.findEncryptionKey(0x66778899)?.length).toBe(16);
      });

      it("importKeysFromString imports a key list", () => {
        const keyList = "00000000deadbeef 000102030405060708090A0B0C0D0E0F\n";
        expect(helperStorage.importKeysFromString(keyList)).toBe(true);
        const found = helperStorage.findEncryptionKey(0xdeadbeef);
        expect(found!.equals(Buffer.from("000102030405060708090A0B0C0D0E0F", "hex"))).toBe(true);
      });

      it("importKeysFromFile imports a key file", () => {
        const keyFile = path.join(os.tmpdir(), `casclib_keys_${Date.now()}.txt`);
        fs.writeFileSync(keyFile, "00000000cafebabe 0F0E0D0C0B0A09080706050403020100\n");
        try {
          expect(helperStorage.importKeysFromFile(keyFile)).toBe(true);
          expect(helperStorage.findEncryptionKey(0xcafebabe)?.length).toBe(16);
        } finally {
          fs.unlinkSync(keyFile);
        }
      });

      it("findEncryptionKey returns null for an unknown key", () => {
        expect(helperStorage.findEncryptionKey(0x424242424242)).toBeNull();
      });

      it("getNotFoundEncryptionKey returns a number or null", () => {
        const value = helperStorage.getNotFoundEncryptionKey();
        expect(value === null || typeof value === "number").toBe(true);
      });
    });

    describe("try/finally and using", () => {
      const WS_TEMP_DIR = os.tmpdir() + "/CASCLIB_TESTS_withStorage_hero";
      const WS_CONN = `${WS_TEMP_DIR}*hero*us`;

      afterAll(() => {
        if (fs.existsSync(WS_TEMP_DIR)) {
          try { fs.rmSync(WS_TEMP_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
        }
      });

      it("try/finally closes the storage after use", () => {
        const s = Storage.openOnline(WS_CONN);
        try {
          expect(s.hasFile(dataBuildId)).toBe(true);
        } finally {
          s.close();
        }
        expect(s.isOpen).toBe(false);
      });

      it("using closes the storage even when the block throws", () => {
        const sentinel = new Error("boom");
        let captured: Storage | undefined;
        expect(() => {
          using s = Storage.openOnline(WS_CONN);
          captured = s;
          throw sentinel;
        }).toThrow(sentinel);
        expect(captured!.isOpen).toBe(false);
      });

      it("using tolerates an explicit close() inside the block", () => {
        expect(() => {
          using s = Storage.openOnline(WS_CONN);
          expect(s.close()).toBe(true);
        }).not.toThrow();
      });
    });

    describe("Symbol.dispose", () => {
      it("is natively defined on the global Symbol", () => {
        expect(typeof Symbol.dispose).toBe("symbol");
      });

      it("Storage[Symbol.dispose] closes the storage", () => {
        const tmp = os.tmpdir() + "/CASCLIB_TESTS_dispose_hero";
        const conn = `${tmp}*hero*us`;
        const s = Storage.openOnline(conn);
        try {
          expect(s.hasFile(dataBuildId)).toBe(true);
          s[Symbol.dispose]();
          expect(s.isOpen).toBe(false);
          expect(() => s.hasFile("anything")).toThrow(/not open/i);
        } finally {
          s.close();
          if (fs.existsSync(tmp)) {
            try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
          }
        }
      });

      it("File[Symbol.dispose] closes the file", () => {
        const f = helperStorage.openFile(dataBuildId);
        expect(f.readAll().length).toBeGreaterThan(0);
        f[Symbol.dispose]();
        expect(f.close()).toBe(false);
      });
    });

    describe("Modern API (factories, async, iterators, CascError)", () => {
      const MODERN_TEMP_DIR = os.tmpdir() + "/CASCLIB_TESTS_modern_hero";
      const MODERN_CONN = `${MODERN_TEMP_DIR}*hero*us`;

      afterAll(() => {
        if (fs.existsSync(MODERN_TEMP_DIR)) {
          try { fs.rmSync(MODERN_TEMP_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
        }
      });

      it("Storage.openOnlineAsync factory opens without blocking and reads async", async () => {
        const s = await Storage.openOnlineAsync(MODERN_CONN);
        try {
          expect(s.isOpen).toBe(true);
          const buf = await s.readFileAsync(dataBuildId);
          expect(Buffer.isBuffer(buf)).toBe(true);
          expect(buf.toString("utf-8").startsWith("B")).toBe(true);
        } finally {
          s.close();
        }
        expect(s.isOpen).toBe(false);
      }, 300_000); // opening an online storage downloads manifests from the CDN

      it("Storage.openOnline factory returns an opened storage", () => {
        // Reuses the cache populated by the async factory test above
        const s = Storage.openOnline(MODERN_CONN);
        try {
          expect(s.isOpen).toBe(true);
          expect(s.hasFile(dataBuildId)).toBe(true);
        } finally {
          s.close();
        }
        expect(s.isOpen).toBe(false);
      });

      it("File.readAllAsync matches sync readAll", async () => {
        const sync = helperStorage.readFile(dataBuildId);
        const file = helperStorage.openFile(dataBuildId);
        try {
          const async = await file.readAllAsync();
          expect(async.equals(sync)).toBe(true);
        } finally {
          file.close();
        }
      });

      it("files() generator lazily iterates and supports early break", () => {
        const seen: string[] = [];
        for (const entry of helperStorage.files("*.xml")) {
          seen.push(entry.fileName);
          if (seen.length >= 3) break;
        }
        expect(seen.length).toBe(3);
        // The find handle must have been released — a fresh full scan still works
        expect(helperStorage.listFiles("*.xml").length).toBeGreaterThanOrEqual(3);
      });

      it("files() iterations nest: each has its own native find handle", () => {
        // Before Storage.findFiles existed, every search shared one handle on
        // the storage, so the inner loop's close silently ended the outer one.
        const outer = helperStorage.listFiles("*.xml").slice(0, 3).length;
        let outerSeen = 0;
        let innerTotal = 0;
        for (const _ of helperStorage.files("*.xml")) {
          outerSeen++;
          for (const __ of helperStorage.files("*DataBuildId.txt")) innerTotal++;
          if (outerSeen >= 3) break;
        }
        expect(outerSeen).toBe(outer);
        expect(innerTotal).toBeGreaterThanOrEqual(outer);
      });

      it("sync open failure throws CascError with code and codeName", () => {
        try {
          Storage.open("/non/existent/casc/storage");
          expect.unreachable("expected open() to throw");
        } catch (err) {
          expect(err).toBeInstanceOf(CascError);
          expect(typeof (err as CascError).code).toBe("number");
          expect((err as CascError).code).toBeGreaterThan(0);
          expect(typeof (err as CascError).codeName).toBe("string");
        }
      });

      it("async open failure rejects with CascError", async () => {
        await expect(Storage.openAsync("/non/existent/casc/storage")).rejects.toBeInstanceOf(CascError);
      });
    });
  });
});
