import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Archive, File, StormError } from "../lib";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import * as crypto from "crypto";
import { MPQ_CREATE_ATTRIBUTES, MPQ_CREATE_LISTFILE } from "../lib/constants";

// Helper to get unique test directory
const getTestDir = (testName: string): string => {
  return path.join(os.tmpdir(), "STORMLIB_TEST", "archive", testName);
};

// Helper to ensure directory exists
const ensureDir = (dir: string): void => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

// Helper to clean up directory
const cleanupDir = (dir: string): void => {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

// Helper to create a test file
const createTestFile = (filePath: string, content: string): void => {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, content);
};

// Clean up entire STORMLIB_TEST folder before all tests
beforeAll(() => {
  const stormlibTestDir = path.join(os.tmpdir(), "STORMLIB_TEST", "archive");
  cleanupDir(stormlibTestDir);
  ensureDir(stormlibTestDir);
});

afterAll(() => {
  const stormlibTestDir = path.join(os.tmpdir(), "STORMLIB_TEST", "archive");
  cleanupDir(stormlibTestDir);
});

describe("Archive.create() and Archive.close()", () => {
  it("should create a new archive successfully", () => {
    const testDir = getTestDir("create-new");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    let archive: Archive | undefined;
    expect(() => {
      archive = Archive.create(archivePath, { maxFileCount: 100 });
    }).not.toThrow();
    expect(fs.existsSync(archivePath)).toBe(true);
    expect(archive!.isOpen).toBe(true);
    archive!.close();
  });

  it("should close an archive successfully", () => {
    const testDir = getTestDir("close-archive");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    const result = archive.close();
    expect(result).toBe(true);
  });
});

describe("Archive.flush()", () => {
  it("should flush archive changes to disk", () => {
    const testDir = getTestDir("flush-archive");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    const result = archive.flush();
    expect(result).toBe(true);
    archive.close();
  });
});

describe("Archive.compact()", () => {
  it("should compact archive successfully", () => {
    const testDir = getTestDir("compact-archive");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    const result = archive.compact();
    expect(result).toBe(true);
    archive.close();
  });
});

