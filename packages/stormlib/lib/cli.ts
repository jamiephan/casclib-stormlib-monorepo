#!/usr/bin/env node
import { Command, CommanderError, InvalidArgumentError, Option } from 'commander';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Archive } from './archive';
import { safeDestination } from './paths';

const NAME = 'stormlib';

// ---------------------------------------------------------------------------
// Errors and exit status
// ---------------------------------------------------------------------------

/** Exit codes: 0 success, 1 runtime failure (incl. partial), 2 usage error. */
const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;

/** Thrown after per-file failures were already reported on stderr. */
export class ExitStatus extends Error {
  constructor(readonly exitCode: number) {
    super(`exit status ${exitCode}`);
  }
}

/** A failure tied to a subject (archive path or file name), printed as `subject: reason`. */
export class CliError extends Error {
  constructor(readonly subject: string, readonly original: unknown) {
    super(`${subject}: ${reason(original)}`, { cause: original });
  }
}

const REASONS: Record<string, string> = {
  ERROR_FILE_NOT_FOUND: 'not found',
  ERROR_ALREADY_EXISTS: 'already exists (use --force to replace)',
  ERROR_ACCESS_DENIED: 'access denied',
  ERROR_BAD_FORMAT: 'not an MPQ archive',
  ERROR_FILE_CORRUPT: 'data is corrupt',
  ERROR_FILE_ENCRYPTED: 'encrypted',
  ERROR_DISK_FULL: 'archive is full',
  ERROR_NOT_SUPPORTED: 'not supported',
  ERROR_NOT_ENOUGH_MEMORY: 'out of memory',
  ENOENT: 'no such file or directory',
  EEXIST: 'already exists (use --force to overwrite)',
  EACCES: 'permission denied',
  EPERM: 'permission denied',
  EISDIR: 'is a directory',
  ENOTDIR: 'not a directory',
  ENOSPC: 'no space left on device'
};

/**
 * Short, user-facing reason for an error. Native errors carry a `codeName`
 * (`ERROR_FILE_NOT_FOUND`), fs errors a string `code` (`ENOENT`). With
 * `verbose`, the full original message (including the native error code
 * suffix) is returned instead.
 */
export function reason(error: unknown, verbose = false): string {
  if (error instanceof CliError) return `${error.subject}: ${reason(error.original, verbose)}`;
  const e = (typeof error === 'object' && error !== null ? error : {}) as { message?: unknown; code?: unknown; codeName?: unknown };
  const message = typeof e.message === 'string' ? e.message : String(error);
  if (verbose) return message;
  if (typeof e.codeName === 'string') {
    return REASONS[e.codeName] ?? e.codeName.replace(/^ERROR_/, '').toLowerCase().replace(/_/g, ' ');
  }
  if (typeof e.code === 'string' && REASONS[e.code]) return REASONS[e.code];
  return message;
}

/** Print `stormlib: subject: reason` on stderr; the subject is untrusted and escaped. */
function report(subject: string, error: unknown, verbose: boolean): void {
  process.stderr.write(`${NAME}: ${escapeControlChars(subject)}: ${reason(error, verbose)}\n`);
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

/**
 * File names come from archive metadata and are untrusted: escape control
 * characters so a crafted name cannot inject terminal escape sequences or
 * fake extra lines into plain-text output. (JSON output is already escaped.)
 */
export function escapeControlChars(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f-\u009f]/g,
    c => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
}

function writeOutput(data: string | Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    process.stdout.write(data, error => error ? reject(error) : resolve());
  });
}

/** Buffers small writes so long listings are not one syscall per line. */
class Output {
  private chunks: string[] = [];
  private size = 0;

  async text(data: string): Promise<void> {
    this.chunks.push(data);
    this.size += data.length;
    if (this.size >= 64 * 1024) await this.flush();
  }

  async flush(): Promise<void> {
    if (this.size === 0) return;
    const data = this.chunks.join('');
    this.chunks = [];
    this.size = 0;
    await writeOutput(data);
  }
}

