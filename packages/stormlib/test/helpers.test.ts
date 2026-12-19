import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import {
  Archive,
  StormError,
  SFileInfoClass,
  MPQArchive,
  FileInfo,
  MPQ_COMPRESSION_BZIP2,
  MPQ_FILE_COMPRESS,
  MPQ_OPEN_READ_ONLY,
  MPQ_CREATE_LISTFILE,
  MPQ_CREATE_ATTRIBUTES,
  MPQ_ATTRIBUTE_CRC32,
  MPQ_ATTRIBUTE_ALL
} from "../lib";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

const BASE_DIR = path.join(os.tmpdir(), "STORMLIB_TEST", "helpers");

const getTestDir = (testName: string): string => path.join(BASE_DIR, testName);

const ensureDir = (dir: string): void => {
  fs.mkdirSync(dir, { recursive: true });
};

const createTestFile = (filePath: string, content: string): void => {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, content);
};

// Creates an archive on disk containing the given files, then closes it.
const buildArchive = (testName: string, files: Record<string, string>): string => {
  const testDir = getTestDir(testName);
  ensureDir(testDir);
  const archivePath = path.join(testDir, "test.mpq");
  const archive = Archive.create(archivePath, { maxFileCount: 100 });
  for (const [name, content] of Object.entries(files)) {
    const src = path.join(testDir, `src_${name.replace(/[\\/]/g, "_")}`);
    createTestFile(src, content);
    archive.addFile(src, name);
  }
  archive.close();
  return archivePath;
};

// An Archive over an in-memory stand-in for the native binding: only the
// methods a test needs are provided, so the wrapper logic runs offline.
const fakeArchive = (binding: Partial<MPQArchive>): Archive =>
  new Archive(binding as MPQArchive);

beforeAll(() => {
  fs.rmSync(BASE_DIR, { recursive: true, force: true });
  ensureDir(BASE_DIR);
});

afterAll(() => {
  fs.rmSync(BASE_DIR, { recursive: true, force: true });
});