describe("Archive.addFile() and Archive.extractFile()", () => {
  const testContent = "Hello, StormLib!";

  it("should add a file to the archive", () => {
    const testDir = getTestDir("add-file");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    const result = archive.addFile(sourceFile, "test.txt");
    expect(result).toBe(true);
    archive.close();
  });

  it("should extract a file from the archive", () => {
    const testDir = getTestDir("extract-file");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    const extractedFile = path.join(testDir, "extracted.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    // Reopen and extract
    archive = Archive.open(archivePath);
    const result = archive.extractFile("test.txt", extractedFile);
    expect(result).toBe(true);
    expect(fs.existsSync(extractedFile)).toBe(true);
    expect(fs.readFileSync(extractedFile, "utf-8")).toBe(testContent);
    archive.close();
  });

  it("should add a file to a subfolder in the archive", () => {
    const testDir = getTestDir("add-subfolder");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    const result = archive.addFile(sourceFile, "mods/a/b/test.txt");
    expect(result).toBe(true);
    expect(archive.hasFile("mods/a/b/test.txt")).toBe(true);
    archive.close();
  });

  it("should extract a file from a subfolder in the archive", () => {
    const testDir = getTestDir("extract-subfolder");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    const extractedFile = path.join(testDir, "extracted.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "mods/a/b/test.txt");
    archive.close();

    // Reopen and extract
    archive = Archive.open(archivePath);
    const result = archive.extractFile("mods/a/b/test.txt", extractedFile);
    expect(result).toBe(true);
    expect(fs.existsSync(extractedFile)).toBe(true);
    expect(fs.readFileSync(extractedFile, "utf-8")).toBe(testContent);
    archive.close();
  });
});

describe("Archive.removeFile()", () => {
  it("should remove a file from the archive", () => {
    const testDir = getTestDir("remove-file");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "Test content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    expect(archive.hasFile("test.txt")).toBe(true);
    
    const result = archive.removeFile("test.txt");
    expect(result).toBe(true);
    expect(archive.hasFile("test.txt")).toBe(false);
    archive.close();
  });

  it("should remove a file from a subfolder in the archive", () => {
    const testDir = getTestDir("remove-subfolder");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "Test content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "mods/a/b/test.txt");
    expect(archive.hasFile("mods/a/b/test.txt")).toBe(true);
    
    const result = archive.removeFile("mods/a/b/test.txt");
    expect(result).toBe(true);
    expect(archive.hasFile("mods/a/b/test.txt")).toBe(false);
    archive.close();
  });
});

describe("Archive.renameFile()", () => {
  it("should rename a file in the archive", () => {
    const testDir = getTestDir("rename-file");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "Test content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "old.txt");
    expect(archive.hasFile("old.txt")).toBe(true);
    
    const result = archive.renameFile("old.txt", "new.txt");
    expect(result).toBe(true);
    expect(archive.hasFile("old.txt")).toBe(false);
    expect(archive.hasFile("new.txt")).toBe(true);
    archive.close();
  });

  it("should rename a file in a subfolder", () => {
    const testDir = getTestDir("rename-subfolder");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "Test content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "mods/a/b/old.txt");
    expect(archive.hasFile("mods/a/b/old.txt")).toBe(true);
    
    const result = archive.renameFile("mods/a/b/old.txt", "mods/a/b/new.txt");
    expect(result).toBe(true);
    expect(archive.hasFile("mods/a/b/old.txt")).toBe(false);
    expect(archive.hasFile("mods/a/b/new.txt")).toBe(true);
    archive.close();
  });
});

describe("Archive.getMaxFileCount() and Archive.setMaxFileCount()", () => {
  it("should get the maximum file count", () => {
    const testDir = getTestDir("get-maxfilecount");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath, { maxFileCount: 200 });
    const maxCount = archive.getMaxFileCount();
    expect(typeof maxCount).toBe("number");
    expect(maxCount).toBeGreaterThan(0);
    archive.close();
  });

  it("should set the maximum file count", () => {
    const testDir = getTestDir("set-maxfilecount");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath, { maxFileCount: 100 });
    const result = archive.setMaxFileCount(500);
    expect(result).toBe(true);
    archive.close();
  });
});

describe("Archive.getAttributes()", () => {
  it("should get archive attributes", () => {
    const testDir = getTestDir("get-attributes");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    const attributes = archive.getAttributes();
    expect(typeof attributes).toBe("number");
    archive.close();
  });
});

describe("File.read()", () => {
  const testContent = "Hello, this is test content for reading!";

  it("should read data from a file", () => {
    const testDir = getTestDir("file-read");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("test.txt");
    const data = file.read(10);
    expect(Buffer.isBuffer(data)).toBe(true);
    expect(data.length).toBeGreaterThan(0);
    file.close();
    archive.close();
  });

  it("should default bytesToRead to 4096 when omitted", () => {
    const testDir = getTestDir("file-read-default");
    ensureDir(testDir);
    // SFileReadFile errors (ERROR_HANDLE_EOF) if asked to read past the end
    // of the file, so the content must be at least 4096 bytes for the
    // default read size to succeed.
    const longContent = "0123456789".repeat(500);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, longContent);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("test.txt");
    const data = file.read();
    expect(data.length).toBe(4096);
    expect(data.toString()).toBe(longContent.slice(0, 4096));
    file.close();
    archive.close();
  });
});

describe("File.readAll()", () => {
  const testContent = "Complete file content to read all at once!";

  it("should read all data from a file", () => {
    const testDir = getTestDir("file-readall");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("test.txt");
    const data = file.readAll();
    expect(Buffer.isBuffer(data)).toBe(true);
    expect(data.toString()).toBe(testContent);
    file.close();
    archive.close();
  });

  it("should read all data from a file in a subfolder", () => {
    const testDir = getTestDir("file-readall-subfolder");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "mods/a/b/test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("mods/a/b/test.txt");
    const data = file.readAll();
    expect(Buffer.isBuffer(data)).toBe(true);
    expect(data.toString()).toBe(testContent);
    file.close();
    archive.close();
  });
});

