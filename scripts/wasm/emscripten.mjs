// Compile and link steps. A `project` is described in build.mjs.

import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const isWin = process.platform === 'win32';
const EMCC = process.env.EMCC ?? (isWin ? 'emcc.bat' : 'emcc');
const EMXX = process.env.EMXX ?? (isWin ? 'em++.bat' : 'em++');

// -pthread: node-addon-api's AsyncWorker (our async methods) needs real threads.
const commonFlags = (project) => [...(project.debug ? ['-O0', '-g'] : ['-O3']), '-pthread'];

/** @returns {Promise<string[]>} object files, in source order */
export async function compile(project) {
  const flags = [
    ...commonFlags(project),
    '-DBUILDING_NODE_EXTENSION',
    `-DNODE_GYP_MODULE_NAME=${project.name}`,
    ...project.defines.map((d) => `-D${d}`),
    ...project.includeDirs.map((d) => `-I${d}`),
    '-Wno-everything',   // upstream code is warning-heavy; keep the output readable
  ];
  const jobs = project.sources.map((source) => ({
    src: path.join(project.sourceDir, source),
    obj: path.join(project.objDir, source.replace(/\.(c|cpp)$/, '.o')),
  }));
  await forEachParallel(jobs, async ({ src, obj }) => {
    if (upToDate(obj, src)) return;
    fs.mkdirSync(path.dirname(obj), { recursive: true });
    const isC = src.endsWith('.c');
    await run(isC ? EMCC : EMXX, [
      ...flags, ...(isC ? [] : ['-std=c++17']), '-MMD', '-MF', `${obj}.d`, '-c', src, '-o', obj,
    ]);
  });
  return jobs.map((job) => job.obj);
}

/** @param {'node' | 'web'} target */
export async function link(project, objects, target, outFile) {
  const { emnapi } = project;
  const settings = {
    ...emnapi.settings,
    MODULARIZE: 1,
    EXPORT_NAME: `${project.name}Wasm`,
    ALLOW_MEMORY_GROWTH: 1,
    MAXIMUM_MEMORY: '4GB',
    STACK_SIZE: '2MB',
    DEFAULT_PTHREAD_STACK_SIZE: '2MB',
    ...targetSettings(target, emnapi.settings),
  };
  await run(EMXX, [
    ...commonFlags(project),
    ...objects,
    `-L${path.join(emnapi.dir, 'lib', 'wasm32-emscripten')}`,
    `--js-library=${path.join(emnapi.dir, 'dist', 'library_napi.js')}`,
    ...Object.entries(settings).map(([key, value]) => `-s${key}=${Array.isArray(value) ? value.join(',') : value}`),
    '-lemnapi-mt',
    // Mounts File/Blob objects (e.g. a picked game folder) without copying
    // them; reads slice the blob on demand. Only usable in a Worker.
    ...(target === 'web' ? ['-lworkerfs.js'] : []),
    '-o', outFile,
  ]);
}

function targetSettings(target, emnapiSettings) {
  if (target === 'node') {
    return {
      ENVIRONMENT: 'node,worker',
      NODERAWFS: 1,   // the real host filesystem
      // require() is synchronous, so the module must be ready when the factory
      // returns: compile synchronously, and spawn pthreads on first use.
      WASM_ASYNC_COMPILATION: 0,
      PTHREAD_POOL_SIZE: 0,
    };
  }
  return {
    ENVIRONMENT: 'web,worker',
    FORCE_FILESYSTEM: 1,   // in-memory filesystem, exported as Module.FS
    EXPORTED_RUNTIME_METHODS: [...emnapiSettings.EXPORTED_RUNTIME_METHODS, 'FS'],
    // A Worker can't start while its parent thread is blocked, and emnapi's
    // async pool blocks until its threads run, so they must exist beforehand.
    // 4 is emnapi's default async work pool size.
    PTHREAD_POOL_SIZE: 4,
  };
}

/** An object is reused if it is newer than its source and every header in its depfile. */
function upToDate(obj, src) {
  const dep = `${obj}.d`;
  if (!fs.existsSync(obj) || !fs.existsSync(dep)) return false;
  const built = fs.statSync(obj).mtimeMs;
  const headers = fs.readFileSync(dep, 'utf8')
    .replace(/\\\r?\n/g, ' ')              // join continuation lines
    .split(/:\s/).slice(1).join(' ').trim() // drop the "target:" part
    .split(/(?<!\\)\s+/)
    .map((p) => p.replace(/\\ /g, ' '));
  return [src, ...headers].every((p) => fs.existsSync(p) && fs.statSync(p).mtimeMs < built);
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    // .bat wrappers need a shell on Windows; no argument here contains shell
    // metacharacters (lists use the comma form, not JSON).
    const child = spawn(cmd, args, { stdio: 'inherit', shell: isWin });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

async function forEachParallel(items, fn) {
  const queue = [...items];
  const worker = async () => { while (queue.length) await fn(queue.shift()); };
  await Promise.all(Array.from({ length: os.availableParallelism() }, worker));
}
