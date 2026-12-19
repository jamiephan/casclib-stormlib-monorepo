import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Storage, File, CascError } from "../lib";
import * as fs from "fs";
import * as os from "os";

const TEMP_DIR = os.tmpdir() + "/CASCLIB_TESTS_rtro";

describe("CascLib - Blizzard Arcade Collection Retail (rtro)", () => {
  describe("Online Storage", () => {
    let storage: Storage;

    const TEST_ONLINE_STORAGE = `${TEMP_DIR}*rtro*us`;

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

    it("should list EXE files (total file count >= 1)", () => {
      const fileCount = storage.listFiles("*.exe").length;

      expect(fileCount).toBeGreaterThanOrEqual(1);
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

    it("should find at least one EXE file and retrieve its info", () => {
      const [first] = storage.files("*.exe");
      expect(first).toBeDefined();

      const info = storage.getFileInfo(first.fileName);
      expect(info).not.toBeNull();
      expect(info).toHaveProperty("name");
      expect(info).toHaveProperty("size");
      expect(typeof info?.size).toBe("number");
      expect(info?.size).toBeGreaterThan(0);
    });

    // The online storage was already fully downloaded into TEMP_DIR by the
    // beforeAll above, so TEMP_DIR itself is now a complete, valid local CASC
    // storage directory. Reopening it directly (no CDN params) exercises the
    // success paths of Storage.open()/openAsync()/openEx() without any extra network
    // access — those paths are otherwise only reachable with real CASC data.
    describe("reopening the downloaded cache as a local storage", () => {
      it("Storage.open() succeeds for a real local storage", () => {
        const local = Storage.open(TEMP_DIR);
        expect(local.isOpen).toBe(true);
        local.close();
      });

      it("Storage.openAsync() succeeds for a real local storage", async () => {
        const local = await Storage.openAsync(TEMP_DIR);
        expect(local.isOpen).toBe(true);
        local.close();
      });

      it("Storage.openEx() succeeds for a real local storage", () => {
        const local = Storage.openEx(TEMP_DIR);
        expect(local.isOpen).toBe(true);
        local.close();
      });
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
});
