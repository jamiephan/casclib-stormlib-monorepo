import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Archive, MPQ_CREATE_LISTFILE } from '../lib';
import { maskToRegExp, reason, toArchiveName } from '../lib/cli';
import { packageRoot } from './package-root';

const cliPath = path.join(packageRoot, 'dist', 'cli.js');
const run = (...args: string[]) => spawnSync(process.execPath, [cliPath, ...args]);
let directory: string;
let archivePath: string;
let sourceDir: string;
const payload = Buffer.from([0, 255, 128, 13, 10, 42, 0]);

beforeAll(() => {
  execFileSync(process.execPath, [path.join(path.dirname(require.resolve('typescript/package.json')), 'bin', 'tsc'), '-p', packageRoot]);
});

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stormlib-cli-'));
  archivePath = path.join(directory, 'test archive.mpq');
  sourceDir = path.join(directory, 'source');
  fs.mkdirSync(path.join(sourceDir, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(sourceDir, 'data.bin'), payload);
  fs.writeFileSync(path.join(sourceDir, 'sub', 'notes.txt'), 'notes');
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

function ok(...args: string[]) {
  const result = run(...args);
  expect(result.stderr.toString()).toBe('');
  expect(result.status).toBe(0);
  return result;
}

/** Archive with `folder\data.bin` and `folder\sub\notes.txt`. */
function createArchive(...createArgs: string[]): void {
  ok('create', archivePath, ...createArgs);
  ok('add', archivePath, sourceDir, '--prefix', 'folder');
}

const names = (stdout: Buffer) => stdout.toString().split('\n').filter(Boolean);

describe('stormlib CLI: conventions', () => {
  it.each([[], ['--help'], ['list', '--help'], ['help', 'add']])('prints help for %j', (...args) => {
    const result = run(...args);
    expect(result.status).toBe(0);
    expect(result.stdout.toString()).toContain('Usage:');
    expect(result.stderr.toString()).toBe('');
  });

  it('prints the package version', () => {
    const result = run('--version');
    expect(result.status).toBe(0);
    expect(result.stdout.toString().trim()).toBe(require(path.join(packageRoot, 'package.json')).version);
  });

  it.each([
    ['unknown'], ['cat'], ['list', 'missing.mpq', '--unknown'], ['info', 'missing.mpq', 'extra'],
    ['list', 'missing.mpq', '--json', '--long'], ['create', 'new.mpq', '--max-files', '0'],
    ['create', 'new.mpq', '--format-version', '5'], ['add', 'missing.mpq', 'a', '-c', 'zip']
  ])('rejects invalid arguments with exit code 2: %j', (...args) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stdout.length).toBe(0);
    expect(result.stderr.toString()).toContain('error:');
    expect(result.stderr.toString()).toContain('--help');
  });

  it('reports native failures as "subject: reason", with details only under --verbose', () => {
    const result = run('info', archivePath);
    expect(result.status).toBe(1);
    expect(result.stdout.length).toBe(0);
    expect(result.stderr.toString()).toBe(`stormlib: ${archivePath}: not found\n`);

    const verbose = run('info', archivePath, '-v');
    expect(verbose.stderr.toString()).toContain('ERROR_FILE_NOT_FOUND');
    expect(verbose.stderr.toString()).not.toContain('    at ');
  });

  it('describes a non-MPQ file', () => {
    const result = run('list', path.join(sourceDir, 'data.bin'));
    expect(result.status).toBe(1);
    expect(result.stderr.toString()).toMatch(/: not an MPQ archive\n$/);
  });
});

