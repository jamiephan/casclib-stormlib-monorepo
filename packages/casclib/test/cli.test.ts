import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CommanderError } from 'commander';
import { createCli, DEFAULT_CDN, defaultCacheDir, ExitStatus, maskToRegExp, reason } from '../lib/cli';
import { packageRoot } from './package-root';
import { Storage } from '../lib/storage';

vi.mock('../lib/storage', () => ({
  Storage: { openAsync: vi.fn(), openOnlineAsync: vi.fn() }
}));

const cliPath = path.join(packageRoot, 'dist', 'cli.js');
const run = (...args: string[]) => spawnSync(process.execPath, [cliPath, ...args]);
const parse = (...args: string[]) => createCli().parseAsync(args, { from: 'user' });
const payload = Buffer.from([0, 255, 128, 13, 10, 42, 0]);
const entries = [
  { fileName: 'folder/data.bin', fileSize: payload.length },
  { fileName: 'folder/sub/notes.txt', fileSize: 5 },
  { fileName: 'readme.md', fileSize: 3 }
];
const storage = {
  close: vi.fn(),
  getProductInfo: vi.fn(),
  getTotalFileCount: vi.fn(),
  files: vi.fn(),
  readFileAsync: vi.fn()
};
let output: Buffer[];
let errors: string[];
let directory: string;
const stdout = () => Buffer.concat(output).toString();

beforeAll(() => {
  execFileSync(process.execPath, [path.join(path.dirname(require.resolve('typescript/package.json')), 'bin', 'tsc'), '-p', packageRoot]);
});

beforeEach(() => {
  vi.resetAllMocks();
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'casclib-cli-'));
  output = [];
  errors = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk, callback?: BufferEncoding | ((error?: Error | null) => void)) => {
    output.push(Buffer.from(chunk));
    if (typeof callback === 'function') callback();
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation(chunk => {
    errors.push(String(chunk));
    return true;
  });
  vi.mocked(Storage.openAsync).mockResolvedValue(storage as unknown as Storage);
  vi.mocked(Storage.openOnlineAsync).mockResolvedValue(storage as unknown as Storage);
  storage.getProductInfo.mockReturnValue({ codeName: 'hero', buildNumber: 123 });
  storage.getTotalFileCount.mockReturnValue(3);
  // Like CascLib, the native search applies the mask it is given.
  storage.files.mockImplementation((pattern: string = '*') => entries.filter(e => maskToRegExp(pattern).test(e.fileName)));
  storage.readFileAsync.mockImplementation(async (name: string) => name === 'folder/data.bin' ? payload : Buffer.from(name));
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(directory, { recursive: true, force: true });
});

describe('casclib CLI: conventions', () => {
  it.each([[], ['--help'], ['list', '--help'], ['help', 'extract']])('prints help for %j', (...args) => {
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
    ['unknown'], ['cat', 'storage'], ['list', 'storage', '--unknown'], ['info', 'storage', 'extra'],
    ['list', 'storage', '--json', '--long'], ['list', 'storage', '--region', 'us'],
    ['info', 'cache*hero', '--online', '--region', 'eu']
  ])('rejects invalid arguments with exit code 2: %j', (...args) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stdout.length).toBe(0);
    expect(result.stderr.toString()).toContain('error:');
    expect(result.stderr.toString()).toContain('--help');
  });

  it('reports native failures as "subject: reason", with details only under --verbose', () => {
    const missing = path.join(directory, 'missing');
    const result = run('info', missing);
    expect(result.status).toBe(1);
    expect(result.stdout.length).toBe(0);
    expect(result.stderr.toString()).toBe(`casclib: ${missing}: not found\n`);

    const verbose = run('-v', 'info', missing);
    expect(verbose.stderr.toString()).toContain('ERROR_FILE_NOT_FOUND');
    expect(verbose.stderr.toString()).not.toContain('    at ');
  });
});