/** Two-column `Label:  value` block for human-readable `info` output. */
function table(rows: [string, string | number][]): string {
  const width = Math.max(...rows.map(([label]) => label.length)) + 1;
  return rows.map(([label, value]) => `${`${label}:`.padEnd(width)}  ${value}\n`).join('');
}

/** `1998471 bytes (1.9 MiB)` */
function bytes(size: number): string {
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let value = size, unit = -1;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return unit < 0 ? `${size} bytes` : `${size} bytes (${value.toFixed(1)} ${units[unit]})`;
}

// ---------------------------------------------------------------------------
// File selection (--mask / --exclude)
// ---------------------------------------------------------------------------

interface FilterOptions {
  mask?: string[];
  exclude?: string[];
}

const collect = (value: string, previous: string[] = []): string[] => [...previous, value];

/** Default for --mask (all files). The first -m replaces it instead of adding to it. */
const ALL_FILES: string[] = ['*'];
const collectMask = (value: string, previous: string[] = ALL_FILES): string[] =>
  previous === ALL_FILES ? [value] : [...previous, value];
/** Whether --mask was given (rather than left at its `*` default). */
const masked = (options: FilterOptions): boolean => options.mask !== undefined && options.mask !== ALL_FILES && options.mask.length > 0;

/**
 * Compile a wildcard mask with the same semantics as StormLib's native
 * matcher: `*` any run, `?` one character, case-insensitive, `/` and `\`
 * interchangeable, matched against the whole name.
 */
export function maskToRegExp(mask: string): RegExp {
  const source = Array.from(mask, c =>
    c === '*' ? '.*'
      : c === '?' ? '.'
        : c === '/' || c === '\\' ? '[\\\\/]'
          : c.replace(/[.+^${}()|[\]]/g, '\\$&')).join('');
  return new RegExp(`^${source}$`, 'is');
}

/**
 * Split --mask/--exclude into the pattern handed to the native enumeration
 * (a single mask is filtered natively) and JS predicates for the rest.
 */
function selection(options: FilterOptions): { pattern: string; included: (name: string) => boolean; excluded: (name: string) => boolean } {
  const masks = options.mask ?? [];
  const includes = masks.length > 1 ? masks.map(maskToRegExp) : [];
  const excludes = (options.exclude ?? []).map(maskToRegExp);
  return {
    pattern: masks.length === 1 ? masks[0] : '*',
    included: name => includes.length === 0 || includes.some(re => re.test(name)),
    excluded: name => excludes.some(re => re.test(name))
  };
}

/**
 * Names for commands taking `[files...]` plus filters: the exact names given,
 * plus every enumerated name matching --mask (or all names when neither is
 * given), minus --exclude. Throws when filters were given but nothing matched.
 */
function selectNames(files: string[], options: FilterOptions, enumerate: (pattern: string) => Iterable<string>): string[] {
  const { pattern, included, excluded } = selection(options);
  const names = new Set(files);
  if (files.length === 0 || masked(options)) {
    for (const name of enumerate(pattern)) {
      if (included(name)) names.add(name);
    }
  }
  const selected = [...names].filter(name => !excluded(name));
  if (selected.length === 0 && (masked(options) || options.exclude?.length)) throw new Error('no files matched');
  return selected;
}

// ---------------------------------------------------------------------------
// Opening archives
// ---------------------------------------------------------------------------

interface OpenOptions {
  writable?: boolean;
  /** External listfiles merged after opening, so unnamed entries get names */
  listfile?: string[];
}

