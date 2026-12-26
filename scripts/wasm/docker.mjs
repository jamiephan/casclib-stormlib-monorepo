// Runs the build in the pinned Emscripten image, so no local emsdk is needed.

import { spawn, spawnSync } from 'node:child_process';
import * as path from 'node:path';

// Emscripten 6.0.2 is the newest release emnapi 1.11.x works with: 6.0.3
// renamed the getUnsharedTextDecoderView macro emnapi's JS library uses.
// Keep in step with .github/workflows/build-test-wasm.yml.
const EMSDK_IMAGE =
  'emscripten/emsdk:6.0.2@sha256:644883f58ca15c38c8be59b3a727ba0eff347729bc31d50a3348a6c9ed92bc07';

const repoRoot = path.resolve(import.meta.dirname, '../..');

/** @returns {Promise<number>} the build's exit code */
export function runInDocker(pkgDir, flags) {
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
    'node', 'scripts/wasm/build.mjs', path.relative(repoRoot, pkgDir).split(path.sep).join('/'), ...flags,
  ], { stdio: 'inherit' });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}
