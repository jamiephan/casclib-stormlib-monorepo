// <pkg>/upstream-patches/*.patch is the WebAssembly support proposed to
// CascLib/StormLib. It is applied to the submodule only while building, so the
// submodule stays at its pinned commit and native builds see upstream's code.
// Delete a patch once upstream has merged it and the submodule is bumped.

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

function gitApply(cwd, patch, ...flags) {
  // safe.directory: inside the docker image the bind mount has another owner.
  const r = spawnSync('git', ['-c', 'safe.directory=*', 'apply', '--whitespace=nowarn', ...flags, patch], { cwd, encoding: 'utf8' });
  return { ok: r.status === 0, stderr: r.stderr };
}

/** Runs `fn` with the patches applied to the only submodule under sourceDir/thirdparty. */
export async function withUpstreamPatches(patchDir, sourceDir, fn) {
  const thirdparty = path.join(sourceDir, 'thirdparty');
  const libs = fs.readdirSync(thirdparty);
  if (libs.length !== 1) throw new Error(`expected one submodule in ${thirdparty}, found: ${libs.join(', ')}`);
  const libDir = path.join(thirdparty, libs[0]);
  const patches = fs.existsSync(patchDir)
    ? fs.readdirSync(patchDir).filter((f) => f.endsWith('.patch')).sort().map((f) => path.join(patchDir, f))
    : [];

  const applied = [];
  try {
    for (const patch of patches) {
      applyPatch(libDir, patch);
      applied.push(patch);
    }
    return await fn();
  } finally {
    for (const patch of applied.reverse()) {
      const r = gitApply(libDir, patch, '--reverse');
      if (!r.ok) console.error(`wasm: could not revert ${patch}:\n${r.stderr}`);
    }
  }
}

/** A patch an interrupted build left behind is accepted, and reverted with the others. */
function applyPatch(libDir, patch) {
  const name = path.basename(patch);
  const r = gitApply(libDir, patch);   // all or nothing: a failed apply changes no file
  if (r.ok) {
    console.log(`wasm: applied ${name}`);
    return;
  }
  if (gitApply(libDir, patch, '--check', '--reverse').ok) {
    console.log(`wasm: ${name} was left applied by an interrupted build`);
    return;
  }
  throw new Error(`${name} does not apply to ${libDir}; refresh it against the submodule ` +
    `(or delete it if upstream merged it)\n${r.stderr}`);
}
