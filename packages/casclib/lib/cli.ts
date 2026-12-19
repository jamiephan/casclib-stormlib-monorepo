#!/usr/bin/env node
import { Command, CommanderError, Option } from 'commander';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Storage } from './storage';
import { safeDestination } from './paths';

const NAME = 'casclib';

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

/** A failure tied to a subject (storage path or file name), printed as `subject: reason`. */
export class CliError extends Error {
  constructor(readonly subject: string, readonly original: unknown) {
    super(`${subject}: ${reason(original)}`, { cause: original });
  }
}

const REASONS: Record<string, string> = {
  ERROR_FILE_NOT_FOUND: 'not found',
  ERROR_ALREADY_EXISTS: 'already exists',
  ERROR_ACCESS_DENIED: 'access denied',
  ERROR_BAD_FORMAT: 'not a CASC storage',
  ERROR_FILE_CORRUPT: 'data is corrupt',
  ERROR_FILE_ENCRYPTED: 'encrypted (decryption key not available)',
  ERROR_DISK_FULL: 'disk full',
  ERROR_NOT_SUPPORTED: 'not supported',
  ERROR_NETWORK_NOT_AVAILABLE: 'network not available',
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

/** Print `casclib: subject: reason` on stderr; the subject is untrusted and escaped. */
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

/** Buffers small writes so listing millions of names is not one syscall per line. */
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
 * Compile a wildcard mask with the same semantics as CascLib's native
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
// Opening storage
// ---------------------------------------------------------------------------

interface SourceOptions {
  online?: boolean;
  region?: string;
  cache?: string;
  cdn?: string;
}

export const DEFAULT_REGION = 'us';
export const DEFAULT_CDN = 'http://us.patch.battle.net:1119';
const ONLINE_OPTIONS = ['region', 'cache', 'cdn'] as const;

/** Default download cache for online storage: `$CASCLIB_CACHE_DIR`, else `<temp>/casclib`. */
export function defaultCacheDir(env: NodeJS.ProcessEnv = process.env, tmp: string = os.tmpdir()): string {
  return env.CASCLIB_CACHE_DIR || path.join(tmp, 'casclib');
}

/** --region/--cache/--cdn given on the command line (not left at their defaults). */
function explicitOnlineOptions(command: Command): string[] {
  return ONLINE_OPTIONS.filter(name => {
    const source = command.getOptionValueSource(name);
    return source !== undefined && source !== 'default';
  });
}

/**
 * Build CascLib's `cache[*cdn]*product[*region]` connection string from the
 * CLI options. A source that already contains `*` is passed through as a raw
 * connection string.
 */
function connectionString(source: string, options: SourceOptions, command: Command): string {
  if (source.includes('*')) {
    if (explicitOnlineOptions(command).length > 0) usageError(command, '--region, --cache and --cdn cannot be combined with a raw connection string');
    return source;
  }
  const cache = options.cache ?? defaultCacheDir();
  if (cache.includes('*')) usageError(command, `cache directory must not contain '*': ${cache}`);
  fs.mkdirSync(cache, { recursive: true });
  return [cache, options.cdn, source, options.region].filter(part => part).join('*');
}

function usageError(command: Command, message: string): never {
  command.error(`error: ${message}`, { exitCode: EXIT_USAGE, code: 'casclib.usage' });
}

async function withStorage(source: string, options: SourceOptions & { listfile?: string }, command: Command, action: (storage: Storage) => Promise<void>): Promise<void> {
  if (options.listfile !== undefined) {
    // CascLib silently ignores a listfile it cannot open.
    try {
      fs.accessSync(options.listfile, fs.constants.R_OK);
    } catch (error) {
      throw new CliError(options.listfile, error);
    }
  }
  if (!options.online && explicitOnlineOptions(command).length > 0) {
    usageError(command, '--region, --cache and --cdn require --online');
  }
  const { Storage } = await import('./storage.js');
  let storage: Storage;
  try {
    storage = options.online
      ? await Storage.openOnlineAsync(connectionString(source, options, command))
      : await Storage.openAsync(source);
  } catch (error) {
    if (error instanceof CommanderError) throw error;
    throw new CliError(source, error);
  }
  try {
    await action(storage);
  } finally {
    storage.close();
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
// Commands
// ---------------------------------------------------------------------------

type ListOptions = SourceOptions & FilterOptions & { listfile?: string; long?: boolean; json?: boolean; jsonLines?: boolean };

export function createCli(): Command {
  const program = new Command()
    .name(NAME)
    .description('Inspect and extract local or online CASC storage')
    .version(require('../package.json').version, '-V, --version', 'Show the version number')
    .helpOption('-h, --help', 'Show help')
    .helpCommand('help [command]', 'Show help for a command')
    .option('-v, --verbose', 'List processed files and show full error details')
    .exitOverride()
    .showHelpAfterError(`(run '${NAME} <command> --help' for usage)`);

  const verbose = (command: Command): boolean => Boolean(command.optsWithGlobals().verbose);

  const command = (name: string, description: string): Command => program.command(name)
    .description(description)
    .argument('<storage>', 'Storage directory, or a product code (e.g. hero) with --online')
    .option('--online', 'Open from Blizzard\'s CDN instead of a local directory')
    .addOption(new Option('--region <code>', 'Online region, e.g. us, eu, kr').default(DEFAULT_REGION))
    .addOption(new Option('--cache <dir>', 'Online download cache').default(defaultCacheDir(), '$CASCLIB_CACHE_DIR or <temp>/casclib'))
    .addOption(new Option('--cdn <url>', 'Online CDN server').default(DEFAULT_CDN))
    .allowExcessArguments(false);

  const filters = (cmd: Command): Command => cmd
    .addOption(new Option('-m, --mask <pattern>', 'Only files matching a wildcard pattern; repeatable, quote it').argParser(collectMask).default(ALL_FILES, '* (all files)'))
    .option('-x, --exclude <pattern>', 'Skip files matching a wildcard pattern; repeatable', collect)
    .option('--listfile <path>', 'External listfile used to resolve file names');

  command('info', 'Show the product, build number and file count')
    .option('--json', 'Print as JSON')
    .action(async (source: string, options: SourceOptions & { json?: boolean }, cmd: Command) => {
      await withStorage(source, options, cmd, async storage => {
        const info = { ...storage.getProductInfo(), fileCount: storage.getTotalFileCount() };
        await writeOutput(options.json
          ? `${JSON.stringify(info, null, 2)}\n`
          : table([['Product', info.codeName], ['Build', info.buildNumber], ['Files', info.fileCount]]));
      });
    });

  filters(command('list', 'List files'))
    .option('-l, --long', 'Show file sizes')
    .addOption(new Option('--json', 'Print a JSON array of { name, size }').conflicts('long'))
    .addOption(new Option('--json-lines', 'Print one JSON object per line (NDJSON)').conflicts(['json', 'long']))
    .action(async (source: string, options: ListOptions, cmd: Command) => {
      await withStorage(source, options, cmd, async storage => {
        const { pattern, included, excluded } = selection(options);
        const out = new Output();
        let count = 0;
        if (options.json) await out.text('[');
        for (const entry of storage.files(pattern, options.listfile)) {
          const name = entry.fileName;
          if (!included(name) || excluded(name)) continue;
          const item = { name, size: entry.fileSize };
          if (options.json) await out.text(`${count ? ',' : ''}\n  ${JSON.stringify(item)}`);
          else if (options.jsonLines) await out.text(`${JSON.stringify(item)}\n`);
          else if (options.long) await out.text(`${String(item.size).padStart(12)}  ${escapeControlChars(name)}\n`);
          else await out.text(`${escapeControlChars(name)}\n`);
          count++;
        }
        if (options.json) await out.text(count ? '\n]\n' : ']\n');
        await out.flush();
      });
    });

  command('cat', 'Write a file\'s raw contents to stdout')
    .argument('<file>', 'File name within the storage')
    .action(async (source: string, filename: string, options: SourceOptions, cmd: Command) => {
      await withStorage(source, options, cmd, async storage => {
        let data: Buffer;
        try {
          data = await storage.readFileAsync(filename);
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
      await withStorage(source, options, cmd, async storage => {
        const names = selectNames(files, options, pattern => Array.from(storage.files(pattern, options.listfile), entry => entry.fileName));
        const failed = await extractEntries(names, name => storage.readFileAsync(name), options, verbose(cmd));
        if (failed > 0) throw new ExitStatus(EXIT_FAILURE);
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
  // `casclib list … | head`: a closed pipe is a normal way to stop reading.
  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') process.exit(0);
    throw error;
  });
  void main();
}
