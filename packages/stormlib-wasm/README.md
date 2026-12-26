# @jamiephan/stormlib-wasm

[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fstormlib-wasm?logo=npm&label=%40jamiephan%2Fstormlib-wasm)](https://www.npmjs.com/package/@jamiephan/stormlib-wasm)

WebAssembly build of [StormLib](https://github.com/ladislav-zezula/StormLib) for Node.js and browsers: read and write MPQ archives from
classic Blizzard games.
It has the same API and command line as the native package,
[`@jamiephan/stormlib`](../stormlib/README.md).

> Experimental. Prefer the native package where it installs.

## Which package?

| | `@jamiephan/stormlib` | `@jamiephan/stormlib-wasm` |
| --- | --- | --- |
| Runs on | Node.js on Windows, macOS and Linux, x64 and arm64; elsewhere it compiles on install | Node.js on any platform, and browsers |
| Install script or compiler | Only without a prebuilt binary | Never |
| Speed | Fastest | Somewhat slower |


## Node.js

Requires Node.js 26 or later.

```bash
npm install @jamiephan/stormlib-wasm
```

```typescript
import { Archive } from '@jamiephan/stormlib-wasm';

using archive = await Archive.openAsync('./war3map.w3x');
for (const file of archive.files('*.txt')) {
  console.log(file.name, file.fileSize);
}
```

It reads and writes the host file system directly, and async methods run on worker threads.
Everything in the native package's [guide](../stormlib/docs/guide.md),
[API reference](../stormlib/docs/api.md) and [command line](../stormlib/docs/cli.md) applies.
The `runtime` export is `'wasm'` here and `'native'` there.

To use it in place of the native package without changing any import, install it under that name:

```bash
npm install @jamiephan/stormlib@npm:@jamiephan/stormlib-wasm
```

## Command Line

```bash
npx @jamiephan/stormlib-wasm --help
```

## Browsers

Browsers get the [low-level binding](../stormlib/BINDING_NAMING_CONVENTION.md), with StormLib's own function
names, not the `Archive` and `File` classes, which need Node.js.

1. Serve these files from one folder. They are in `node_modules/@jamiephan/stormlib-wasm/wasm/web/`, and
   bundlers can resolve them as `@jamiephan/stormlib-wasm/web/<file>`: `buffer-shim.js`, `emnapi.js`,
   `stormlib.js`, `stormlib.wasm`.
2. Send these headers with the page. The build uses threads, which need a cross-origin isolated page:

   ```http
   Cross-Origin-Opener-Policy: same-origin
   Cross-Origin-Embedder-Policy: require-corp
   ```
3. Load the scripts in this order (emnapi reads `globalThis.Buffer` when it loads), and copy the
   archive into the module's in-memory file system:

   ```html
   <script src="stormlib/buffer-shim.js"></script>
   <script src="stormlib/emnapi.js"></script>
   <script src="stormlib/stormlib.js"></script>
   <script>
     async function listFiles(file) {   // a File, e.g. from <input type="file">
       const Module = await stormlibWasm();
       const stormlib = Module.emnapiInit({ context: emnapi.getDefaultContext() });

       Module.FS.writeFile('/archive.mpq', new Uint8Array(await file.arrayBuffer()));
       const archive = new stormlib.Archive();
       archive.SFileOpenArchive('/archive.mpq', 0x100);   // MPQ_OPEN_READ_ONLY
       const names = archive.SFileFindFirstFile('*').map((entry) => entry.name);
       archive.SFileCloseArchive();
       return names;
     }
   </script>
   ```

   In a worker, use `importScripts()` and pass
   `stormlibWasm({ locateFile: (name) => 'stormlib/' + name })`: there, the `.wasm` is looked up
   next to the worker script by default.

Complete examples, including the server: [examples/wasm/web](../../examples/wasm/web).

## Building from source

See [WebAssembly build](../../docs/webassembly.md).

## License

MIT. The WebAssembly modules contain StormLib and emnapi, whose licenses are in `wasm/`.

## Credits

- [StormLib](https://github.com/ladislav-zezula/StormLib) by Ladislav Zezula
- [emnapi](https://github.com/toyobayashi/emnapi) by Toyobayashi
