/**
 * WebAssembly specifics. The rest of the suite is packages/casclib/test, which
 * vitest.config.ts runs against this package.
 */
import { describe, it, expect, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Storage, CascError, runtime } from '@jamiephan/casclib-wasm';

const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'casclib-wasm-test-'));
afterAll(() => fs.rmSync(cache, { recursive: true, force: true }));

describe('wasm build', () => {
  it('loads the wasm addon', () => {
    expect(runtime).toBe('wasm');
  });

  // Online storages that do open are covered by casclib's *.online-storage.test.ts.
  it('reports an unreachable CDN as a network error, on the main and on a worker thread', async () => {
    const unreachable = `${cache}*http://127.0.0.1:1*hero*us`;
    const networkError = { codeName: 'ERROR_NETWORK_NOT_AVAILABLE' };

    let error: unknown;
    try {
      Storage.openOnline(unreachable);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(CascError);
    expect(error).toMatchObject(networkError);
    await expect(Storage.openOnlineAsync(unreachable)).rejects.toMatchObject(networkError);
  });
});