describe("File.getSize()", () => {
  const testContent = "Content with known size";

  it("should get the file size", () => {
    const testDir = getTestDir("file-getsize");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, testContent);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("test.txt");
    const size = file.getSize();
    expect(typeof size).toBe("number");
    expect(size).toBe(testContent.length);
    file.close();
    archive.close();
  });
});

describe("File.close()", () => {
  it("should close a file successfully", () => {
    const testDir = getTestDir("file-close");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "Test content");
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("test.txt");
    const result = file.close();
    expect(result).toBe(true);
    archive.close();
  });
});

describe("Archive.getLocale() and Archive.setLocale()", () => {
  it("should set the locale and report it via getLocale", () => {
    const original = Archive.getLocale();
    try {
      // SFileSetLocale returns the locale now in effect
      expect(Archive.setLocale(0x409)).toBe(0x409);
      expect(Archive.getLocale()).toBe(0x409);
    } finally {
      Archive.setLocale(original);
    }
    expect(Archive.getLocale()).toBe(original);
  });
});

describe("Archive.open()", () => {
  it("should open an existing archive", () => {
    const testDir = getTestDir("open-existing");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "content");
    const archivePath = path.join(testDir, "test.mpq");
    const creator = Archive.create(archivePath);
    creator.addFile(sourceFile, "test.txt");
    creator.close();

    const archive = Archive.open(archivePath);
    expect(archive.isOpen).toBe(true);
    expect(archive.hasFile("test.txt")).toBe(true);
    archive.close();
  });

  it("should throw when opening a non-existent archive", () => {
    expect(() => {
      Archive.open(path.join(getTestDir("open-missing"), "missing.mpq"));
    }).toThrow(StormError);
  });
});

describe("Archive.openFile()", () => {
  it("should open an existing file and read it", () => {
    const testDir = getTestDir("openfile");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "openFile content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");

    const file = archive.openFile("test.txt");
    expect(file).toBeInstanceOf(File);
    expect(file.readAll().toString()).toBe("openFile content");
    file.close();
    archive.close();
  });

  it("should throw when opening a missing file", () => {
    const testDir = getTestDir("openfile-missing");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    expect(() => archive.openFile("missing.txt")).toThrow();
    archive.close();
  });
});

describe("Archive.openFileArchive() / openFileArchiveAsync()", () => {
  // Builds a parent.mpq containing child.mpq (itself a valid MPQ with its
  // own file) as a regular archive member, and returns the parent's path.
  const buildNestedArchives = (testDir: string): string => {
    ensureDir(testDir);
    const childPath = path.join(testDir, "child.mpq");
    const child = Archive.create(childPath);
    const nestedSource = path.join(testDir, "nested-source.txt");
    createTestFile(nestedSource, "nested content");
    child.addFile(nestedSource, "nested.txt");
    child.close();

    const parentPath = path.join(testDir, "parent.mpq");
    const parent = Archive.create(parentPath);
    parent.addFile(childPath, "child.mpq");
    parent.close();

    return parentPath;
  };

  it("should open a nested MPQ archive stored as a file", () => {
    const testDir = getTestDir("openfilearchive");
    const parentPath = buildNestedArchives(testDir);

    const parent = Archive.open(parentPath);
    const nested = parent.openFileArchive("child.mpq");
    expect(nested).toBeInstanceOf(Archive);
    expect(nested.isOpen).toBe(true);
    expect(nested.hasFile("nested.txt")).toBe(true);
    expect(nested.readFile("nested.txt", "utf-8")).toBe("nested content");

    nested.close();
    parent.close();
  });

  it("should open a nested MPQ archive on a worker thread", async () => {
    const testDir = getTestDir("openfilearchive-async");
    const parentPath = buildNestedArchives(testDir);

    const parent = Archive.open(parentPath);
    const nested = await parent.openFileArchiveAsync("child.mpq");
    expect(nested.isOpen).toBe(true);
    expect(nested.readFile("nested.txt", "utf-8")).toBe("nested content");

    nested.close();
    parent.close();
  });

  it("should throw when the nested file is not a valid archive", () => {
    const testDir = getTestDir("openfilearchive-invalid");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "not an archive");
    const parentPath = path.join(testDir, "parent.mpq");
    const parent = Archive.create(parentPath);
    parent.addFile(sourceFile, "notanarchive.mpq");

    expect(() => parent.openFileArchive("notanarchive.mpq")).toThrow();
    parent.close();
  });

  it("closing the parent archive independently should not affect the nested archive", () => {
    const testDir = getTestDir("openfilearchive-independent-close");
    const parentPath = buildNestedArchives(testDir);

    const parent = Archive.open(parentPath);
    const nested = parent.openFileArchive("child.mpq");

    parent.close();
    expect(nested.readFile("nested.txt", "utf-8")).toBe("nested content");
    nested.close();
  });
});