describe('stormlib CLI: reading', () => {
  it('lists names, long sizes, JSON and JSON lines', () => {
    createArchive();
    expect(names(ok('list', archivePath, '-x', '(*').stdout).sort()).toEqual(['folder\\data.bin', 'folder\\sub\\notes.txt']);

    const long = ok('list', archivePath, '-l', '-m', '*.bin').stdout.toString();
    expect(long).toMatch(/^ +7 +\d+  folder\\data\.bin\n$/);

    const json = JSON.parse(ok('list', archivePath, '--json', '-m', '*.bin').stdout.toString());
    expect(json).toEqual([{ name: 'folder\\data.bin', size: payload.length, compressedSize: expect.any(Number) }]);
    expect(JSON.parse(ok('list', archivePath, '--json', '-m', '*.missing').stdout.toString())).toEqual([]);

    const lines = names(ok('list', archivePath, '--json-lines', '-x', '(*').stdout).map(line => JSON.parse(line).name);
    expect(lines.sort()).toEqual(['folder\\data.bin', 'folder\\sub\\notes.txt']);
  });

  it('defaults --mask to all files, which an explicit -m replaces', () => {
    createArchive();
    expect(run('list', '--help').stdout.toString().replace(/\s+/g, ' ')).toContain('(default: * (all files))');
    expect(names(ok('list', archivePath).stdout).sort()).toEqual(['(listfile)', 'folder\\data.bin', 'folder\\sub\\notes.txt']);
    expect(names(ok('list', archivePath, '-m', '*.bin').stdout)).toEqual(['folder\\data.bin']);
  });

  it('combines repeated masks and excludes, with / and \\ interchangeable', () => {
    createArchive();
    expect(names(ok('list', archivePath, '-m', 'folder/sub/*', '-m', '*.bin').stdout).sort())
      .toEqual(['folder\\data.bin', 'folder\\sub\\notes.txt']);
    expect(names(ok('list', archivePath, '-m', 'FOLDER\\*', '-x', '*.TXT').stdout)).toEqual(['folder\\data.bin']);
  });

  it('prints header info as text and JSON', () => {
    createArchive('--format-version', '2', '--attributes');
    const text = ok('info', archivePath).stdout.toString();
    expect(text).toMatch(/^Format version: +2$/m);
    expect(text).toMatch(/^Signature: +none$/m);

    const info = JSON.parse(ok('info', archivePath, '--json').stdout.toString());
    expect(info).toMatchObject({
      formatVersion: 2, headerOffset: 0, signature: 'none',
      sectorSize: expect.any(Number), hashTableSize: expect.any(Number), maxFileCount: expect.any(Number),
      fileCount: 4 // two files + (listfile) + (attributes)
    });
    expect(info.totalSize).toBeGreaterThan(payload.length);
  });

  it('writes raw bytes to stdout, accepting / for \\', () => {
    createArchive();
    const cat = ok('cat', archivePath, 'folder/data.bin');
    expect(cat.stdout).toEqual(payload);
    const missing = run('cat', archivePath, 'missing');
    expect(missing.status).toBe(1);
    expect(missing.stderr.toString()).toBe('stormlib: missing: not found\n');
  });

  it('merges external listfiles and reports unreadable ones', () => {
    // StormLib always keeps an internal (listfile) it will not let us remove,
    // so this checks the option is applied rather than naming hidden entries.
    createArchive();
    const listfile = path.join(directory, 'names.txt');
    fs.writeFileSync(listfile, 'folder\\data.bin\nfolder\\sub\\notes.txt\n');
    expect(names(ok('list', archivePath, '--listfile', listfile, '-x', '(*').stdout).sort())
      .toEqual(['folder\\data.bin', 'folder\\sub\\notes.txt']);

    const missing = path.join(directory, 'missing.txt');
    const result = run('list', archivePath, '--listfile', missing);
    expect(result.status).toBe(1);
    expect(result.stdout.length).toBe(0);
    expect(result.stderr.toString()).toMatch(/^stormlib: .*missing\.txt: /);
  });

  it('escapes control characters in archive-supplied names when listing', () => {
    // Archive names are untrusted: an ESC sequence or other control character
    // in a name must not reach the terminal raw. (StormLib's listfile already
    // splits names on newlines, so those cannot appear in a listed name.)
    const archive = Archive.create(archivePath, { flags: MPQ_CREATE_LISTFILE });
    archive.writeFile('evil\x1b[2Jname\x07.txt', 'x');
    archive.close();

    const out = ok('list', archivePath, '-x', '(*').stdout.toString();
    expect(out).not.toMatch(/[\x00-\x09\x0b-\x1f]/);
    expect(names(Buffer.from(out))).toEqual(['evil\\x1b[2Jname\\x07.txt']);
  });
});