describe("Archive.writeFile() with a Buffer", () => {
  it("round-trips binary data without a temp file on disk", () => {
    const testDir = getTestDir("add-buffer");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const data = Buffer.from([0x00, 0x01, 0xfe, 0xff, 0x42, 0x00, 0x99]);
      expect(archive.writeFile("data/blob.bin", data)).toBe(true);
      expect(archive.hasFile("data/blob.bin")).toBe(true);
      expect(archive.readFile("data/blob.bin").equals(data)).toBe(true);
    } finally {
      archive.close();
    }
  });

  it("persists across close and reopen", () => {
    const testDir = getTestDir("add-buffer-reopen");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const data = Buffer.from("persisted content", "utf-8");

    const writer = Archive.create(archivePath);
    writer.writeFile("file.txt", data);
    writer.close();

    const reader = Archive.open(archivePath);
    try {
      expect(reader.readFile("file.txt").equals(data)).toBe(true);
    } finally {
      reader.close();
    }
  });

  it("replaces an existing file by default", () => {
    const testDir = getTestDir("add-buffer-replace");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      archive.writeFile("file.txt", Buffer.from("first"));
      archive.writeFile("file.txt", Buffer.from("second"));
      expect(archive.readFile("file.txt", "utf-8")).toBe("second");
    } finally {
      archive.close();
    }
  });

  it("accepts an explicit compression method", () => {
    const testDir = getTestDir("add-buffer-compression");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const data = Buffer.from("bzip2-compressed content ".repeat(50), "utf-8");
      archive.writeFile("bz2.txt", data, {
        flags: MPQ_FILE_COMPRESS,
        compression: MPQ_COMPRESSION_BZIP2
      });
      expect(archive.readFile("bz2.txt").equals(data)).toBe(true);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.writeFile() with a string", () => {
  it("round-trips a utf-8 string", () => {
    const testDir = getTestDir("add-string");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const text = "Hello, MPQ! Ünïcödé ✓";
      expect(archive.writeFile("hello.txt", text)).toBe(true);
      expect(archive.readFile("hello.txt", "utf-8")).toBe(text);
    } finally {
      archive.close();
    }
  });

  it("honours a custom encoding", () => {
    const testDir = getTestDir("add-string-encoding");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const text = "utf16 content";
      archive.writeFile("utf16.txt", text, { encoding: "utf16le" });
      expect(archive.readFile("utf16.txt", "utf16le")).toBe(text);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.readFileAsync() with an encoding", () => {
  it("readFileAsync(name, 'utf-8') matches the sync variant", async () => {
    const archivePath = buildArchive("read-string-async", { "data.txt": "async string" });
    const archive = Archive.open(archivePath);
    try {
      await expect(archive.readFileAsync("data.txt", "utf-8")).resolves.toBe(
        archive.readFile("data.txt", "utf-8")
      );
    } finally {
      archive.close();
    }
  });

  it("readFileAsync rejects with StormError for missing files", async () => {
    const archivePath = buildArchive("read-string-async-missing", { "a.txt": "x" });
    const archive = Archive.open(archivePath);
    try {
      await expect(archive.readFileAsync("missing.txt", "utf-8")).rejects.toThrow(StormError);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.listFiles(RegExp)", () => {
  it("returns only entries whose name matches the regex", () => {
    const archivePath = buildArchive("find-matching", {
      "a.txt": "A",
      "b.txt": "B",
      "sub/c.txt": "C",
      "d.xml": "D"
    });
    const archive = Archive.open(archivePath);
    try {
      const pattern = /\.txt$/i;
      const matches = archive.listFiles(pattern);
      expect(matches.length).toBe(3);
      expect(matches.every(f => pattern.test(f.name))).toBe(true);
      expect(archive.listFiles(/^nothing-matches$/)).toEqual([]);
      expect([...archive.files(pattern)].map(f => f.name).sort())
        .toEqual(matches.map(f => f.name).sort());
    } finally {
      archive.close();
    }
  });

  it("returns an empty array when the archive has no files at all", () => {
    // Unlike a no-match regex on a populated archive, an empty archive makes
    // SFileFindFirstFile('*') itself return null, exercising files()' own
    // `?? []` fallback rather than just a predicate that never matches.
    const testDir = getTestDir("find-matching-empty");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      expect(archive.listFiles(/anything/)).toEqual([]);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.extractFiles() / extractFilesAsync()", () => {
  const files = {
    "a.txt": "Content A",
    "b.txt": "Content B",
    "sub/c.txt": "Content C"
  };

  it("extractFiles preserves directory structure and reports extracted names", () => {
    const archivePath = buildArchive("extract-files", files);
    const outDir = path.join(getTestDir("extract-files"), "out");
    const archive = Archive.open(archivePath);
    try {
      const { extracted, failed } = archive.extractFiles(outDir, "*.txt");
      expect(extracted.length).toBeGreaterThanOrEqual(3);
      expect(failed).toEqual([]);
      expect(fs.readFileSync(path.join(outDir, "a.txt"), "utf-8")).toBe("Content A");
      expect(fs.readFileSync(path.join(outDir, "b.txt"), "utf-8")).toBe("Content B");
      // Subfolder entries keep their directory structure
      expect(fs.readFileSync(path.join(outDir, "sub", "c.txt"), "utf-8")).toBe("Content C");
    } finally {
      archive.close();
    }
  });

  it("extractFiles accepts a RegExp pattern", () => {
    const archivePath = buildArchive("extract-files-regex", files);
    const outDir = path.join(getTestDir("extract-files-regex"), "out");
    const archive = Archive.open(archivePath);
    try {
      const { extracted, failed } = archive.extractFiles(outDir, /\.txt$/i);
      expect(extracted.length).toBe(3);
      expect(failed).toEqual([]);
      expect(fs.readFileSync(path.join(outDir, "a.txt"), "utf-8")).toBe("Content A");
    } finally {
      archive.close();
    }
  });

  it("extractFiles() on an archive with no matches returns empty extracted/failed arrays", () => {
    const testDir = getTestDir("extract-files-empty");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const { extracted, failed } = archive.extractFiles(path.join(testDir, "out"));
      expect(extracted).toEqual([]);
      expect(failed).toEqual([]);
    } finally {
      archive.close();
    }
  });

  it("extractFilesAsync accepts a RegExp and matches the sync variant", async () => {
    const archivePath = buildArchive("extract-files-async", files);
    const outDir = path.join(getTestDir("extract-files-async"), "out");
    const archive = Archive.open(archivePath);
    try {
      const { extracted, failed } = await archive.extractFilesAsync(outDir, /\.txt$/i);
      expect(extracted.length).toBe(3);
      expect(failed).toEqual([]);
      expect(fs.readFileSync(path.join(outDir, "a.txt"), "utf-8")).toBe("Content A");
      expect(fs.readFileSync(path.join(outDir, "sub", "c.txt"), "utf-8")).toBe("Content C");
    } finally {
      archive.close();
    }
  });

  it("extractFilesAsync() on an archive with no matches returns empty extracted/failed arrays", async () => {
    const testDir = getTestDir("extract-files-empty-async");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const { extracted, failed } = await archive.extractFilesAsync(path.join(testDir, "out"));
      expect(extracted).toEqual([]);
      expect(failed).toEqual([]);
    } finally {
      archive.close();
    }
  });

  it("rejects archive names that would escape the output directory", () => {
    // Archive names come from MPQ metadata and are untrusted (zip-slip)
    const testDir = getTestDir("extract-files-guard");
    ensureDir(testDir);
    const outDir = path.join(testDir, "out");
    const archive = Archive.create(path.join(testDir, "test.mpq"), { maxFileCount: 100 });
    try {
      expect(archive.writeFile("..\\evil.txt", "escape attempt")).toBe(true);
      expect(archive.writeFile("safe.txt", "fine")).toBe(true);
      const { extracted, failed } = archive.extractFiles(outDir, "*.txt");
      expect(failed).toContain("..\\evil.txt");
      expect(extracted).toContain("safe.txt");
      expect(fs.existsSync(path.join(outDir, "safe.txt"))).toBe(true);
      expect(fs.existsSync(path.join(testDir, "evil.txt"))).toBe(false);
    } finally {
      archive.close();
    }
  });

  it("extractFilesAsync rejects archive names that would escape the output directory", async () => {
    const testDir = getTestDir("extract-files-guard-async");
    ensureDir(testDir);
    const outDir = path.join(testDir, "out");
    const archive = Archive.create(path.join(testDir, "test.mpq"), { maxFileCount: 100 });
    try {
      expect(archive.writeFile("..\\evil.txt", "escape attempt")).toBe(true);
      expect(archive.writeFile("safe.txt", "fine")).toBe(true);
      const { extracted, failed } = await archive.extractFilesAsync(outDir, "*.txt");
      expect(failed).toContain("..\\evil.txt");
      expect(extracted).toContain("safe.txt");
      expect(fs.existsSync(path.join(outDir, "safe.txt"))).toBe(true);
      expect(fs.existsSync(path.join(testDir, "evil.txt"))).toBe(false);
    } finally {
      archive.close();
    }
  });

  it("extractFiles() reports a file as failed when extraction throws", () => {
    const archive = fakeArchive({
      SFileFindFirstFile: () => [{ name: "broken.txt" } as FileInfo],
      SFileExtractFile: () => {
        throw new StormError("extraction failed");
      }
    });
    const { extracted, failed } = archive.extractFiles(getTestDir("extract-files-throw"));
    expect(extracted).toEqual([]);
    expect(failed).toEqual(["broken.txt"]);
  });

  // Drive-relative Windows paths (e.g. "D:evil.txt") pass the `..`/drive-letter
  // segment filter (the regex requires an exact "X:" segment) but still
  // resolve outside outputDir once path.resolve() applies drive semantics —
  // this is what the second, resolved-path check in safeDestination() catches.
  (process.platform === "win32" ? it : it.skip)(
    "extractFiles() rejects a Windows drive-relative path that escapes the output root",
    () => {
      const extractSpy = vi.fn(() => true);
      const archive = fakeArchive({
        SFileFindFirstFile: () => [{ name: "D:evil.txt" } as FileInfo],
        SFileExtractFile: extractSpy
      });
      const { extracted, failed } = archive.extractFiles(getTestDir("extract-drive-escape"));
      expect(failed).toEqual(["D:evil.txt"]);
      expect(extracted).toEqual([]);
      expect(extractSpy).not.toHaveBeenCalled();
    }
  );

  it("extractFilesAsync() reports a file as failed when extraction throws", async () => {
    const archive = fakeArchive({
      SFileFindFirstFile: () => [{ name: "broken.txt" } as FileInfo],
      extractFileAsync: async () => {
        throw new StormError("extraction failed");
      }
    });
    const { extracted, failed } = await archive.extractFilesAsync(getTestDir("extract-files-throw-async"));
    expect(extracted).toEqual([]);
    expect(failed).toEqual(["broken.txt"]);
  });
});

describe("Archive.getStats() file counts", () => {
  it("counts files matching a mask", () => {
    const archivePath = buildArchive("file-count", {
      "a.txt": "A",
      "b.txt": "B",
      "c.xml": "C"
    });
    const archive = Archive.open(archivePath);
    try {
      expect(archive.getStats("*.txt").fileCount).toBe(2);
      expect(archive.getStats("*.xml").fileCount).toBe(1);
      expect(archive.getStats(/\.xml$/).fileCount).toBe(1);
      expect(archive.getStats().fileCount).toBeGreaterThanOrEqual(3);
    } finally {
      archive.close();
    }
  });

  it("returns 0 when nothing matches", () => {
    const archivePath = buildArchive("file-count-zero", { "a.txt": "A" });
    const archive = Archive.open(archivePath);
    try {
      expect(archive.getStats("*.nomatch")).toEqual({
        fileCount: 0, totalSize: 0, compressedSize: 0, compressionRatio: 0
      });
    } finally {
      archive.close();
    }
  });
});

describe("Archive.getStats() sizes", () => {
  it("compressedSize and compressionRatio are positive for non-empty archives", () => {
    const archivePath = buildArchive("comp-size", { "a.txt": "Some content here" });
    const archive = Archive.open(archivePath);
    try {
      const stats = archive.getStats();
      expect(stats.compressedSize).toBeGreaterThan(0);
      expect(stats.compressionRatio).toBeGreaterThan(0);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.getFileInfo() / File.getFileInfo() with SFileInfoClass", () => {
  it("MpqFileName returns the archive path", () => {
    const archivePath = buildArchive("info-archive-name", { "a.txt": "A" });
    const archive = Archive.open(archivePath);
    try {
      const info = archive.getFileInfo(SFileInfoClass.MpqFileName);
      expect(info).not.toBeNull();
      expect(info!.toString("utf-8")).toContain("test.mpq");
    } finally {
      archive.close();
    }
  });

  it("InfoFileSize returns the file size as a DWORD", () => {
    const content = "exactly 20 chars !!!";
    const archivePath = buildArchive("info-file-size", { "a.txt": content });
    const archive = Archive.open(archivePath);
    try {
      const file = archive.openFile("a.txt");
      try {
        const info = file.getFileInfo(SFileInfoClass.InfoFileSize);
        expect(info).not.toBeNull();
        expect(info!.readUInt32LE(0)).toBe(content.length);
      } finally {
        file.close();
      }
    } finally {
      archive.close();
    }
  });

  it("InfoLocale returns the file locale as a DWORD", () => {
    const archivePath = buildArchive("info-file-locale", { "a.txt": "A" });
    const archive = Archive.open(archivePath);
    try {
      const file = archive.openFile("a.txt");
      try {
        const info = file.getFileInfo(SFileInfoClass.InfoLocale);
        expect(info).not.toBeNull();
        expect(info!.readUInt32LE(0)).toBe(0);
      } finally {
        file.close();
      }
    } finally {
      archive.close();
    }
  });
});

describe("Archive.addListFile()", () => {
  it("adds an external listfile to a freshly opened archive", () => {
    const testDir = getTestDir("add-listfile");
    const archivePath = buildArchive("add-listfile", { "known.txt": "K" });
    const listfilePath = path.join(testDir, "extra-list.txt");
    createTestFile(listfilePath, "known.txt\r\n");

    const archive = Archive.open(archivePath);
    try {
      const result = archive.addListFile(listfilePath);
      expect(typeof result).toBe("number");
    } finally {
      archive.close();
    }
  });
});

describe("Archive.enumLocales()", () => {
  it("returns the locales a file exists in", () => {
    const archivePath = buildArchive("enum-locales", { "a.txt": "A" });
    const archive = Archive.open(archivePath);
    try {
      const locales = archive.enumLocales("a.txt");
      expect(Array.isArray(locales)).toBe(true);
      expect(locales).toContain(0); // LANG_NEUTRAL
    } finally {
      archive.close();
    }
  });
});

describe("Archive attributes", () => {
  it("setAttributes and updateFileAttributes work on an attributes-enabled archive", () => {
    const testDir = getTestDir("attributes");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath, {
      maxFileCount: 100,
      flags: MPQ_CREATE_LISTFILE | MPQ_CREATE_ATTRIBUTES
    });
    try {
      const src = path.join(testDir, "src.txt");
      createTestFile(src, "attribute test content");
      archive.addFile(src, "test.txt");

      expect(archive.setAttributes(MPQ_ATTRIBUTE_ALL)).toBe(true);
      expect(archive.getAttributes() & MPQ_ATTRIBUTE_CRC32).toBe(MPQ_ATTRIBUTE_CRC32);
      expect(archive.updateFileAttributes("test.txt")).toBe(true);
      archive.flush();
    } finally {
      archive.close();
    }
  });
});

describe("File.setLocale()", () => {
  it("changes the locale of a file in a writable archive", () => {
    const archivePath = buildArchive("file-set-locale", { "a.txt": "A" });
    const archive = Archive.open(archivePath);
    try {
      const file = archive.openFile("a.txt");
      try {
        expect(file.setLocale(0x409)).toBe(true);
      } finally {
        file.close();
      }
      const locales = archive.enumLocales("a.txt");
      expect(locales).toContain(0x409);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.writeFile() failure handling", () => {
  it("closes the created file and rethrows when the write fails", () => {
    const testDir = getTestDir("add-buffer-failure");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const fakeFile = {
        write: vi.fn(() => {
          throw new StormError("write failed", 112, "ERROR_DISK_FULL");
        }),
        finish: vi.fn(),
        close: vi.fn()
      };
      vi.spyOn(archive, "createFile").mockReturnValue(fakeFile as any);

      expect(() => archive.writeFile("f.bin", Buffer.from("x"))).toThrow("write failed");
      expect(fakeFile.close).toHaveBeenCalled();
      expect(fakeFile.finish).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      archive.close();
    }
  });
});

describe("A closed Archive", () => {
  it("hasFile() throws instead of returning false", () => {
    const testDir = getTestDir("closed-hasfile");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    archive.close();
    // Guard errors are StormErrors like library failures.
    expect(() => archive.hasFile("anything.txt")).toThrow(/Archive is not open/);
    try {
      archive.hasFile("anything.txt");
    } catch (err) {
      expect(err).toBeInstanceOf(StormError);
      expect((err as StormError).codeName).toBe("ERROR_INVALID_HANDLE");
    }
  });
});

describe("Archive.addWave()", () => {
  // Minimal valid PCM WAV: RIFF header + fmt chunk + data chunk of sine samples
  const makeWav = (samples: number): Buffer => {
    const dataSize = samples * 2;
    const buf = Buffer.alloc(44 + dataSize);
    buf.write("RIFF", 0);
    buf.writeUInt32LE(36 + dataSize, 4);
    buf.write("WAVE", 8);
    buf.write("fmt ", 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20); // PCM
    buf.writeUInt16LE(1, 22); // mono
    buf.writeUInt32LE(22050, 24);
    buf.writeUInt32LE(44100, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34); // 16-bit
    buf.write("data", 36);
    buf.writeUInt32LE(dataSize, 40);
    for (let i = 0; i < samples; i++) {
      buf.writeInt16LE(Math.round(Math.sin(i / 10) * 10000), 44 + i * 2);
    }
    return buf;
  };

  it("adds a wave file at each quality level", () => {
    const testDir = getTestDir("add-wave");
    ensureDir(testDir);
    const wavPath = path.join(testDir, "probe.wav");
    const wav = makeWav(2048);
    fs.writeFileSync(wavPath, wav);

    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      expect(archive.addWave(wavPath, "high.wav", { quality: 0 })).toBe(true);
      expect(archive.addWave(wavPath, "medium.wav", { quality: 1 })).toBe(true);
      expect(archive.addWave(wavPath, "low.wav", { flags: 0, quality: 2 })).toBe(true);
      // ADPCM compression is lossy, but the decompressed size must match
      expect(archive.readFile("medium.wav").length).toBe(wav.length);
      // Quality 0 is lossless
      expect(archive.readFile("high.wav").equals(wav)).toBe(true);
      // Omitting quality exercises its default value (1)
      expect(archive.addWave(wavPath, "default-quality.wav")).toBe(true);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.openPatchArchive() / isPatchedArchive()", () => {
  it("applies a patch archive over a read-only base", () => {
    const testDir = getTestDir("patch-archive");
    ensureDir(testDir);
    const basePath = path.join(testDir, "base.mpq");
    const patchPath = path.join(testDir, "patch.mpq");
    const src = path.join(testDir, "src.txt");

    fs.writeFileSync(src, "base content");
    let builder = Archive.create(basePath);
    builder.addFile(src, "f.txt");
    builder.close();

    fs.writeFileSync(src, "patched content");
    builder = Archive.create(patchPath);
    builder.addFile(src, "f.txt");
    builder.close();

    // Patching requires the base archive to be opened read-only
    const base = Archive.open(basePath, { flags: MPQ_OPEN_READ_ONLY });
    try {
      expect(base.isPatchedArchive()).toBe(false);
      expect(base.openPatchArchive(patchPath, { prefix: "" })).toBe(true);
      expect(base.isPatchedArchive()).toBe(true);
    } finally {
      base.close();
    }
  });
});

describe("Archive lifetime", () => {
  it("isOpen is true after every factory and false after close()", async () => {
    const archivePath = buildArchive("lifetime-isopen", { "a.txt": "A" });
    // Opened one at a time: Windows refuses a second write handle to the same file.
    const factories: (() => Archive | Promise<Archive>)[] = [
      () => Archive.create(path.join(getTestDir("lifetime-isopen"), "new.mpq")),
      () => Archive.open(archivePath),
      () => Archive.openAsync(archivePath)
    ];
    for (const factory of factories) {
      const archive = await factory();
      expect(archive.isOpen).toBe(true);
      archive.close();
      expect(archive.isOpen).toBe(false);
    }
  });

  it("a second close() returns false", () => {
    const archivePath = buildArchive("lifetime-double-close", { "a.txt": "A" });
    const archive = Archive.open(archivePath);
    expect(archive.close()).toBe(true);
    expect(archive.close()).toBe(false);
    expect(archive.isOpen).toBe(false);
  });

  it("try/finally closes the archive when the body throws", () => {
    const archivePath = buildArchive("lifetime-finally", { "a.txt": "A" });
    const sentinel = new Error("boom");
    let archive: Archive | undefined;
    expect(() => {
      archive = Archive.open(archivePath);
      try {
        throw sentinel;
      } finally {
        archive.close();
      }
    }).toThrow(sentinel);
    expect(archive!.isOpen).toBe(false);
  });

  it("Symbol.dispose closes the archive", () => {
    const archivePath = buildArchive("lifetime-dispose", { "a.txt": "A" });
    const archive = Archive.open(archivePath);
    archive[Symbol.dispose]();
    expect(archive.isOpen).toBe(false);
  });
});

describe("Archive.readFile() encoding forms", () => {
  it("accepts an encoding string or an options object", () => {
    const archivePath = buildArchive("readfile-encoding", { "a.txt": "héllo" });
    const archive = Archive.open(archivePath);
    try {
      const bytes = archive.readFile("a.txt");
      expect(Buffer.isBuffer(bytes)).toBe(true);
      expect(bytes.toString("utf-8")).toBe("héllo");
      expect(archive.readFile("a.txt", "utf-8")).toBe("héllo");
      expect(archive.readFile("a.txt", { encoding: "utf-8" })).toBe("héllo");
      expect(archive.readFile("a.txt", { flags: 0, encoding: "latin1" })).toBe(bytes.toString("latin1"));
      const viaFlagsOnly = archive.readFile("a.txt", { flags: 0 });
      expect(Buffer.isBuffer(viaFlagsOnly)).toBe(true);
      expect(viaFlagsOnly.equals(bytes)).toBe(true);
    } finally {
      archive.close();
    }
  });

  it("readFileAsync accepts an options object", async () => {
    const archivePath = buildArchive("readfile-encoding-async", { "a.txt": "async text" });
    const archive = Archive.open(archivePath);
    try {
      await expect(archive.readFileAsync("a.txt", { encoding: "utf-8" })).resolves.toBe("async text");
      const bytes = await archive.readFileAsync("a.txt");
      expect(Buffer.isBuffer(bytes)).toBe(true);
    } finally {
      archive.close();
    }
  });

  it("JSON.parse(readFile(name, 'utf-8')) reads JSON content", () => {
    const archivePath = buildArchive("readfile-json", { "data.json": JSON.stringify({ a: 1 }) });
    const archive = Archive.open(archivePath);
    try {
      expect(JSON.parse(archive.readFile("data.json", "utf-8"))).toEqual({ a: 1 });
    } finally {
      archive.close();
    }
  });
});

describe("Archive.listFiles() / files() with a global RegExp", () => {
  it("gives stable results when the same /g regex is reused", () => {
    const archivePath = buildArchive("regex-global", {
      "a.txt": "A",
      "b.txt": "B",
      "c.txt": "C",
      "d.xml": "D"
    });
    const archive = Archive.open(archivePath);
    try {
      const pattern = /\.txt$/g;
      const first = archive.listFiles(pattern).map(f => f.name).sort();
      const second = archive.listFiles(pattern).map(f => f.name).sort();
      expect(first).toEqual(["a.txt", "b.txt", "c.txt"]);
      expect(second).toEqual(first);
      expect([...archive.files(pattern)].length).toBe(3);
      expect(archive.getStats(pattern).fileCount).toBe(3);
    } finally {
      archive.close();
    }
  });
});

describe("Archive.getStats() on a known archive", () => {
  it("sums fileSize/compSize of the matching entries", () => {
    const testDir = getTestDir("stats-known");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    try {
      const big = "compress me ".repeat(500); // 6000 bytes, compressible
      archive.writeFile("big.txt", big);
      archive.writeFile("raw.bin", Buffer.alloc(100, 7), { flags: 0 }); // stored uncompressed
      const txt = archive.getStats("*.txt");
      expect(txt.fileCount).toBe(1);
      expect(txt.totalSize).toBe(6000);
      expect(txt.compressedSize).toBeGreaterThan(0);
      expect(txt.compressedSize).toBeLessThan(6000);
      expect(txt.compressionRatio).toBeCloseTo(txt.compressedSize / 6000);

      expect(archive.getStats("*.bin")).toEqual({
        fileCount: 1, totalSize: 100, compressedSize: 100, compressionRatio: 1
      });

      const entries = archive.listFiles();
      const all = archive.getStats();
      expect(all.fileCount).toBe(entries.length);
      expect(all.totalSize).toBe(entries.reduce((n, f) => n + f.fileSize, 0));
      expect(all.compressedSize).toBe(entries.reduce((n, f) => n + f.compSize, 0));
    } finally {
      archive.close();
    }
  });
});