async function withArchive(source: string, options: OpenOptions, action: (archive: Archive) => Promise<void>): Promise<void> {
  const { Archive } = await import('./archive.js');
  const { MPQ_OPEN_READ_ONLY } = await import('./constants.js');
  let archive: Archive;
  try {
    archive = await Archive.openAsync(source, { flags: options.writable ? 0 : MPQ_OPEN_READ_ONLY });
  } catch (error) {
    throw new CliError(source, error);
  }
  try {
    for (const listfile of options.listfile ?? []) {
      try {
        // StormLib silently ignores a listfile it cannot open.
        fs.accessSync(listfile, fs.constants.R_OK);
        archive.addListFile(listfile);
      } catch (error) {
        throw new CliError(listfile, error);
      }
    }
    await action(archive);
  } finally {
    archive.close();
  }
}

/**
 * Resolve a user-typed archive name. Classic (v1/v2) hash tables do not treat
 * `/` like `\`, so `data/a.txt` is retried as `data\a.txt` when the name
 * as typed is not in the archive.
 */
function resolveName(archive: Archive, name: string): string {
  if (!name.includes('/')) return name;
  const backslashed = name.replace(/\//g, '\\');
  try {
    return !archive.hasFile(name) && archive.hasFile(backslashed) ? backslashed : name;
  } catch {
    return name;
  }
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

interface ExtractOptions {
  output: string;
  force?: boolean;
}

/**
 * Write each named entry under `output`, preserving its directory structure.
 * Unsafe names (escaping the output directory) and existing files (without
 * `force`) are reported and skipped; a read failure never leaves a file.
 * @returns Number of entries that failed
 */
export async function extractEntries(names: string[], read: (name: string) => Promise<Buffer>, options: ExtractOptions, verbose: boolean): Promise<number> {
  const out = new Output();
  let failed = 0;
  for (const name of names) {
    try {
      const destination = safeDestination(options.output, name);
      if (!destination) throw new Error('unsafe path outside the output directory, skipped');
      if (!options.force && fs.existsSync(destination)) {
        throw Object.assign(new Error(`EEXIST: file already exists, open '${destination}'`), { code: 'EEXIST' });
      }
      const data = await read(name);
      await fs.promises.mkdir(path.dirname(destination), { recursive: true });
      // --force replaces the path (including a symlink) rather than writing through it.
      if (options.force) await fs.promises.rm(destination, { force: true });
      await fs.promises.writeFile(destination, data, { flag: 'wx' });
      if (verbose) await out.text(`${escapeControlChars(name)}\n`);
    } catch (error) {
      failed++;
      await out.flush();
      report(name, error, verbose);
    }
  }
  await out.flush();
  if (failed > 0 && names.length > 1) process.stderr.write(`${NAME}: ${failed} of ${names.length} files failed\n`);
  return failed;
}

// ---------------------------------------------------------------------------
// Adding
// ---------------------------------------------------------------------------

/** MPQ names use backslashes: `a/b\\c` → `a\\b\\c`, with empty segments dropped. */
export function toArchiveName(name: string): string {
  return name.split(/[\\/]+/).filter(Boolean).join('\\');
}

interface AddOptions {
  name?: string;
  prefix?: string;
  compression: CompressionName;
  force?: boolean;
}

/**
 * Map disk sources to archive names. A file is stored under its base name
 * (or `--name`); a directory contributes its contents recursively, named
 * relative to the directory. Everything is placed under `--prefix`.
 */
function planAdd(sources: string[], options: AddOptions, command: Command): { source: string; name: string }[] {
  if (options.name !== undefined && sources.length > 1) usageError(command, '--name requires a single source file');
  const under = (name: string): string => toArchiveName(`${options.prefix ?? ''}\\${name}`);
  const jobs: { source: string; name: string }[] = [];
  for (const source of sources) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(source);
    } catch (error) {
      throw new CliError(source, error);
    }
    if (stat.isDirectory()) {
      if (options.name !== undefined) usageError(command, '--name requires a single source file, not a directory');
      for (const entry of fs.readdirSync(source, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue; // symlinks are not followed
        const full = path.join(entry.parentPath, entry.name);
        jobs.push({ source: full, name: under(path.relative(source, full)) });
      }
    } else {
      jobs.push({ source, name: under(options.name ?? path.basename(source)) });
    }
  }
  return jobs.sort((a, b) => a.name.localeCompare(b.name));
}

const COMPRESSION = ['zlib', 'bzip2', 'lzma', 'pkware', 'none'] as const;
type CompressionName = typeof COMPRESSION[number];

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function usageError(command: Command, message: string): never {
  command.error(`error: ${message}`, { exitCode: EXIT_USAGE, code: 'stormlib.usage' });
}

function positiveInteger(value: string): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
    throw new InvalidArgumentError('Expected a positive integer.');
  }
  return number;
}

