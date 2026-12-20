#!/usr/bin/env node
// Builds a package's N-API addon to WebAssembly with Emscripten + emnapi.
//
//   node scripts/build-wasm.mjs packages/stormlib [--no-threads] [--web] [--debug] [--docker]
//
// --web builds for browsers instead, into <pkg>/prebuilds/wasm32-web/: async
// compilation and an in-memory filesystem (Emscripten MEMFS, exported as
// Module.FS) in place of NODERAWFS. It keeps pthreads (node-addon-api has no
// AsyncWorker without them), so the page must be cross-origin isolated
// (COOP: same-origin + COEP: require-corp) for SharedArrayBuffer. Same objects
// as the Node build; only the link differs. WORKERFS is linked too, for
// mounting picked files without copying them. Only the raw binding is usable
// there; the lib/ wrapper classes need Node. See examples/wasm/web/.
//
// --docker re-runs this script inside EMSDK_IMAGE (repo mounted at /src), so no
// local emsdk is needed. Keep EMSDK_IMAGE in step with the wasm job in
// .github/workflows/build-test.yml.
//
// binding.gyp stays the single source list: this reads its target, applies the
// OS=="emscripten" condition (defines, sources, sources!), and ignores the
// other platform conditions. Output goes to <pkg>/prebuilds/wasm32/<name>.js +
// <name>.wasm, beside prebuildify's native prebuilds. node-gyp-build ignores
// that directory (its tuple parser wants "<platform>-<arch>"), and
// lib/bindings.ts loads it when no native build matches.
//
// Needs Emscripten on PATH (emsdk activated) or EMCC/EMXX pointing at it.

import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// Emscripten 6.0.2 is the newest release emnapi 1.11.x works with: 6.0.3
// renamed the getUnsharedTextDecoderView macro emnapi's JS library uses.
const EMSDK_IMAGE =
  'emscripten/emsdk:6.0.2@sha256:644883f58ca15c38c8be59b3a727ba0eff347729bc31d50a3348a6c9ed92bc07';

const repoRoot = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const pkgDir = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const web = args.includes('--web');
const threads = !args.includes('--no-threads');
const debug = args.includes('--debug');

if (args.includes('--docker')) {
  const rel = path.relative(repoRoot, pkgDir).split(path.sep).join('/');
  // The container's git must convert line endings like the host's did when it
  // checked the submodules out (core.autocrlf=true on Windows gives CRLF
  // working trees), or the upstream patches don't match and their revert
  // rewrites files with LF.
  const autocrlf = spawnSync('git', ['config', 'core.autocrlf'], { cwd: repoRoot, encoding: 'utf8' })
    .stdout.trim() || 'false';
  const child = spawn('docker', [
    'run', '--rm', '-v', `${repoRoot}:/src`, '-w', '/src',
    '-e', 'GIT_CONFIG_COUNT=1', '-e', 'GIT_CONFIG_KEY_0=core.autocrlf', '-e', `GIT_CONFIG_VALUE_0=${autocrlf}`,
    EMSDK_IMAGE,
    'node', 'scripts/build-wasm.mjs', rel || '.', ...args.filter((a) => a.startsWith('--') && a !== '--docker'),
  ], { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 1));
  await new Promise(() => {});
}

const require = createRequire(path.join(pkgDir, 'package.json'));
const isWin = process.platform === 'win32';
const EMCC = process.env.EMCC ?? (isWin ? 'emcc.bat' : 'emcc');
const EMXX = process.env.EMXX ?? (isWin ? 'em++.bat' : 'em++');

// --- binding.gyp ------------------------------------------------------------

function readGyp(file) {
  // gyp files are Python literals: strip '#' comment lines, then it is JSON.
  const text = fs.readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
  return JSON.parse(text);
}

function resolveTarget(gyp) {
  if (gyp.targets.length !== 1) throw new Error('expected exactly one gyp target');
  const t = gyp.targets[0];
  const sources = [...t.sources];
  const defines = [...(t.defines ?? [])];
  let excluded = [];
  for (const [cond, then] of t.conditions ?? []) {
    if (cond !== "OS=='emscripten'") continue;
    sources.push(...(then.sources ?? []));
    defines.push(...(then.defines ?? []));
    excluded = excluded.concat(then['sources!'] ?? []);
  }
  for (const key of Object.keys(t)) {
    if (!['target_name', 'sources', 'include_dirs', 'defines', 'conditions', 'cflags!', 'cflags_cc!'].includes(key)) {
      throw new Error(`binding.gyp key "${key}" is not understood by build-wasm.mjs`);
    }
  }
  const includeDirs = (t.include_dirs ?? []).map((dir) =>
    // The only command expansion in our gyp files is node-addon-api's include
    // dir (its own include_dir is relative to process.cwd(), so resolve it).
    dir.startsWith('<!') ? path.dirname(require.resolve('node-addon-api/package.json')) : dir);
  return {
    name: t.target_name,
    sources: sources.filter((s) => !excluded.includes(s)),
    defines,
    includeDirs,
  };
}