describe("File.getArchive()", () => {
  it("should return the archive that owns the open file", () => {
    const testDir = getTestDir("file-getarchive");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "owned content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");

    const file = archive.openFile("test.txt");
    const owner = file.getArchive();
    expect(owner).toBeInstanceOf(Archive);
    expect(owner.isOpen).toBe(true);
    expect(owner.readFile("test.txt", "utf-8")).toBe("owned content");

    // The returned Archive is a borrowed reference: closing it must not
    // close the handle the original `archive` still relies on.
    owner.close();
    expect(archive.readFile("test.txt", "utf-8")).toBe("owned content");

    file.close();
    archive.close();
  });

  it("is unusable once the source file closes, even after the owner closes", () => {
    const testDir = getTestDir("file-getarchive-lifetime");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "owned content");
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    archive.addFile(sourceFile, "test.txt");

    const file = archive.openFile("test.txt");
    const borrowed = file.getArchive();
    file.close();
    // The file was the only thing keeping the borrowed handle valid. Closing
    // the owner now frees the native archive; the borrowed wrapper must throw
    // instead of touching freed memory.
    archive.close();
    expect(() => borrowed.hasFile("test.txt")).toThrow(StormError);
    expect(() => borrowed.hasFile("test.txt")).toThrow(/not open/);
    expect(() => borrowed.openFile("test.txt")).toThrow(StormError);
  });
});

describe("Concurrent use of handles from one archive", () => {
  it("serializes async file reads with sync calls on the parent archive", async () => {
    const testDir = getTestDir("concurrent-family");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"), { maxFileCount: 64 });
    try {
      const payload = Buffer.alloc(4 * 1024 * 1024);
      for (let i = 0; i < payload.length; i++) payload[i] = (i * 31) & 0xff;
      for (let i = 0; i < 8; i++) archive.writeFile(`big${i}.bin`, payload);

      // Async reads of sibling files run on worker threads while the main
      // thread keeps calling into the same archive.
      const reads = Array.from({ length: 8 }, (_, i) => archive.readFileAsync(`big${i}.bin`));
      for (let i = 0; i < 50; i++) {
        expect(archive.hasFile(`big${i % 8}.bin`)).toBe(true);
        expect(archive.readFile(`big${i % 8}.bin`).equals(payload)).toBe(true);
      }
      for (const data of await Promise.all(reads)) {
        expect(data.equals(payload)).toBe(true);
      }
    } finally {
      archive.close();
    }
  });
});

describe("Archive.hasFile()", () => {
  it("should report file existence", () => {
    const testDir = getTestDir("hasfile");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "content");
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    archive.addFile(sourceFile, "present.txt");

    expect(archive.hasFile("present.txt")).toBe(true);
    expect(archive.hasFile("absent.txt")).toBe(false);
    expect(archive.hasFile("present.txt")).toBe(true);
    archive.close();
  });
});