describe('casclib CLI: opening', () => {
  it('opens a local storage and closes the handle', async () => {
    await parse('info', 'local-storage');
    expect(Storage.openAsync).toHaveBeenCalledWith('local-storage');
    expect(Storage.openOnlineAsync).not.toHaveBeenCalled();
    expect(storage.close).toHaveBeenCalledTimes(1);
  });

  it('builds the online connection from product, --cache, --cdn and --region', async () => {
    const cache = path.join(directory, 'cache');
    await parse('info', 'hero', '--online', '--cache', cache, '--region', 'eu');
    expect(Storage.openOnlineAsync).toHaveBeenCalledWith(`${cache}*${DEFAULT_CDN}*hero*eu`);
    expect(fs.existsSync(cache)).toBe(true);

    await parse('info', 'hero', '--online', '--cache', cache, '--cdn', 'http://cdn.example:1119');
    expect(Storage.openOnlineAsync).toHaveBeenLastCalledWith(`${cache}*http://cdn.example:1119*hero*us`);
    expect(Storage.openAsync).not.toHaveBeenCalled();
  });

  it('defaults to region us, the us patch server, and $CASCLIB_CACHE_DIR or <temp>/casclib', async () => {
    expect(DEFAULT_CDN).toBe('http://us.patch.battle.net:1119');
    const cache = path.join(directory, 'env-cache');
    vi.stubEnv('CASCLIB_CACHE_DIR', cache);
    try {
      await parse('info', 'hero', '--online');
      expect(Storage.openOnlineAsync).toHaveBeenCalledWith(`${cache}*http://us.patch.battle.net:1119*hero*us`);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(defaultCacheDir({}, 'T')).toBe(path.join('T', 'casclib'));
    expect(defaultCacheDir({ CASCLIB_CACHE_DIR: 'C' }, 'T')).toBe('C');
    expect(defaultCacheDir({})).toBe(path.join(os.tmpdir(), 'casclib'));
  });

  it('shows the defaults in help', () => {
    const help = run('list', '--help').stdout.toString().replace(/\s+/g, ' ');
    expect(help).toContain('(default: "us")');
    expect(help).toContain('(default: "http://us.patch.battle.net:1119")');
    expect(help).toContain('(default: $CASCLIB_CACHE_DIR or <temp>/casclib)');
    expect(help).toContain('(default: * (all files))');
  });

  it('passes a raw connection string through unchanged', async () => {
    await parse('info', 'cache*hero*us', '--online');
    expect(Storage.openOnlineAsync).toHaveBeenCalledWith('cache*hero*us');
  });

  it('wraps an open failure with the storage name and does not touch the storage', async () => {
    vi.mocked(Storage.openOnlineAsync).mockRejectedValue(new Error('CDN unavailable'));
    await expect(parse('info', 'cache*hero', '--online')).rejects.toThrow('cache*hero: CDN unavailable');
    expect(storage.getProductInfo).not.toHaveBeenCalled();
    expect(storage.close).not.toHaveBeenCalled();
  });
});

describe('casclib CLI: reading', () => {
  it('prints info as text and JSON', async () => {
    await parse('info', 'storage');
    expect(stdout()).toBe('Product:  hero\nBuild:    123\nFiles:    3\n');
    output = [];
    await parse('info', 'storage', '--json');
    expect(JSON.parse(stdout())).toEqual({ codeName: 'hero', buildNumber: 123, fileCount: 3 });
  });

  it('lists names, long sizes, JSON and JSON lines', async () => {
    await parse('list', 'storage');
    expect(stdout()).toBe('folder/data.bin\nfolder/sub/notes.txt\nreadme.md\n');
    output = [];
    await parse('list', 'storage', '-l');
    expect(stdout().split('\n')[0]).toMatch(/^ +7  folder\/data\.bin$/);
    output = [];
    await parse('list', 'storage', '--json');
    expect(JSON.parse(stdout())).toEqual(entries.map(e => ({ name: e.fileName, size: e.fileSize })));
    output = [];
    await parse('list', 'storage', '--json-lines');
    expect(stdout().trim().split('\n').map(line => JSON.parse(line).name)).toEqual(entries.map(e => e.fileName));
    output = [];
    storage.files.mockImplementation(() => []);
    await parse('list', 'storage', '--json');
    expect(JSON.parse(stdout())).toEqual([]);
  });

  it('lists all files by default', async () => {
    await parse('list', 'storage');
    expect(storage.files).toHaveBeenCalledWith('*', undefined);
  });

  it('hands a single mask and the listfile to the native search', async () => {
    const listfile = path.join(directory, 'names.txt');
    fs.writeFileSync(listfile, '');
    await parse('list', 'storage', '--mask', '*.bin', '--listfile', listfile);
    expect(storage.files).toHaveBeenCalledWith('*.bin', listfile);
  });

  it('rejects a listfile that cannot be read before opening', async () => {
    const missing = path.join(directory, 'missing.txt');
    await expect(parse('list', 'storage', '--listfile', missing)).rejects.toThrow(`${missing}: no such file or directory`);
    expect(Storage.openAsync).not.toHaveBeenCalled();
  });

  it('filters repeated masks and excludes in JS', async () => {
    await parse('list', 'storage', '-m', '*.bin', '-m', 'README.*');
    expect(storage.files).toHaveBeenCalledWith('*', undefined);
    expect(stdout()).toBe('folder/data.bin\nreadme.md\n');
    output = [];
    await parse('list', 'storage', '-m', 'folder\\*', '-x', '*.txt');
    expect(stdout()).toBe('folder/data.bin\n');
  });

  it('writes raw bytes to stdout', async () => {
    await parse('cat', 'storage', 'folder/data.bin');
    expect(storage.readFileAsync).toHaveBeenCalledWith('folder/data.bin');
    expect(Buffer.concat(output)).toEqual(payload);
    expect(storage.close).toHaveBeenCalledTimes(1);
  });

  it('names the file when cat fails', async () => {
    storage.readFileAsync.mockRejectedValue({ message: 'x', code: 2, codeName: 'ERROR_FILE_NOT_FOUND' });
    await expect(parse('cat', 'storage', 'missing')).rejects.toThrow('missing: not found');
    expect(storage.close).toHaveBeenCalledTimes(1);
  });
});

describe('casclib CLI: extract', () => {
  it('extracts everything into --output, keeping paths', async () => {
    await parse('extract', 'storage', '-o', directory);
    expect(fs.readFileSync(path.join(directory, 'folder', 'data.bin'))).toEqual(payload);
    expect(fs.readFileSync(path.join(directory, 'folder', 'sub', 'notes.txt'), 'utf8')).toBe('folder/sub/notes.txt');
    expect(fs.existsSync(path.join(directory, 'readme.md'))).toBe(true);
    expect(stdout()).toBe('');
  });

  it('lists extracted files with --verbose', async () => {
    await parse('extract', 'storage', '-o', directory, '-m', '*.md', '--verbose');
    expect(stdout()).toBe('readme.md\n');
  });

  it('extracts exact names without enumerating, unless a mask is also given', async () => {
    await parse('extract', 'storage', 'unlisted/name.bin', '-o', directory);
    expect(storage.files).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(directory, 'unlisted', 'name.bin'), 'utf8')).toBe('unlisted/name.bin');

    await parse('extract', 'storage', 'unlisted/name.bin', '-m', '*.md', '-o', directory, '-f');
    expect(storage.files).toHaveBeenCalledWith('*.md', undefined);
    expect(fs.existsSync(path.join(directory, 'readme.md'))).toBe(true);
  });

  it('reports when a filter matched nothing', async () => {
    await expect(parse('extract', 'storage', '-m', '*.missing', '-o', directory)).rejects.toThrow('no files matched');
  });

  it('never overwrites without --force, and replaces with it', async () => {
    const destination = path.join(directory, 'readme.md');
    fs.writeFileSync(destination, 'keep');
    await expect(parse('extract', 'storage', 'readme.md', '-o', directory)).rejects.toBeInstanceOf(ExitStatus);
    expect(errors.join('')).toBe('casclib: readme.md: already exists (use --force to overwrite)\n');
    expect(fs.readFileSync(destination, 'utf8')).toBe('keep');
    expect(storage.readFileAsync).not.toHaveBeenCalled();

    await parse('extract', 'storage', 'readme.md', '-o', directory, '-f');
    expect(fs.readFileSync(destination, 'utf8')).toBe('readme.md');
  });

  it('skips unsafe names and failed reads, extracts the rest, then fails', async () => {
    storage.files.mockImplementation(() => [{ fileName: '../escape.txt' }, { fileName: 'broken.bin' }, { fileName: 'readme.md' }]);
    storage.readFileAsync.mockImplementation(async (name: string) => {
      if (name === 'broken.bin') throw new Error('Read failed');
      return Buffer.from(name);
    });
    const output = path.join(directory, 'out');
    await expect(parse('extract', 'storage', '-o', output)).rejects.toBeInstanceOf(ExitStatus);
    expect(errors.join('')).toBe(
      'casclib: ../escape.txt: unsafe path outside the output directory, skipped\n' +
      'casclib: broken.bin: Read failed\n' +
      'casclib: 2 of 3 files failed\n');
    expect(fs.existsSync(path.join(directory, 'escape.txt'))).toBe(false);
    expect(fs.existsSync(path.join(output, 'broken.bin'))).toBe(false);
    expect(fs.readFileSync(path.join(output, 'readme.md'), 'utf8')).toBe('readme.md');
    expect(storage.close).toHaveBeenCalledTimes(1);
  });
});

