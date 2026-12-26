/**
 * Storage module tests through its real interface, backed by the in-memory
 * CascStorage adapter (test/fake-storage.ts). Offline and fast; the
 * *.online-storage tests cover the native adapter against the CDN.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { CascError, CascStorageInfoClass } from "../lib";
import { FakeCascStorage, fakeStorage } from "./fake-storage";

const TEST_DIR = path.join(os.tmpdir(), `CASCLIB_TESTS_fake_${process.pid}`);

beforeAll(() => {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEST_DIR, { recursive: true });
});

afterAll(() => {
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
});

const FILES = {
  "buildid.txt": "93571",
  "data/config.json": '{"name":"hero","build":93571}',
  "data/units.xml": "<units/>",
  "mods/core.xml": "<core/>",
};

describe("Storage over the in-memory adapter", () => {
  it("reads files as Buffer, string and JSON (sync and async)", async () => {
    const { storage } = await fakeStorage(FILES);
    expect(storage.readFile("buildid.txt").toString()).toBe("93571");
    expect(storage.readFile("buildid.txt", "utf-8")).toBe("93571");
    expect(JSON.parse(storage.readFile("data/config.json", "utf-8")).build).toBe(93571);
    expect((await storage.readFileAsync("data/units.xml")).toString()).toBe("<units/>");
    expect(await storage.readFileAsync("mods/core.xml", "utf-8")).toBe("<core/>");
    expect(storage.getFileSize("buildid.txt")).toBe(5);
    expect(storage.hasFile("buildid.txt")).toBe(true);
    expect(storage.hasFile("nope")).toBe(false);
  });

  it("readFile returns a Buffer without an encoding and a string with one", async () => {
    const { storage } = await fakeStorage(FILES);
    const buf = storage.readFile("buildid.txt");
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(Buffer.isBuffer(storage.readFile("buildid.txt", { flags: 0 }))).toBe(true);
    // Encoding as a string or inside the options object: same result.
    expect(storage.readFile("buildid.txt", "hex")).toBe(buf.toString("hex"));
    expect(storage.readFile("buildid.txt", { encoding: "hex" })).toBe(buf.toString("hex"));
    expect(storage.readFile("buildid.txt", { flags: 0, encoding: "base64" })).toBe(buf.toString("base64"));
  });

  it("readFileAsync honours the encoding like readFile", async () => {
    const { storage } = await fakeStorage(FILES);
    const buf = await storage.readFileAsync("data/units.xml");
    expect(Buffer.isBuffer(buf)).toBe(true);
    await expect(storage.readFileAsync("data/units.xml", "utf-8")).resolves.toBe("<units/>");
    await expect(storage.readFileAsync("data/units.xml", { encoding: "hex" })).resolves.toBe(buf.toString("hex"));
    await expect(storage.readFileAsync("missing.txt", "utf-8")).rejects.toBeInstanceOf(CascError);
  });

  it("translates native-shaped failures into CascError", async () => {
    const { storage } = await fakeStorage(FILES);
    expect(() => storage.readFile("missing.txt")).toThrow(CascError);
    try {
      storage.openFile("missing.txt");
    } catch (e) {
      expect((e as CascError).codeName).toBe("ERROR_FILE_NOT_FOUND");
    }
  });

  it("files() / listFiles() honour the mask and default to '*'", async () => {
    const { storage } = await fakeStorage(FILES);
    const names = (pattern?: string | RegExp) => storage.listFiles(pattern).map(f => f.fileName);
    expect(names()).toEqual(Object.keys(FILES));
    expect(names("*.xml")).toEqual(["data/units.xml", "mods/core.xml"]);
    expect([...storage].map(f => f.fileName)).toEqual(Object.keys(FILES));
    expect([...storage.files("*.xml")]).toEqual(storage.listFiles("*.xml"));
    expect(storage.listFiles("*.none")).toEqual([]);
  });

  it("files() / listFiles() filter by RegExp against fileName", async () => {
    const { storage, binding } = await fakeStorage(FILES);
    expect(storage.listFiles(/\.json$/).map(f => f.fileName)).toEqual(["data/config.json"]);
    expect([...storage.files(/^data\//)].map(f => f.fileName)).toEqual(["data/config.json", "data/units.xml"]);
    expect(storage.listFiles(/\.XML$/i).map(f => f.fileName)).toEqual(["data/units.xml", "mods/core.xml"]);
    expect(storage.listFiles(/^no-such-file$/)).toEqual([]);
    expect(binding.openFinds).toBe(0);
  });

  it("a global RegExp matches every entry and can be reused", async () => {
    // RegExp.test() on a /g regex advances lastIndex; consecutive names (and a
    // second listing with the same regex) must not be skipped because of it.
    const { storage } = await fakeStorage(FILES);
    const re = /xml/g;
    const first = storage.listFiles(re).map(f => f.fileName);
    const second = [...storage.files(re)].map(f => f.fileName);
    expect(first).toEqual(["data/units.xml", "mods/core.xml"]);
    expect(second).toEqual(first);
    expect(re.lastIndex).toBe(0);
  });

  it("files() iterations nest without cutting each other short", async () => {
    const { storage, binding } = await fakeStorage(FILES);
    const pairs: string[] = [];
    for (const a of storage.files("data/*")) {
      for (const b of storage.files("*.xml")) {
        pairs.push(`${a.fileName}|${b.fileName}`);
      }
    }
    expect(pairs).toHaveLength(2 * 2);
    expect(binding.openFinds).toBe(0);
  });

  it("files() closes its find on early break", async () => {
    const { storage, binding } = await fakeStorage(FILES);
    for (const _ of storage.files()) break;
    expect(binding.openFinds).toBe(0);
  });

  it("files() stops early on break after N entries", async () => {
    const { storage, binding } = await fakeStorage(FILES);
    const seen: string[] = [];
    for (const e of storage.files("*")) {
      seen.push(e.fileName);
      if (seen.length >= 2) break;
    }
    expect(seen).toHaveLength(2);
    expect(binding.openFinds).toBe(0);
  });

  it("files() closes its find when the consumer throws", async () => {
    const { storage, binding } = await fakeStorage(FILES);
    expect(() => {
      for (const _ of storage.files()) throw new Error("consumer failed");
    }).toThrow("consumer failed");
    expect(binding.openFinds).toBe(0);
  });

  it("the legacy single cursor still works on the binding", async () => {
    const { binding } = await fakeStorage(FILES);
    const first = binding.CascFindFirstFile("*.xml");
    expect(first?.fileName).toBe("data/units.xml");
    expect(binding.CascFindNextFile()?.fileName).toBe("mods/core.xml");
    expect(binding.CascFindNextFile()).toBeNull();
    expect(binding.CascFindClose()).toBe(true);
  });

  it("getTotalFileCount / getProductInfo read the right info classes", async () => {
    const binding = new FakeCascStorage({}, { info: { fileCount: 42, codeName: "hero", buildNumber: 7 } });
    const seen: number[] = [];
    const original = binding.CascGetStorageInfo.bind(binding);
    binding.CascGetStorageInfo = (cls: number) => (seen.push(cls), original(cls));
    const { Storage } = await import("../lib/storage.js");
    binding.CascOpenStorage();
    const storage = new Storage(binding);
    expect(storage.getTotalFileCount()).toBe(42);
    expect(storage.getProductInfo()).toEqual({ codeName: "hero", buildNumber: 7 });
    expect(seen).toEqual([CascStorageInfoClass.TotalFileCount, CascStorageInfoClass.Product]);
  });

  it("getTotalFileCount / getProductInfo fall back when info is missing", async () => {
    const { storage } = await fakeStorage({});
    expect(storage.getTotalFileCount()).toBe(0);
    expect(storage.getProductInfo()).toEqual({ codeName: "", buildNumber: 0 });
  });

  it("isOpen is true from creation and close() returns false the second time", async () => {
    const { storage } = await fakeStorage(FILES);
    expect(storage.isOpen).toBe(true);
    expect(storage.close()).toBe(true);
    expect(storage.isOpen).toBe(false);
    expect(storage.close()).toBe(false);
    expect(storage.isOpen).toBe(false);
  });

  it("a closed storage rejects further calls", async () => {
    const { storage } = await fakeStorage(FILES);
    storage.close();
    expect(() => storage.hasFile("buildid.txt")).toThrow(/not open/);
    expect(() => storage.readFile("buildid.txt")).toThrow(/not open/);
    expect(() => storage.listFiles()).toThrow(/not open/);
  });

  it("Symbol.dispose closes", async () => {
    const { storage } = await fakeStorage(FILES);
    storage[Symbol.dispose]();
    expect(storage.isOpen).toBe(false);
    expect(storage.close()).toBe(false);
  });

  it("using closes the storage at the end of the block, even on throw", async () => {
    const { storage: a } = await fakeStorage(FILES);
    {
      using s = a;
      expect(s.hasFile("buildid.txt")).toBe(true);
    }
    expect(a.isOpen).toBe(false);

    const { storage: b } = await fakeStorage(FILES);
    expect(() => {
      using s = b;
      s.hasFile("buildid.txt");
      throw new Error("boom");
    }).toThrow("boom");
    expect(b.isOpen).toBe(false);

    // An explicit close() inside the block is fine: dispose then sees it closed.
    const { storage: c } = await fakeStorage(FILES);
    expect(() => {
      using s = c;
      s.close();
    }).not.toThrow();
    expect(c.isOpen).toBe(false);
  });
});

describe("Storage.extractFiles over the in-memory adapter", () => {
  const UNSAFE = {
    "../../evil.txt": "x",
    "..\\evil2.txt": "x",
    "sub/dir/ok.txt": "ok",
    "plain.txt": "plain",
    "broken.txt": "never",
  };

  for (const mode of ["sync", "async"] as const) {
    it(`${mode}: writes safe entries, rejects escapes and unreadable files`, async () => {
      const { storage } = await fakeStorage(UNSAFE, { unreadable: ["broken.txt"] });
      const outDir = path.join(TEST_DIR, `extract-${mode}`);
      const result = mode === "sync"
        ? storage.extractFiles(outDir)
        : await storage.extractFilesAsync(outDir);

      expect(result.extracted).toEqual(["sub/dir/ok.txt", "plain.txt"]);
      expect(result.failed.sort()).toEqual(["../../evil.txt", "..\\evil2.txt", "broken.txt"].sort());
      expect(fs.readFileSync(path.join(outDir, "sub", "dir", "ok.txt"), "utf8")).toBe("ok");
      expect(fs.existsSync(path.join(TEST_DIR, "evil.txt"))).toBe(false);
      expect(fs.existsSync(path.join(outDir, "broken.txt"))).toBe(false);
    });

    it(`${mode}: accepts a mask or a RegExp`, async () => {
      const { storage } = await fakeStorage(FILES);
      const outDir = path.join(TEST_DIR, `extract-pattern-${mode}`);
      const byMask = mode === "sync"
        ? storage.extractFiles(outDir, "*.xml")
        : await storage.extractFilesAsync(outDir, "*.xml");
      const byRegExp = mode === "sync"
        ? storage.extractFiles(outDir, /\.json$/)
        : await storage.extractFilesAsync(outDir, /\.json$/);
      expect(byMask.extracted).toEqual(["data/units.xml", "mods/core.xml"]);
      expect(byRegExp.extracted).toEqual(["data/config.json"]);
    });
  }

  // Drive-relative Windows paths ("D:evil.txt") pass the segment filter but
  // resolve outside outputDir under drive semantics; the resolved-path check
  // in safeDestination() catches them.
  (process.platform === "win32" ? it : it.skip)("rejects a Windows drive-relative escape", async () => {
    const { storage } = await fakeStorage({ "D:evil.txt": "x" });
    const result = storage.extractFiles(path.join(TEST_DIR, "extract-drive"));
    expect(result).toEqual({ extracted: [], failed: ["D:evil.txt"] });
  });
});