describe("Archive.addFile() with compression options", () => {
  it("should add a file with explicit flags, compression and compressionNext", () => {
    const testDir = getTestDir("addfileex");
    ensureDir(testDir);
    const content = "Compressible content. ".repeat(100);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, content);
    const archive = Archive.create(path.join(testDir, "test.mpq"));

    const result = archive.addFile(sourceFile, "compressed.txt", {
      flags: 0x00000200, // MPQ_FILE_COMPRESS
      compression: 0x02, // MPQ_COMPRESSION_ZLIB
      compressionNext: 0x02
    });
    expect(result).toBe(true);
    expect(archive.readFile("compressed.txt", "utf-8")).toBe(content);
    archive.close();
  });

  it("addFile with compression options should route through SFileAddFileEx", () => {
    const testDir = getTestDir("addfile-compression");
    ensureDir(testDir);
    const content = "Routed through SFileAddFileEx";
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, content);
    const archive = Archive.create(path.join(testDir, "test.mpq"));

    const result = archive.addFile(sourceFile, "routed.txt", {
      flags: 0x00000200, // MPQ_FILE_COMPRESS
      compression: 0x02 // MPQ_COMPRESSION_ZLIB
    });
    expect(result).toBe(true);
    expect(archive.readFile("routed.txt", "utf-8")).toBe(content);
    archive.close();
  });

  it("routes through SFileAddFileEx defaulting omitted flags/compression to 0", () => {
    const testDir = getTestDir("addfile-compression-defaults");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "content");
    const archive = Archive.create(path.join(testDir, "test.mpq"));

    // Only compressionNext is set, so the routing condition is met while
    // `flags` and `compression` both fall back to their `?? 0` defaults.
    const result = archive.addFile(sourceFile, "defaults.txt", {
      compressionNext: 0x02 // MPQ_COMPRESSION_ZLIB
    });
    expect(result).toBe(true);
    archive.close();
  });
});

describe("Archive.setAttributes()", () => {
  it("should set attributes flags", () => {
    const testDir = getTestDir("set-attributes");
    ensureDir(testDir);
    // MPQ_CREATE_ATTRIBUTES so the archive carries an (attributes) file
    const archive = Archive.create(path.join(testDir, "test.mpq"), { flags: 0x00200000 });
    const result = archive.setAttributes(0x00000001); // MPQ_ATTRIBUTE_CRC32
    expect(result).toBe(true);
    expect(archive.getAttributes() & 0x00000001).toBe(0x00000001);
    archive.close();
  });
});

describe("Archive.verifyFile()", () => {
  it("should verify a file without errors", () => {
    const testDir = getTestDir("verify-file");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "verify me");
    const archive = Archive.create(path.join(testDir, "test.mpq"));
    archive.addFile(sourceFile, "test.txt");

    const result = archive.verifyFile("test.txt", 0x0000000F); // SFILE_VERIFY_ALL
    expect(typeof result).toBe("number");
    // No open/read errors expected (VERIFY_OPEN_ERROR | VERIFY_READ_ERROR)
    expect(result & 0x0003).toBe(0);
    archive.close();
  });
});

describe("File.getPosition() and File.setPosition()", () => {
  it("should track and move the file pointer", () => {
    const testDir = getTestDir("file-position");
    ensureDir(testDir);
    const content = "0123456789ABCDEF";
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, content);
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("test.txt");
    expect(file.getPosition()).toBe(0);

    const newPos = file.setPosition(10);
    expect(newPos).toBe(10);
    expect(file.getPosition()).toBe(10);
    expect(file.read(6).toString()).toBe("ABCDEF");

    file.close();
    archive.close();
  });
});

