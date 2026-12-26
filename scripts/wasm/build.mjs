#!/usr/bin/env node
// Builds a wasm package's N-API addon with Emscripten + emnapi. See docs/webassembly.md.
//
//   node scripts/wasm/build.mjs [packages/<lib>-wasm] [--target=node|web] [--debug] [--docker]
//
// Without --target it builds both. They share every object file; only the link
// step and the runtime files next to it differ:
//
//   <pkg>/wasm/node/  index.cjs (loader), <lib>.js, <lib>.wasm
//   <pkg>/wasm/web/   buffer-shim.js, emnapi.js, <lib>.js, <lib>.wasm
//
// Needs Emscripten on PATH (or EMCC/EMXX), or Docker with --docker.

import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readBindingGyp } from './binding-gyp.mjs';
import { runInDocker } from './docker.mjs';
import { compile, link } from './emscripten.mjs';
import { withUpstreamPatches } from './upstream-patches.mjs';

/**
 * Default export of <pkg>/wasm.config.mjs.
 * @typedef {object} WasmConfig
 * @property {string} sourcePackage  package that owns binding.gyp, src/ and thirdparty/, relative to this one
 * @property {string[]} [defines]    preprocessor defines added to those in binding.gyp
 */

const TARGETS = ['node', 'web'];
const runtimeDir = path.join(import.meta.dirname, 'runtime');

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    target: { type: 'string', multiple: true, default: TARGETS },
    debug: { type: 'boolean', default: false },
    docker: { type: 'boolean', default: false },
  },
});
const unknown = options.target.find((t) => !TARGETS.includes(t));
if (unknown) throw new Error(`unknown --target "${unknown}" (expected ${TARGETS.join(' or ')})`);
const pkgDir = path.resolve(positionals[0] ?? '.');

if (options.docker) {
  const flags = [...options.target.map((t) => `--target=${t}`), ...(options.debug ? ['--debug'] : [])];
  process.exitCode = await runInDocker(pkgDir, flags);
} else {
  await build();
}

async function build() {
  /** @type {WasmConfig} */
  const config = (await import(pathToFileURL(path.join(pkgDir, 'wasm.config.mjs')).href)).default;
  const sourceDir = path.resolve(pkgDir, config.sourcePackage);
  const require = createRequire(path.join(pkgDir, 'package.json'));
  const { name, sources, includeDirs, defines } = readBindingGyp(sourceDir, require);
  const emnapi = {
    dir: path.dirname(require.resolve('emnapi/package.json')),
    settings: require('emnapi').requiredConfig.emscripten.settings,
  };
  const project = {
    name,
    sourceDir,
    sources,
    includeDirs: [path.join(emnapi.dir, 'include', 'node'), ...includeDirs],
    defines: [...defines, ...(config.defines ?? [])],
    objDir: path.join(pkgDir, 'build', options.debug ? 'debug' : 'release'),
    debug: options.debug,
    emnapi,
  };

  await withUpstreamPatches(path.join(pkgDir, 'upstream-patches'), sourceDir, async () => {
    console.log(`wasm: compiling ${name}, ${sources.length} sources`);
    const objects = await compile(project);
    for (const target of options.target) {
      const outDir = path.join(pkgDir, 'wasm', target);
      fs.mkdirSync(outDir, { recursive: true });
      await link(project, objects, target, path.join(outDir, `${name}.js`));
      copyRuntime(target, outDir, name, require);
      console.log(`wasm: wrote ${path.relative(process.cwd(), outDir)}`);
    }
  });
  copyLicenses(sourceDir, require);
}

/** The hand-written and emnapi files that make each output folder usable by itself. */
function copyRuntime(target, outDir, name, require) {
  if (target === 'node') {
    const loader = fs.readFileSync(path.join(runtimeDir, 'node-loader.cjs'), 'utf8');
    fs.writeFileSync(path.join(outDir, 'index.cjs'), loader.replaceAll('__NAME__', name));
  } else {
    fs.copyFileSync(path.join(runtimeDir, 'buffer-shim.js'), path.join(outDir, 'buffer-shim.js'));
    fs.copyFileSync(path.join(emnapiRuntimeDir(require), 'dist', 'emnapi.iife.js'), path.join(outDir, 'emnapi.js'));
  }
}

/** The .wasm contains upstream and emnapi code, so their MIT notices ship with it. */
function copyLicenses(sourceDir, require) {
  const thirdparty = path.join(sourceDir, 'thirdparty');
  const [lib] = fs.readdirSync(thirdparty);
  fs.copyFileSync(path.join(thirdparty, lib, 'LICENSE'), path.join(pkgDir, 'wasm', `LICENSE.${lib}`));
  fs.copyFileSync(path.join(emnapiRuntimeDir(require), 'LICENSE'), path.join(pkgDir, 'wasm', 'LICENSE.emnapi'));
}

/** Its package.json is not exported, but its main file sits in the package root. */
function emnapiRuntimeDir(require) {
  return path.dirname(require.resolve('@emnapi/runtime'));
}
