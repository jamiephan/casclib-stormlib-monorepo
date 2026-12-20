/**
 * WebAssembly-build specifics. Runs under `pnpm test:wasm` (vitest --mode wasm,
 * which sets STORMLIB_FORCE_WASM); the rest of the suite runs unchanged there.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Archive, runtime } from '../lib';

const wasm = process.env.STORMLIB_FORCE_WASM === '1';

describe.skipIf(!wasm)('wasm build', () => {
  it('loads the wasm addon', () => {
    expect(runtime).toBe('wasm');
  });

  // Async methods run on emnapi's pthread pool; make sure they resolve and the
  // host filesystem (NODERAWFS) sees what the wasm side wrote.
  it('creates, writes and reads back an archive through the async path', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stormlib-wasm-'));
    const mpq = path.join(dir, 'test.mpq');
    try {
      const created = Archive.create(mpq, { maxFileCount: 16 });
      created.writeFile('hello.txt', Buffer.from('hello wasm'));
      created.close();
      expect(fs.statSync(mpq).size).toBeGreaterThan(0);

      const archive = await Archive.openAsync(mpq);
      try {
        expect(await archive.readFileAsync('hello.txt', 'utf8')).toBe('hello wasm');
      } finally {
        archive.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(wasm)('native build', () => {
  it('loads the native addon', () => {
    expect(runtime).toBe('native');
  });
});
