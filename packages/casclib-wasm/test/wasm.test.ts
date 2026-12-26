/**
 * WebAssembly specifics. The rest of the suite is packages/casclib/test, which
 * vitest.config.ts runs against this package.
 */
import { describe, it, expect } from 'vitest';
import * as os from 'os';
import * as path from 'path';
import { Storage, CascError, runtime } from '@jamiephan/casclib-wasm';

const cache = path.join(os.tmpdir(), 'casclib-wasm-test');

describe('wasm build', () => {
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