// --- upstream patches -----------------------------------------------------------

// <pkg>/upstream-patches/*.patch (the WebAssembly support proposed to
// upstream) are applied to the package's thirdparty/<Lib> submodule for the
// duration of the build, then reverted, so the submodule stays at its pinned
// commit and native builds see unmodified upstream sources. A patch that is
// already applied (e.g. after an interrupted build) is left as is.
// Drop a patch here once upstream has merged it and the submodule is bumped.

function git(cwd, argv) {
  // safe.directory: inside the docker image the bind mount has another owner.
  return spawnSync('git', ['-c', 'safe.directory=*', ...argv], { cwd, encoding: 'utf8' });
}

function applyUpstreamPatches() {
  const patchDir = path.join(pkgDir, 'upstream-patches');
  if (!fs.existsSync(patchDir)) return [];
  const libs = fs.readdirSync(path.join(pkgDir, 'thirdparty'));
  if (libs.length !== 1) throw new Error(`expected one submodule under thirdparty/, found: ${libs.join(', ')}`);
  const libDir = path.join(pkgDir, 'thirdparty', libs[0]);
  const applied = [];
  for (const name of fs.readdirSync(patchDir).filter((f) => f.endsWith('.patch')).sort()) {
    const patch = path.join(patchDir, name);
    if (git(libDir, ['apply', '--check', patch]).status === 0) {
      const r = git(libDir, ['apply', '--whitespace=nowarn', patch]);
      if (r.status !== 0) throw new Error(`git apply ${name} failed:\n${r.stderr}`);
      applied.push({ libDir, patch });
      console.log(`build-wasm: applied ${name}`);
    } else if (git(libDir, ['apply', '--check', '--reverse', patch]).status === 0) {
      console.log(`build-wasm: ${name} already applied, leaving it in place`);
    } else {
      revertUpstreamPatches(applied);
      throw new Error(`${name} does not apply to ${path.relative(repoRoot, libDir)}; ` +
        'refresh it against the submodule (or delete it if upstream merged it)');
    }
  }
  return applied;
}

function revertUpstreamPatches(applied) {
  for (const { libDir, patch } of [...applied].reverse()) {
    const r = git(libDir, ['apply', '--reverse', '--whitespace=nowarn', patch]);
    if (r.status !== 0) console.error(`build-wasm: could not revert ${patch}:\n${r.stderr}`);
  }
}

// --- process helpers ----------------------------------------------------------

