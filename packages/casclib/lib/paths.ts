import * as path from 'path';

/**
 * Map an archive/storage file name to a destination path inside outputDir,
 * or null if the name would escape it. Names come from archive metadata and
 * are untrusted: reject `..` segments and drive letters, then verify the
 * resolved path stays under the output root (zip-slip guard).
 *
 * Internal helper shared by the wrapper's `extractFiles` and the CLI; not
 * part of the public API.
 */
export function safeDestination(outputDir: string, fileName: string): string | null {
  const parts = fileName.split(/[\\/]+/).filter(p => p && p !== '.');
  if (parts.length === 0 || parts.some(p => p === '..' || /^[a-zA-Z]:$/.test(p))) return null;
  const destination = path.resolve(outputDir, ...parts);
  const root = path.resolve(outputDir) + path.sep;
  return destination.startsWith(root) ? destination : null;
}