describe("Archive.listFiles()", () => {
  it("should list all files in the archive", () => {
    const testDir = getTestDir("listfiles-all");
    ensureDir(testDir);
    const sourceFile1 = path.join(testDir, "file1.txt");
    const sourceFile2 = path.join(testDir, "file2.txt");
    createTestFile(sourceFile1, "Content 1");
    createTestFile(sourceFile2, "Content 2");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile1, "file1.txt");
    archive.addFile(sourceFile2, "file2.txt");
    
    const files = archive.listFiles();
    expect(Array.isArray(files)).toBe(true);
    expect(files.length).toBeGreaterThanOrEqual(2);
    
    const fileNames = files.map(f => f.name);
    expect(fileNames).toContain("file1.txt");
    expect(fileNames).toContain("file2.txt");
    
    archive.close();
  });

  it("should list files in subfolders", () => {
    const testDir = getTestDir("listfiles-subfolders");
    ensureDir(testDir);
    const sourceFile1 = path.join(testDir, "file1.txt");
    const sourceFile2 = path.join(testDir, "file2.txt");
    createTestFile(sourceFile1, "Content 1");
    createTestFile(sourceFile2, "Content 2");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile1, "mods/a/file1.txt");
    archive.addFile(sourceFile2, "mods/b/file2.txt");
    
    const files = archive.listFiles();
    expect(Array.isArray(files)).toBe(true);
    expect(files.length).toBeGreaterThanOrEqual(2);
    
    const fileNames = files.map(f => f.name);
    expect(fileNames).toContain("mods/a/file1.txt");
    expect(fileNames).toContain("mods/b/file2.txt");
    
    archive.close();
  });

  it("should return file info with correct properties", () => {
    const testDir = getTestDir("listfiles-props");
    ensureDir(testDir);
    const sourceFile1 = path.join(testDir, "file1.txt");
    createTestFile(sourceFile1, "Content 1");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile1, "file1.txt");
    
    const files = archive.listFiles();
    const file = files.find(f => f.name === "file1.txt");
    
    expect(file).toBeDefined();
    expect(file?.name).toBe("file1.txt");
    expect(typeof file?.fileSize).toBe("number");
    expect(typeof file?.compSize).toBe("number");
    expect(typeof file?.fileFlags).toBe("number");
    expect(typeof file?.locale).toBe("number");

    archive.close();
  });

  it("should return an empty array when SFileFindFirstFile finds nothing (no files at all)", () => {
    // A freshly created archive with no files added has nothing for "*" to
    // match, so SFileFindFirstFile returns null — exercising the `?? []`
    // fallback in files() (and so listFiles()/getStats()).
    const testDir = getTestDir("listfiles-empty");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));

    expect(archive.listFiles()).toEqual([]);
    expect(archive.listFiles("*.txt")).toEqual([]);
    expect(archive.listFiles(/\.txt$/)).toEqual([]);
    expect([...archive.files()]).toEqual([]);
    expect([...archive]).toEqual([]);

    archive.close();
  });
});