describe('stormlib CLI: extract', () => {
  it('extracts everything into --output, keeping paths', () => {
    createArchive();
    const output = path.join(directory, 'out');
    const result = ok('extract', archivePath, '-o', output, '-x', '(*', '-v');
    expect(names(result.stdout).sort()).toEqual(['folder\\data.bin', 'folder\\sub\\notes.txt']);
    expect(fs.readFileSync(path.join(output, 'folder', 'data.bin'))).toEqual(payload);
    expect(fs.readFileSync(path.join(output, 'folder', 'sub', 'notes.txt'), 'utf8')).toBe('notes');
    expect(fs.existsSync(path.join(output, '(listfile)'))).toBe(false);
  });

  it('extracts exact names and masks; reports when nothing matched', () => {
    createArchive();
    const output = path.join(directory, 'out');
    ok('extract', archivePath, 'folder/data.bin', '-o', output);
    expect(fs.readdirSync(path.join(output, 'folder'))).toEqual(['data.bin']);
    ok('extract', archivePath, '-m', '*.txt', '-o', output);
    expect(fs.existsSync(path.join(output, 'folder', 'sub', 'notes.txt'))).toBe(true);

    const none = run('extract', archivePath, '-m', '*.missing', '-o', output);
    expect(none.status).toBe(1);
    expect(none.stderr.toString()).toBe('stormlib: no files matched\n');
  });

  it('never overwrites without --force, and replaces with it', () => {
    createArchive();
    const output = path.join(directory, 'out');
    const destination = path.join(output, 'folder', 'data.bin');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, 'keep');

    const kept = run('extract', archivePath, 'folder\\data.bin', '-o', output);
    expect(kept.status).toBe(1);
    expect(kept.stderr.toString()).toBe('stormlib: folder\\data.bin: already exists (use --force to overwrite)\n');
    expect(fs.readFileSync(destination, 'utf8')).toBe('keep');

    ok('extract', archivePath, 'folder\\data.bin', '-o', output, '--force');
    expect(fs.readFileSync(destination)).toEqual(payload);
  });

  it('skips names that would escape the output directory and continues', () => {
    const archive = Archive.create(archivePath, { flags: MPQ_CREATE_LISTFILE });
    archive.writeFile('..\\escape.txt', 'evil');
    archive.writeFile('safe.txt', 'fine');
    archive.close();
    const output = path.join(directory, 'out');

    const result = run('extract', archivePath, '-o', output, '-x', '(*');
    expect(result.status).toBe(1);
    expect(result.stderr.toString()).toContain('..\\escape.txt: unsafe path');
    expect(fs.existsSync(path.join(directory, 'escape.txt'))).toBe(false);
    expect(fs.readFileSync(path.join(output, 'safe.txt'), 'utf8')).toBe('fine');
  });

  it('does not create output for missing entries', () => {
    createArchive();
    const output = path.join(directory, 'out');
    expect(run('extract', archivePath, 'missing', '-o', output).status).toBe(1);
    expect(fs.existsSync(path.join(output, 'missing'))).toBe(false);
  });
});