function run(cmd, argv) {
  return new Promise((resolve, reject) => {
    // .bat wrappers need a shell on Windows; no argument here contains shell
    // metacharacters (lists use the comma form, not JSON).
    const child = spawn(cmd, argv, { cwd: pkgDir, stdio: 'inherit', shell: isWin });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`)));
  });
}

async function pool(items, limit, fn) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  });
  await Promise.all(workers);
}

// An object is reused only if it is newer than its source and every header
// in its depfile (-MMD), so a patched header rebuilds everything including it.
function upToDate(obj, src) {
  const dep = `${obj}.d`;
  if (!fs.existsSync(obj) || !fs.existsSync(dep)) return false;
  const built = fs.statSync(obj).mtimeMs;
  const inputs = fs.readFileSync(dep, 'utf8').replace(/\\\r?\n/g, ' ')
    .split(/:\s/).slice(1).join(' ').trim().split(/(?<!\\)\s+/)
    .map((p) => p.replace(/\\ /g, ' '));
  return [src, ...inputs].map((p) => path.resolve(pkgDir, p))
    .every((p) => fs.existsSync(p) && fs.statSync(p).mtimeMs < built);
}

// --- build ------------------------------------------------------------------

const target = resolveTarget(readGyp(path.join(pkgDir, 'binding.gyp')));
const emnapiDir = path.dirname(require.resolve('emnapi/package.json'));
const emnapiConfig = require('emnapi').requiredConfig.emscripten.settings;
const objDir = path.join(pkgDir, 'build', 'wasm32', threads ? 'mt' : 'st');
const outDir = path.join(pkgDir, 'prebuilds', web ? 'wasm32-web' : 'wasm32');

const common = [
  debug ? '-O0' : '-O3',
  ...(debug ? ['-g'] : []),
  ...(threads ? ['-pthread'] : []),
  '-DBUILDING_NODE_EXTENSION',
  `-DNODE_GYP_MODULE_NAME=${target.name}`,
  ...target.defines.map((d) => `-D${d}`),
  `-I${path.join(emnapiDir, 'include', 'node')}`,
  ...target.includeDirs.map((d) => `-I${path.resolve(pkgDir, d)}`),
];

const objects = [];
const jobs = target.sources.map((src) => {
  const obj = path.join(objDir, src.replace(/\.(c|cpp)$/, '.o'));
  objects.push(obj);
  const isC = src.endsWith('.c');
  return { src, obj, isC };
});

const appliedPatches = applyUpstreamPatches();
try {
  console.log(`build-wasm: ${target.name} (${threads ? 'pthreads' : 'single-thread'}), ${jobs.length} sources`);
  await pool(jobs, os.availableParallelism(), async ({ src, obj, isC }) => {
    const srcPath = path.join(pkgDir, src);
    if (upToDate(obj, srcPath)) return;
    fs.mkdirSync(path.dirname(obj), { recursive: true });
    await run(isC ? EMCC : EMXX, [
      ...common,
      ...(isC ? [] : ['-std=c++17']),
      // Upstream code is warning-heavy; keep the output readable.
      '-Wno-everything',
      '-MMD', '-MF', `${obj}.d`,
      '-c', srcPath, '-o', obj,
    ]);
  });

  fs.mkdirSync(outDir, { recursive: true });
  const nodeSettings = {
    // The binding is require()d synchronously, so the module must be ready when
    // the factory returns: compile synchronously and don't wait on a worker pool
    // (emnapi's pthread pool spawns workers lazily on first async work).
    WASM_ASYNC_COMPILATION: '0',
    ENVIRONMENT: threads ? 'node,worker' : 'node',
    NODERAWFS: '1',
  };
  const webSettings = {
    // The page awaits the factory, so the default async compilation is fine
    // (browsers refuse large synchronous compiles on the main thread).
    ENVIRONMENT: 'web,worker',
    FORCE_FILESYSTEM: '1',
    EXPORTED_RUNTIME_METHODS: [...emnapiConfig.EXPORTED_RUNTIME_METHODS, 'FS'],
  };
  const settings = {
    ...emnapiConfig,
    ...(web ? webSettings : nodeSettings),
    MODULARIZE: '1',
    EXPORT_NAME: `${target.name}Wasm`,
    ALLOW_MEMORY_GROWTH: '1',
    MAXIMUM_MEMORY: '4GB',
    STACK_SIZE: '2MB',
    // Node: spawn workers lazily so require() isn't held up. Browser: a Worker
    // can't start while the main thread is blocked, and emnapi's async pool
    // waits on the main thread for its threads to start, so pre-spawn them
    // (the factory's promise resolves once they are loaded). 4 = emnapi's
    // default async work pool size.
    ...(threads ? { DEFAULT_PTHREAD_STACK_SIZE: '2MB', PTHREAD_POOL_SIZE: web ? '4' : '0' } : {}),
  };
  const sflags = Object.entries(settings).map(([k, v]) =>
    `-s${k}=${Array.isArray(v) ? v.join(',') : v}`);

  await run(EMXX, [
    ...common,
    ...objects,
    `-L${path.join(emnapiDir, 'lib', 'wasm32-emscripten')}`,
    `--js-library=${path.join(emnapiDir, 'dist', 'library_napi.js')}`,
    ...sflags,
    threads ? '-lemnapi-mt' : '-lemnapi-basic',
    // WORKERFS: mount File/Blob objects (e.g. a picked game folder) without
    // copying them; reads slice the blob on demand. Only usable in a Worker.
    ...(web ? ['-lworkerfs.js'] : []),
    '-o', path.join(outDir, `${target.name}.js`),
  ]);

  console.log(`build-wasm: wrote ${path.relative(process.cwd(), outDir)}/${target.name}.{js,wasm}`);
} finally {
  revertUpstreamPatches(appliedPatches);
}