describe("Archive.listFiles(pattern)", () => {
  it("should find files matching a pattern", () => {
    const testDir = getTestDir("findfiles-pattern");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    const luaFile = path.join(testDir, "test.lua");
    createTestFile(txtFile, "TXT content");
    createTestFile(luaFile, "LUA content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "test.txt");
    archive.addFile(luaFile, "test.lua");
    
    const txtFiles = archive.listFiles("*.txt");
    expect(Array.isArray(txtFiles)).toBe(true);
    expect(txtFiles.map(f => f.name)).toEqual(["test.txt"]);
    
    archive.close();
  });

  it("should find all files with wildcard", () => {
    const testDir = getTestDir("findfiles-wildcard");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    const luaFile = path.join(testDir, "test.lua");
    createTestFile(txtFile, "TXT content");
    createTestFile(luaFile, "LUA content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "test.txt");
    archive.addFile(luaFile, "test.lua");
    
    const allFiles = archive.listFiles("*");
    expect(allFiles.length).toBeGreaterThanOrEqual(2);
    
    archive.close();
  });

  it("should find files in subfolders with patterns", () => {
    const testDir = getTestDir("findfiles-subfolders");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    const luaFile = path.join(testDir, "test.lua");
    createTestFile(txtFile, "TXT content");
    createTestFile(luaFile, "LUA content");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "mods/a/b/test.txt");
    archive.addFile(luaFile, "mods/a/b/test.lua");
    archive.addFile(txtFile, "mods/c/other.txt");
    
    const allModFiles = archive.listFiles("mods*");
    expect(allModFiles.length).toBeGreaterThanOrEqual(3);
    
    const fileNames = allModFiles.map(f => f.name);
    expect(fileNames).toContain("mods/a/b/test.txt");
    expect(fileNames).toContain("mods/a/b/test.lua");
    expect(fileNames).toContain("mods/c/other.txt");
    
    archive.close();
  });
});

describe("Archive.isPatchedArchive()", () => {
  it("should return false for non-patched archive", () => {
    const testDir = getTestDir("is-patched");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    
    const isPatched = archive.isPatchedArchive();
    expect(typeof isPatched).toBe("boolean");
    expect(isPatched).toBe(false);
    
    archive.close();
  });
});

describe("Archive.getFileChecksums()", () => {
  it("should get file checksums", () => {
    const testDir = getTestDir("get-checksums");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "Test content for checksums");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    
    try {
      const checksums = archive.getFileChecksums("test.txt");
      expect(checksums).toBeDefined();
      expect(typeof checksums.crc32).toBe("number");
      expect(typeof checksums.md5).toBe("string");
    } catch (e) {
      // Some archives might not have checksums enabled
      expect(e).toBeDefined();
    }
    
    archive.close();
  });

  it("returns the MD5 as a 32-char lowercase hex string matching the content", () => {
    const testDir = getTestDir("get-checksums-md5");
    ensureDir(testDir);
    const content = "Test content for checksums";
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, content);
    const archive = Archive.create(path.join(testDir, "test.mpq"), {
      flags: MPQ_CREATE_LISTFILE | MPQ_CREATE_ATTRIBUTES
    });
    try {
      archive.addFile(sourceFile, "test.txt");
      const { md5 } = archive.getFileChecksums("test.txt");
      expect(md5).toBe(crypto.createHash("md5").update(content).digest("hex"));
    } finally {
      archive.close();
    }
  });
});

describe("File.write() and File.finish()", () => {
  const testContent = "Written content";

  it("should write data to a file and finish", () => {
    const testDir = getTestDir("file-write");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    
    const buffer = Buffer.from(testContent, "utf-8");
    const file = archive.createFile("written.txt", buffer.length, { fileTime: Date.now() });
    
    const writeResult = file.write(buffer);
    expect(writeResult).toBe(true);
    
    const finishResult = file.finish();
    expect(finishResult).toBe(true);
    
    // Verify the file was written
    const readFile = archive.openFile("written.txt");
    const content = readFile.readAll();
    expect(content.toString()).toBe(testContent);
    readFile.close();
    
    archive.close();
  });
});

describe("File.getFileName()", () => {
  it("should get the file name", () => {
    const testDir = getTestDir("file-getfilename");
    ensureDir(testDir);
    const sourceFile = path.join(testDir, "source.txt");
    createTestFile(sourceFile, "Test content");
    const archivePath = path.join(testDir, "test.mpq");
    let archive = Archive.create(archivePath);
    archive.addFile(sourceFile, "test.txt");
    archive.close();

    archive = Archive.open(archivePath);
    const file = archive.openFile("test.txt");
    const fileName = file.getFileName();
    expect(typeof fileName).toBe("string");
    expect(fileName).toContain("test.txt");
    file.close();
    archive.close();
  });
});

describe("Archive.verifyArchive()", () => {
  it("should verify archive signature", () => {
    const testDir = getTestDir("verify-archive");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    
    const result = archive.verifyArchive();
    expect(typeof result).toBe("number");
    // ERROR_NO_SIGNATURE (0) is expected for new archives
    expect(result).toBeGreaterThanOrEqual(0);
    
    archive.close();
  });
});

describe("Archive.signArchive()", () => {
  it("should sign archive", () => {
    const testDir = getTestDir("sign-archive");
    ensureDir(testDir);
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    
    try {
      const result = archive.signArchive();
      expect(typeof result).toBe("boolean");
    } catch (e) {
      // Signing might fail if crypto is not available
      expect(e).toBeDefined();
    }
    
    archive.close();
  });
});

