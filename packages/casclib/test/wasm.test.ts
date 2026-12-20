/**
 * WebAssembly-build specifics. Runs under `pnpm test:wasm` (vitest --mode wasm,
 * which sets CASCLIB_FORCE_WASM); skipped against the native addon.
 */
import { describe, it, expect } from 'vitest';
import * as os from 'os';
import * as path from 'path';
import { Storage, CascError, runtime } from '../lib';

const wasm = process.env.CASCLIB_FORCE_WASM === '1';
const cache = path.join(os.tmpdir(), 'casclib-wasm-test');

describe.skipIf(!wasm)('wasm build', () => {
  it('loads the wasm addon', () => {
    expect(runtime).toBe('wasm');
  });

  it('refuses online storage with ERROR_NOT_SUPPORTED', async () => {
    const expectRefused = (fn: () => unknown) => {
      try {
        fn();
      } catch (err) {
        expect(err).toBeInstanceOf(CascError);
        expect((err as CascError).codeName).toBe('ERROR_NOT_SUPPORTED');
        return;
      }
      throw new Error('expected online storage to be refused');
    };
    expectRefused(() => Storage.openOnline(`${cache}*hero`));
    expectRefused(() => Storage.openEx(`${cache}*hero`, { online: true }));
    await expect(Storage.openOnlineAsync(`${cache}*hero`)).rejects.toMatchObject({
      codeName: 'ERROR_NOT_SUPPORTED',
    });
  });
});

describe.skipIf(wasm)('native build', () => {
  it('loads the native addon', () => {
    expect(runtime).toBe('native');
  });
});
