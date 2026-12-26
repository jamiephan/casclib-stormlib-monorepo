// Reads the native package's binding.gyp, so the C++ sources are listed once.

import * as fs from 'node:fs';
import * as path from 'node:path';

// Compiler-specific keys that don't apply to em++. Anything else unknown
// throws, so a new gyp setting can't be dropped from the wasm build unnoticed.
const IGNORED_KEYS = ['cflags!', 'cflags_cc!', 'conditions'];
const KNOWN_KEYS = ['target_name', 'sources', 'include_dirs', 'defines', ...IGNORED_KEYS];

/**
 * @param {string} packageDir  directory containing binding.gyp
 * @param {NodeJS.Require} require  resolves node-addon-api
 * @returns {{ name: string, sources: string[], includeDirs: string[], defines: string[] }}
 *   sources are relative to packageDir, includeDirs are absolute. Platform
 *   conditions are ignored; wasm-only defines live in wasm.config.mjs.
 */
export function readBindingGyp(packageDir, require) {
  // gyp files are Python literals: without '#' comment lines, ours are JSON.
  const text = fs.readFileSync(path.join(packageDir, 'binding.gyp'), 'utf8').replace(/^\s*#.*$/gm, '');
  const { targets } = JSON.parse(text);
  if (targets.length !== 1) throw new Error('expected exactly one gyp target');
  const [target] = targets;
  const unknown = Object.keys(target).find((key) => !KNOWN_KEYS.includes(key));
  if (unknown) throw new Error(`binding.gyp key "${unknown}" is not understood by scripts/wasm/binding-gyp.mjs`);

  return {
    name: target.target_name,
    sources: target.sources,
    includeDirs: target.include_dirs.map((dir) => (
      // The only command expansion in our gyp files prints node-addon-api's include dir.
      dir.startsWith('<!') ? path.dirname(require.resolve('node-addon-api/package.json')) : path.resolve(packageDir, dir)
    )),
    defines: target.defines ?? [],
  };
}