describe("Archive utility methods", () => {
  it("should read file as string", () => {
    const testDir = getTestDir("read-string");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    createTestFile(txtFile, "Hello, World!");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "test.txt");
    
    const content = archive.readFile("test.txt", "utf-8");
    expect(typeof content).toBe("string");
    expect(content).toBe("Hello, World!");
    
    archive.close();
  });

  it("should read file as JSON", () => {
    const testDir = getTestDir("read-json");
    ensureDir(testDir);
    const jsonFile = path.join(testDir, "test.json");
    createTestFile(jsonFile, JSON.stringify({ version: "1.0", name: "test" }));
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(jsonFile, "test.json");
    
    const json = JSON.parse(archive.readFile("test.json", "utf-8"));
    expect(json).toBeDefined();
    expect(json.version).toBe("1.0");
    expect(json.name).toBe("test");
    
    archive.close();
  });

  it("should get file names via listFiles().map(name)", () => {
    const testDir = getTestDir("get-filenames");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    const jsonFile = path.join(testDir, "test.json");
    createTestFile(txtFile, "Hello, World!");
    createTestFile(jsonFile, JSON.stringify({ version: "1.0", name: "test" }));
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "test.txt");
    archive.addFile(jsonFile, "test.json");
    
    const names = archive.listFiles().map(f => f.name);
    expect(Array.isArray(names)).toBe(true);
    expect(names).toContain("test.txt");
    expect(names).toContain("test.json");
    
    archive.close();
  });

  it("hasFile() reports openable and missing files (replaces canOpenFile)", () => {
    const testDir = getTestDir("can-open-file");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    createTestFile(txtFile, "Hello, World!");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "test.txt");
    
    expect(archive.hasFile("test.txt")).toBe(true);
    expect(archive.hasFile("nonexistent.txt")).toBe(false);
    
    archive.close();
  });

  it("getStats() reports the total size", () => {
    const testDir = getTestDir("get-total-size");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    createTestFile(txtFile, "Hello, World!");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "test.txt");
    
    const { totalSize } = archive.getStats();
    expect(typeof totalSize).toBe("number");
    expect(totalSize).toBeGreaterThan(0);
    
    archive.close();
  });

  it("getStats() reports the compression ratio", () => {
    const testDir = getTestDir("get-compression-ratio");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    createTestFile(txtFile, "Hello, World!");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "test.txt");
    
    const ratio = archive.getStats().compressionRatio;
    expect(typeof ratio).toBe("number");
    expect(ratio).toBeGreaterThan(0);
    // Note: Compression ratio can be > 1 for small files where compression overhead exceeds savings
    
    archive.close();
  });

  it("getStats() is all zeros for an empty archive", () => {
    const testDir = getTestDir("get-total-size-empty");
    ensureDir(testDir);
    const archive = Archive.create(path.join(testDir, "test.mpq"));

    expect(archive.getStats()).toEqual({ fileCount: 0, totalSize: 0, compressedSize: 0, compressionRatio: 0 });

    archive.close();
  });

  it("should read file as string from subfolder", () => {
    const testDir = getTestDir("read-string-subfolder");
    ensureDir(testDir);
    const txtFile = path.join(testDir, "test.txt");
    createTestFile(txtFile, "Hello, World!");
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(txtFile, "mods/a/b/test.txt");
    
    const content = archive.readFile("mods/a/b/test.txt", "utf-8");
    expect(typeof content).toBe("string");
    expect(content).toBe("Hello, World!");
    
    archive.close();
  });

  it("should read file as JSON from subfolder", () => {
    const testDir = getTestDir("read-json-subfolder");
    ensureDir(testDir);
    const jsonFile = path.join(testDir, "test.json");
    createTestFile(jsonFile, JSON.stringify({ version: "1.0", name: "test" }));
    const archivePath = path.join(testDir, "test.mpq");
    const archive = Archive.create(archivePath);
    archive.addFile(jsonFile, "data/config/test.json");
    
    const json = JSON.parse(archive.readFile("data/config/test.json", "utf-8"));
    expect(json).toBeDefined();
    expect(json.version).toBe("1.0");
    expect(json.name).toBe("test");
    
    archive.close();
  });
});
