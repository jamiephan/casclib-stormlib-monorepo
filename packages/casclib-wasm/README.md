# @jamiephan/casclib-wasm

[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fcasclib-wasm?logo=npm&label=%40jamiephan%2Fcasclib-wasm)](https://www.npmjs.com/package/@jamiephan/casclib-wasm)

WebAssembly build of [CascLib](https://github.com/ladislav-zezula/CascLib) for Node.js and browsers: read CASC storage from modern Blizzard games.
It has the same API and command line as the native package,
[`@jamiephan/casclib`](../casclib/README.md).

> Experimental. Prefer the native package where it installs.

## Which package?

| | `@jamiephan/casclib` | `@jamiephan/casclib-wasm` |
| --- | --- | --- |
| Runs on | Node.js on Windows, macOS and Linux, x64 and arm64; elsewhere it compiles on install | Node.js on any platform, and browsers |
| Install script or compiler | Only without a prebuilt binary | Never |
| Speed | Fastest | Slower; listing every file of a large storage takes about 5 times as long |
| Online storage (Blizzard CDN) | Yes | In Node.js. In browsers, opening one fails with `ERROR_NOT_SUPPORTED` |

## Node.js

Requires Node.js 26 or later.

```bash
npm install @jamiephan/casclib-wasm
```

```typescript
import { Storage } from '@jamiephan/casclib-wasm';

using storage = await Storage.openAsync('/path/to/Heroes of the Storm');
for (const file of storage.files('*.txt')) {
  console.log(file.fileName, file.fileSize);
}
```

It reads and writes the host file system directly, and async methods run on worker threads.
Everything in the native package's [guide](../casclib/docs/guide.md),
[API reference](../casclib/docs/api.md) and [command line](../casclib/docs/cli.md) applies, including online
storage.
The `runtime` export is `'wasm'` here and `'native'` there.

To use it in place of the native package without changing any import, install it under that name:

```bash
npm install @jamiephan/casclib@npm:@jamiephan/casclib-wasm
```

## Command Line

```bash
npx @jamiephan/casclib-wasm --help
```

## Browsers

Browsers get the [low-level binding](../casclib/BINDING_NAMING_CONVENTION.md), with CascLib's own function
names, not the `Storage` and `File` classes, which need Node.js.

1. Serve these files from one folder. They are in `node_modules/@jamiephan/casclib-wasm/wasm/web/`, and
   bundlers can resolve them as `@jamiephan/casclib-wasm/web/<file>`: `buffer-shim.js`, `emnapi.js`,
   `casclib.js`, `casclib.wasm`.
2. Send these headers with the page. The build uses threads, which need a cross-origin isolated page:

   ```http
   Cross-Origin-Opener-Policy: same-origin
   Cross-Origin-Embedder-Policy: require-corp
   ```
3. Run CascLib in a worker. It reads files synchronously, and only workers can do that with a
   user's `File` objects. `WORKERFS` mounts them without copying, so game size doesn't matter:

   ```js
   // worker.js. Script order matters: emnapi reads globalThis.Buffer when it loads.
   importScripts('casclib/buffer-shim.js', 'casclib/emnapi.js', 'casclib/casclib.js');

   // Emscripten starts its threads from this same script; they must skip your code.
   if (self.name !== 'em-pthread') {
     self.onmessage = async ({ data: files }) => {   // [{ path: '.build.info', file: File }, ...]
       const Module = await casclibWasm({ locateFile: (name) => `casclib/${name}` });
       const casclib = Module.emnapiInit({ context: emnapi.getDefaultContext() });

       Module.FS.mkdir('/game');
       const blobs = files.map(({ path, file }) => ({ name: path, data: file }));
       Module.FS.mount(Module.FS.filesystems.WORKERFS, { blobs }, '/game');

       const storage = new casclib.Storage();
       storage.CascOpenStorage('/game', 0);
     };
   }
   ```

Complete examples, including the server: [examples/wasm/web](../../examples/wasm/web).

## Building from source

See [WebAssembly build](../../docs/webassembly.md).

## License

MIT. The WebAssembly modules contain CascLib and emnapi, whose licenses are in `wasm/`.

## Credits

- [CascLib](https://github.com/ladislav-zezula/CascLib) by Ladislav Zezula
- [emnapi](https://github.com/toyobayashi/emnapi) by Toyobayashi