const SIGNATURE_RESULTS = ['none', 'verification failed', 'weak, valid', 'weak, INVALID', 'strong, valid', 'strong, INVALID'];
const BAD_SIGNATURES = new Set([1, 3, 5]);

type ListOptions = FilterOptions & { listfile?: string[]; long?: boolean; json?: boolean; jsonLines?: boolean };

export function createCli(): Command {
  const program = new Command()
    .name(NAME)
    .description('Inspect, extract, and modify MPQ archives')
    .version(require('../package.json').version, '-V, --version', 'Show the version number')
    .helpOption('-h, --help', 'Show help')
    .helpCommand('help [command]', 'Show help for a command')
    .option('-v, --verbose', 'List processed files and show full error details')
    .exitOverride()
    .showHelpAfterError(`(run '${NAME} <command> --help' for usage)`);

  const verbose = (command: Command): boolean => Boolean(command.optsWithGlobals().verbose);

  const command = (name: string, description: string): Command => program.command(name)
    .description(description)
    .argument('<archive>', 'MPQ archive path')
    .allowExcessArguments(false);

  const listfile = (cmd: Command): Command => cmd
    .option('--listfile <path>', 'External listfile used to resolve file names; repeatable', collect);

  const filters = (cmd: Command): Command => listfile(cmd
    .addOption(new Option('-m, --mask <pattern>', 'Only files matching a wildcard pattern; repeatable, quote it').argParser(collectMask).default(ALL_FILES, '* (all files)'))
    .option('-x, --exclude <pattern>', 'Skip files matching a wildcard pattern; repeatable', collect));

  listfile(command('info', 'Show the archive header, file count and sizes'))
    .option('--json', 'Print as JSON')
    .action(async (source: string, options: { listfile?: string[]; json?: boolean }) => {
      await withArchive(source, options, async archive => {
        const { SFileInfoClass, SIGNATURE_TYPE_WEAK, SIGNATURE_TYPE_STRONG } = await import('./constants.js');
        const raw = (infoClass: number): Buffer | null => {
          try { return archive.getFileInfo(infoClass); } catch { return null; }
        };
        const u32 = (infoClass: number): number | null => {
          const b = raw(infoClass);
          return b && b.length >= 4 ? b.readUInt32LE(0) : null;
        };
        const u64 = (infoClass: number): number | null => {
          const b = raw(infoClass);
          return b && b.length >= 8 ? Number(b.readBigUInt64LE(0)) : null;
        };
        const header = raw(SFileInfoClass.MpqHeader);
        const signatures = u32(SFileInfoClass.MpqSignatures) ?? 0;
        const stats = archive.getStats();
        const info = {
          // TMPQHeader.wFormatVersion is 0-based (0 = format 1)
          formatVersion: header && header.length >= 14 ? header.readUInt16LE(12) + 1 : null,
          headerOffset: u64(SFileInfoClass.MpqHeaderOffset),
          archiveSize: u64(SFileInfoClass.MpqArchiveSize64),
          sectorSize: u32(SFileInfoClass.MpqSectorSize),
          hashTableSize: u32(SFileInfoClass.MpqHashTableSize),
          blockTableSize: u32(SFileInfoClass.MpqBlockTableSize),
          maxFileCount: u32(SFileInfoClass.MpqMaxFileCount),
          fileCount: stats.fileCount,
          totalSize: stats.totalSize,
          compressedSize: stats.compressedSize,
          signature: [
            signatures & SIGNATURE_TYPE_WEAK ? 'weak' : '',
            signatures & SIGNATURE_TYPE_STRONG ? 'strong' : ''
          ].filter(Boolean).join('+') || 'none'
        };
        if (options.json) {
          await writeOutput(`${JSON.stringify(info, null, 2)}\n`);
          return;
        }
        const show = (value: number | null, format: (n: number) => string = String): string => value === null ? 'unknown' : format(value);
        await writeOutput(table([
          ['Format version', show(info.formatVersion)],
          ['Header offset', show(info.headerOffset)],
          ['Archive size', show(info.archiveSize, bytes)],
          ['Sector size', show(info.sectorSize, bytes)],
          ['Hash table', show(info.hashTableSize, n => `${n} entries`)],
          ['Block table', show(info.blockTableSize, n => `${n} entries`)],
          ['Max files', show(info.maxFileCount)],
          ['Files', info.fileCount],
          ['Total size', bytes(info.totalSize)],
          ['Compressed size', `${bytes(info.compressedSize)}${info.totalSize ? `, ${Math.round(info.compressedSize / info.totalSize * 100)}%` : ''}`],
          ['Signature', info.signature]
        ]));
      });
    });

  filters(command('list', 'List files'))
    .option('-l, --long', 'Show sizes and compressed sizes')
    .addOption(new Option('--json', 'Print a JSON array of { name, size, compressedSize }').conflicts('long'))
    .addOption(new Option('--json-lines', 'Print one JSON object per line (NDJSON)').conflicts(['json', 'long']))
    .action(async (source: string, options: ListOptions) => {
      await withArchive(source, options, async archive => {
        const { pattern, included, excluded } = selection(options);
        const out = new Output();
        let count = 0;
        if (options.json) await out.text('[');
        for (const entry of archive.files(pattern)) {
          if (!included(entry.name) || excluded(entry.name)) continue;
          const item = { name: entry.name, size: entry.fileSize, compressedSize: entry.compSize };
          if (options.json) await out.text(`${count ? ',' : ''}\n  ${JSON.stringify(item)}`);
          else if (options.jsonLines) await out.text(`${JSON.stringify(item)}\n`);
          else if (options.long) await out.text(`${String(item.size).padStart(12)}  ${String(item.compressedSize).padStart(12)}  ${escapeControlChars(item.name)}\n`);
          else await out.text(`${escapeControlChars(item.name)}\n`);
          count++;
        }
        if (options.json) await out.text(count ? '\n]\n' : ']\n');
        await out.flush();
      });
    });

  command('cat', 'Write a file\'s raw contents to stdout')
    .argument('<file>', 'File name within the archive')
    .action(async (source: string, filename: string) => {
      await withArchive(source, {}, async archive => {
        let data: Buffer;
        try {
          data = await archive.readFileAsync(resolveName(archive, filename));
        } catch (error) {
          throw new CliError(filename, error);
        }
        await writeOutput(data);
      });
    });

  filters(command('extract', 'Extract files into a directory, keeping their paths'))
    .argument('[files...]', 'Exact file names to extract (default: all files, or those matching --mask)')
    .option('-o, --output <dir>', 'Output directory', '.')
    .option('-f, --force', 'Overwrite existing files')
    .action(async (source: string, files: string[], options: ListOptions & ExtractOptions, cmd: Command) => {
      await withArchive(source, options, async archive => {
        const names = selectNames(files.map(name => resolveName(archive, name)), options, pattern => Array.from(archive.files(pattern), entry => entry.name));
        const failed = await extractEntries(names, name => archive.readFileAsync(name), options, verbose(cmd));
        if (failed > 0) throw new ExitStatus(EXIT_FAILURE);
      });
    });

  command('create', 'Create a new empty archive')
    .addOption(new Option('--format-version <n>', 'MPQ format version (1 is the most widely readable)').choices(['1', '2', '3', '4']).default('1'))
    .option('--max-files <n>', 'Initial file capacity; add grows it as needed', positiveInteger, 1000)
    .option('--attributes', 'Store an (attributes) file with CRC32/MD5 checksums, used by verify')
    .option('-f, --force', 'Overwrite an existing file')
    .action(async (destination: string, options: { formatVersion: string; maxFiles: number; attributes?: boolean; force?: boolean }) => {
      if (fs.existsSync(destination)) {
        if (!options.force) throw new CliError(destination, Object.assign(new Error('already exists'), { code: 'EEXIST' }));
        // SFileCreateArchive refuses an existing path, so --force removes it first (files only).
        try {
          if (!fs.lstatSync(destination).isFile()) throw Object.assign(new Error('not a regular file'), { code: 'EISDIR' });
          fs.rmSync(destination);
        } catch (error) {
          throw new CliError(destination, error);
        }
      }
      const { Archive } = await import('./archive.js');
      const constants = await import('./constants.js');
      const versions = [constants.MPQ_CREATE_ARCHIVE_V1, constants.MPQ_CREATE_ARCHIVE_V2, constants.MPQ_CREATE_ARCHIVE_V3, constants.MPQ_CREATE_ARCHIVE_V4];
      let archive: Archive;
      try {
        archive = Archive.create(destination, {
          maxFileCount: options.maxFiles,
          flags: constants.MPQ_CREATE_LISTFILE
            | (options.attributes ? constants.MPQ_CREATE_ATTRIBUTES : 0)
            | versions[Number(options.formatVersion) - 1]
        });
      } catch (error) {
        throw new CliError(destination, error);
      }
      archive.close();
    });

  command('add', 'Add files or directories to an existing archive')
    .argument('<sources...>', 'Files or directories on disk; a directory adds its contents recursively')
    .option('-n, --name <name>', 'Archive name for a single source file (default: its base name)')
    .option('-p, --prefix <dir>', 'Archive directory to add under (default: the archive root)')
    .addOption(new Option('-c, --compression <method>', 'Compression method').choices(COMPRESSION).default('zlib'))
    .option('-f, --force', 'Replace existing entries')
    .action(async (archivePath: string, sources: string[], options: AddOptions, cmd: Command) => {
      const jobs = planAdd(sources, options, cmd);
      await withArchive(archivePath, { writable: true }, async archive => {
        const constants = await import('./constants.js');
        const method = {
          zlib: constants.MPQ_COMPRESSION_ZLIB,
          bzip2: constants.MPQ_COMPRESSION_BZIP2,
          lzma: constants.MPQ_COMPRESSION_LZMA,
          pkware: constants.MPQ_COMPRESSION_PKWARE,
          none: 0
        }[options.compression];
        const flags = (method ? constants.MPQ_FILE_COMPRESS : 0) | (options.force ? constants.MPQ_FILE_REPLACEEXISTING : 0);

        // V1/V2 hash tables are fixed-size: grow up front instead of failing with "archive is full".
        // Reserve room for (listfile), (attributes) and (signature).
        const present = archive.getFileInfo(constants.SFileInfoClass.MpqNumberOfFiles)?.readUInt32LE(0) ?? 0;
        const needed = present + jobs.length + 3;
        if (needed > archive.getMaxFileCount()) {
          try {
            archive.setMaxFileCount(needed);
          } catch (error) {
            throw new CliError(archivePath, error);
          }
        }

        const out = new Output();
        let failed = 0;
        for (const { source, name } of jobs) {
          try {
            archive.addFile(source, name, { flags, compression: method, compressionNext: constants.MPQ_COMPRESSION_NEXT_SAME });
            if (verbose(cmd)) await out.text(`${escapeControlChars(name)}\n`);
          } catch (error) {
            failed++;
            await out.flush();
            report(name, error, verbose(cmd));
          }
        }
        await out.flush();
        if (failed > 0) {
          if (jobs.length > 1) process.stderr.write(`${NAME}: ${failed} of ${jobs.length} files failed\n`);
          throw new ExitStatus(EXIT_FAILURE);
        }
      });
    });

  command('remove', 'Remove files from an existing archive')
    .argument('<files...>', 'File names within the archive')
    .action(async (source: string, files: string[], _options: unknown, cmd: Command) => {
      await withArchive(source, { writable: true }, async archive => {
        const out = new Output();
        let failed = 0;
        for (const name of files) {
          try {
            archive.removeFile(resolveName(archive, name));
            if (verbose(cmd)) await out.text(`${escapeControlChars(name)}\n`);
          } catch (error) {
            failed++;
            await out.flush();
            report(name, error, verbose(cmd));
          }
        }
        await out.flush();
        if (failed > 0) throw new ExitStatus(EXIT_FAILURE);
      });
    });

  filters(command('verify', 'Check file checksums and the archive signature'))
    .argument('[files...]', 'Exact file names to verify (default: all files, or those matching --mask)')
    .action(async (source: string, files: string[], options: ListOptions, cmd: Command) => {
      await withArchive(source, options, async archive => {
        const c = await import('./constants.js');
        const problems: [number, string][] = [
          [c.VERIFY_OPEN_ERROR, 'cannot open'],
          [c.VERIFY_READ_ERROR, 'read error'],
          [c.VERIFY_FILE_SECTOR_CRC_ERROR, 'sector CRC mismatch'],
          [c.VERIFY_FILE_CHECKSUM_ERROR, 'CRC32 mismatch'],
          [c.VERIFY_FILE_MD5_ERROR, 'MD5 mismatch'],
          [c.VERIFY_FILE_RAW_MD5_ERROR, 'raw MD5 mismatch']
        ];
        const names = selectNames(files.map(name => resolveName(archive, name)), options, pattern => Array.from(archive.files(pattern), entry => entry.name));
        const out = new Output();
        let failed = 0;
        for (const name of names) {
          let result: string;
          try {
            const flags = archive.verifyFile(name, c.SFILE_VERIFY_ALL);
            result = problems.filter(([bit]) => flags & bit).map(([, text]) => text).join(', ');
          } catch (error) {
            result = reason(error, verbose(cmd));
          }
          if (result) failed++;
          if (result) await out.text(`${escapeControlChars(name)}: FAILED (${result})\n`);
          else if (verbose(cmd)) await out.text(`${escapeControlChars(name)}: OK\n`);
        }
        const signature = archive.verifyArchive();
        await out.text(`${names.length} files checked, ${failed} failed; signature: ${SIGNATURE_RESULTS[signature] ?? `unknown (${signature})`}\n`);
        await out.flush();
        if (failed > 0 || BAD_SIGNATURES.has(signature)) throw new ExitStatus(EXIT_FAILURE);
      });
    });

  return program;
}

/** Run the CLI and set the process exit code (0 ok, 1 failure, 2 usage). */
export async function main(argv: string[] = process.argv): Promise<void> {
  const program = createCli();
  if (argv.length === 2) {
    program.outputHelp();
    return;
  }
  try {
    await program.parseAsync(argv);
  } catch (error) {
    if (error instanceof CommanderError) {
      // Commander already printed the message; usage errors exit with 2.
      process.exitCode = error.exitCode === 0 ? 0 : EXIT_USAGE;
    } else if (error instanceof ExitStatus) {
      process.exitCode = error.exitCode;
    } else {
      process.stderr.write(`${NAME}: ${escapeControlChars(reason(error, Boolean(program.opts().verbose)))}\n`);
      process.exitCode = EXIT_FAILURE;
    }
  }
}

if (require.main === module) {
  // `stormlib list … | head`: a closed pipe is a normal way to stop reading.
  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') process.exit(0);
    throw error;
  });
  void main();
}