describe('casclib CLI: helpers', () => {
  it('compiles masks like CascLib: case-insensitive, either separator, whole name', () => {
    const re = maskToRegExp('Data/*.t?t');
    expect(re.test('data\\sub\\a.txt')).toBe(true);
    expect(re.test('DATA/a.TXT')).toBe(true);
    expect(re.test('data/a.txt.bak')).toBe(false);
  });

  it('turns native and fs errors into short reasons', () => {
    expect(reason({ message: 'x (CascError=2 ERROR_FILE_NOT_FOUND)', code: 2, codeName: 'ERROR_FILE_NOT_FOUND' })).toBe('not found');
    expect(reason({ message: 'x', code: 1, codeName: 'ERROR_FILE_ENCRYPTED' })).toBe('encrypted (decryption key not available)');
    expect(reason({ message: 'x', code: 1003, codeName: 'ERROR_CAN_NOT_COMPLETE' })).toBe('can not complete');
    expect(reason(new Error('plain'))).toBe('plain');
    expect(reason({ message: 'full', code: 2, codeName: 'ERROR_FILE_NOT_FOUND' }, true)).toBe('full');
  });

  it('usage errors are CommanderErrors carrying exit code 2', async () => {
    const error = await parse('list', 'storage', '--cdn', 'x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CommanderError);
    expect((error as CommanderError).exitCode).toBe(2);
  });
});