describe('stormlib CLI: writing', () => {
  it('protects an existing archive unless --force is given', () => {
    createArchive();
    const original = fs.readFileSync(archivePath);
    const again = run('create', archivePath);
    expect(again.status).toBe(1);
    expect(again.stderr.toString()).toMatch(/already exists \(use --force to overwrite\)/);
    expect(fs.readFileSync(archivePath)).toEqual(original);

    ok('create', archivePath, '--force');
    expect(names(ok('list', archivePath).stdout)).toEqual(['(listfile)']);
  });

  it('adds a file under its base name, --name, or --prefix', () => {
    ok('create', archivePath);
    const file = path.join(sourceDir, 'data.bin');
    ok('add', archivePath, file);
    ok('add', archivePath, file, '--name', 'renamed/copy.bin');
    ok('add', archivePath, file, '--prefix', '/a/b/');
    expect(names(ok('list', archivePath, '-x', '(*').stdout).sort())
      .toEqual(['a\\b\\data.bin', 'data.bin', 'renamed\\copy.bin']);
  });

  it('replaces entries only with --force', () => {
    createArchive();
    const replacement = path.join(directory, 'data.bin');
    fs.writeFileSync(replacement, 'replacement');

    const refused = run('add', archivePath, replacement, '-p', 'folder');
    expect(refused.status).toBe(1);
    expect(refused.stderr.toString()).toBe('stormlib: folder\\data.bin: already exists (use --force to replace)\n');
    expect(ok('cat', archivePath, 'folder\\data.bin').stdout).toEqual(payload);

    ok('add', archivePath, replacement, '-p', 'folder', '--force');
    expect(ok('cat', archivePath, 'folder\\data.bin').stdout.toString()).toBe('replacement');
  });

  it.each(['zlib', 'bzip2', 'lzma', 'pkware', 'none'])('round-trips with --compression %s', compression => {
    ok('create', archivePath, '--format-version', '2');
    const big = path.join(directory, 'big.txt');
    fs.writeFileSync(big, 'abc'.repeat(10_000));
    ok('add', archivePath, big, '-c', compression);
    expect(ok('cat', archivePath, 'big.txt').stdout.toString()).toBe('abc'.repeat(10_000));
    const [entry] = JSON.parse(ok('list', archivePath, '--json', '-m', 'big.txt').stdout.toString());
    if (compression === 'none') expect(entry.compressedSize).toBeGreaterThanOrEqual(entry.size);
    else expect(entry.compressedSize).toBeLessThan(entry.size);
  });

  it('grows the hash table when adding more files than --max-files', () => {
    ok('create', archivePath, '--max-files', '4');
    for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(sourceDir, `many-${i}.txt`), String(i));
    ok('add', archivePath, sourceDir);
    expect(names(ok('list', archivePath, '-m', 'many-*').stdout)).toHaveLength(20);
  });

  it('rejects --name with several sources or a directory', () => {
    ok('create', archivePath);
    expect(run('add', archivePath, sourceDir, '--name', 'x').status).toBe(2);
    const file = path.join(sourceDir, 'data.bin');
    expect(run('add', archivePath, file, file, '--name', 'x').status).toBe(2);
    expect(run('add', archivePath, path.join(directory, 'missing')).status).toBe(1);
  });

  it('removes several entries and reports missing ones', () => {
    createArchive();
    const result = run('remove', archivePath, 'folder/data.bin', 'missing', 'folder\\sub\\notes.txt');
    expect(result.status).toBe(1);
    expect(result.stderr.toString()).toBe('stormlib: missing: not found\n');
    expect(names(ok('list', archivePath).stdout)).toEqual(['(listfile)']);
  });

  it('verifies checksums and reports the signature', () => {
    createArchive('--attributes');
    const quiet = ok('verify', archivePath);
    expect(quiet.stdout.toString()).toBe('4 files checked, 0 failed; signature: none\n');

    const verbose = ok('verify', archivePath, 'folder/data.bin', '-v');
    expect(verbose.stdout.toString()).toBe('folder\\data.bin: OK\n1 files checked, 0 failed; signature: none\n');

    const missing = run('verify', archivePath, 'missing');
    expect(missing.status).toBe(1);
    expect(missing.stdout.toString()).toMatch(/^missing: FAILED \(cannot open/);
  });
});

describe('stormlib CLI: helpers', () => {
  it('compiles masks like StormLib: case-insensitive, either separator, whole name', () => {
    const re = maskToRegExp('Data/*.t?t');
    expect(re.test('data\\sub\\a.txt')).toBe(true);
    expect(re.test('DATA/a.TXT')).toBe(true);
    expect(re.test('data\\a.txt.bak')).toBe(false);
    expect(maskToRegExp('a+b(1).[x]').test('A+B(1).[X]')).toBe(true);
  });

  it('normalizes archive names to backslashes', () => {
    expect(toArchiveName('/a//b\\c/')).toBe('a\\b\\c');
  });

  it('turns native and fs errors into short reasons', () => {
    expect(reason({ message: 'Failed (StormError=2 ERROR_FILE_NOT_FOUND)', code: 2, codeName: 'ERROR_FILE_NOT_FOUND' })).toBe('not found');
    expect(reason({ message: 'x', code: 1003, codeName: 'ERROR_CAN_NOT_COMPLETE' })).toBe('can not complete');
    expect(reason(Object.assign(new Error('EACCES: ...'), { code: 'EACCES' }))).toBe('permission denied');
    expect(reason(new Error('plain'))).toBe('plain');
    expect(reason({ message: 'full', code: 2, codeName: 'ERROR_FILE_NOT_FOUND' }, true)).toBe('full');
  });
});
