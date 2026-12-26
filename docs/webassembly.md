# WebAssembly build

How `@jamiephan/casclib-wasm` and `@jamiephan/stormlib-wasm` are built. For how they share
sources with the native packages, see [Architecture](architecture.md). For using them, see
their READMEs ([casclib-wasm](../packages/casclib-wasm/README.md),
[stormlib-wasm](../packages/stormlib-wasm/README.md)).

## Build and test

```bash
pnpm install --ignore-scripts   # skips compiling the native addons
pnpm build:wasm --docker     # or without --docker, with Emscripten 6.0.2 on PATH
pnpm build
pnpm test:wasm
```

One package, with options:

```bash
node scripts/wasm/build.mjs packages/stormlib-wasm --docker --target=node --debug
```

## Pipeline

[Emscripten](https://emscripten.org) compiles the C++; [emnapi](https://github.com/toyobayashi/emnapi)
implements Node-API on top of it, so `src/*.cpp` is the same code as in the native addon.

| File in `scripts/wasm/` | Role |
| --- | --- |
| `build.mjs` | Entry point: options, build order, output folders |
| `docker.mjs` | Re-runs the build in the pinned Emscripten image |
| `binding-gyp.mjs` | Reads sources, include dirs and defines from the native package's `binding.gyp` |
| `upstream-patches.mjs` | Applies `upstream-patches/` during the build, then reverts them |
| `emscripten.mjs` | Compile and link steps, with the settings for each target |
| `runtime/` | Hand-written files copied into the output: Node loader, browser `Buffer` shim |
| `vitest-config.mjs` | Runs the native package's tests against the wasm build |

`binding.gyp` stays the only source list. Its platform conditions are ignored; defines that
only wasm needs are in `packages/<lib>-wasm/wasm.config.mjs`. A top-level gyp key the reader
doesn't know is an error, so new settings can't be dropped silently.

## Output

Both targets share the object files (`build/`) and differ only in the link step.

| | `wasm/node/` | `wasm/web/` |
| --- | --- | --- |
| Loaded by | `#addon`, from the package's normal entry point | The page or worker, as classic scripts |
| File system | The host's (`NODERAWFS`), including Windows drive letters | In memory (`Module.FS`), and `WORKERFS` for mounting `File` objects in a worker |
| Compilation | Synchronous, so `require()` works | Asynchronous |
| Threads | Started on first async call | 4, started before the module is ready |

Two constraints behind these settings:

- **Node:** Emscripten's module factory is an async function. With `WASM_ASYNC_COMPILATION=0`
  and `PTHREAD_POOL_SIZE=0` the module is ready before the factory's first `await`, so the
  loader reads the module object it passed in instead of awaiting.
- **Browser:** a worker can't start while its parent thread is blocked, and emnapi's async pool
  blocks until its threads run. They must exist beforehand.

## Toolchain versions

**Emscripten 6.0.2 + emnapi 1.11.3**, pinned together. Emscripten 6.0.3 renamed a macro that
emnapi 1.x uses (`getUnsharedTextDecoderView`), so linking fails with a `ReferenceError`.
Newer Emscripten needs emnapi 2.x.

To upgrade, change these together:

- the image tag and digest in `scripts/wasm/docker.mjs` and `.github/workflows/build-test-wasm.yml`
- `emnapi` and `@emnapi/runtime`, the same exact version, in both `-wasm` packages

## Upstream patches

`packages/<lib>-wasm/upstream-patches/` contains the WebAssembly support proposed to CascLib
and StormLib. The submodule stays at its pinned commit, and native builds never see the patches.

- A patch left applied by an interrupted build is recognised, and reverted by the next build.
- A patch that no longer applies fails the build. After a submodule bump, refresh it, or delete
  it if upstream has merged it.
- With `--docker`, the host's `core.autocrlf` is passed to the container. Otherwise the patches
  wouldn't match a Windows checkout.

Each folder's README explains its patches and how they were verified.

## Online storage

CascLib downloads through blocking sockets, and Emscripten's can't block. CascLib patch `0003`
(`CASCLIB_NODE_SOCKETS`, set in `wasm.config.mjs`) replaces them in Node.js: each thread that
uses the network starts a helper worker that owns its `node:net` connections, and sleeps in
`Atomics.wait()` until the helper has finished. So `openOnline()` stays synchronous, as in the
native package. HTTP, Ribbit and response parsing are still CascLib's own code.

## Limits

- **Online CASC storage works in Node.js only.** Browsers have no TCP, so opening one there
  fails with `ERROR_NOT_SUPPORTED`. See [Online storage](#online-storage).
- **Slow for millions of small results.** Every N-API call crosses into JavaScript, so listing
  all 1.6 million files of Heroes of the Storm takes about a minute (native: 12 s).
- **Browsers get the low-level binding only.** The `Storage`, `Archive` and `File` classes use
  `node:fs`.
- **4 GB of memory** at most, the wasm32 limit.
- **WASI is not a target.** The patches make the upstream libraries compile with wasi-sdk, but
  emnapi and `node:wasi` don't provide what the addon needs. See the
  [research](research/wasm-wasi-port.md).

## C++ pitfall

Return objects from an `EscapableHandleScope` with `scope.Escape(obj).As<Napi::Object>()`, never
`.ToObject()`, which creates a handle in the scope that is closing. V8 tolerates that; emnapi
returns `undefined`.
