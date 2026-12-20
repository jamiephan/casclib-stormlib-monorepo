# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository

pnpm monorepo (`pnpm-workspace.yaml` → `packages/*`) shipping Node.js N-API bindings for two C++ archive libraries by Ladislav Zezula:

- `@jamiephan/casclib` — CASC storage (modern Blizzard: WoW, D3/D4, Overwatch, SC2, HotS, WC3 Reforged)
- `@jamiephan/stormlib` — MPQ archives (classic Blizzard)

Upstream C++ sources are git submodules **inside each package**: `packages/casclib/thirdparty/CascLib` and `packages/stormlib/thirdparty/StormLib`. They are **compiled directly** by each package's `binding.gyp` (no prebuilt static lib) — every `.cpp` from upstream is listed explicitly, with package-relative paths (`thirdparty/<Lib>/src/...`). Keep them inside the package: release-please only counts changes under `packages/<pkg>/`, so a submodule bump there triggers a release, and the package `files` list ships `thirdparty/<Lib>/src/` + `LICENSE` so the from-source install fallback works.

## Setup

Submodules are required — without them the native build fails on missing `CascLib.h` / `StormLib.h`.

```bash
git submodule update --init --recursive   # if cloned without --recurse-submodules
pnpm install
pnpm run rebuild   # node-gyp compile + tsc
```

Toolchain: pnpm 12 (exact version pinned via root `packageManager` field, and recorded in the lockfile's `packageManagerDependencies`), Node ≥26 (latest LTS; CI/release use Node 26). Windows needs VS build tools; Linux needs `build-essential`, `zlib1g-dev`, `libbz2-dev`; macOS needs Xcode CLT (`xcode-select --install`) — system zlib/bzip2 are linked for stormlib.

`pnpm-workspace.yaml` sets `nodeLinker: hoisted` — pnpm flattens all deps into the root `node_modules` (npm/yarn style). No per-package `node_modules` directories (only Vitest's `.vite` cache). Don't switch to isolated linker without a reason; native addon resolution and `node -p "require('node-addon-api').include"` already work under hoisted layout. pnpm ≥11 reads only auth/registry settings from `.npmrc`, so every pnpm setting goes in `pnpm-workspace.yaml` (pnpm 12 fails on unrecognized keys there); there is no `.npmrc`.

pnpm 12 defaults `minimumReleaseAge` to 1 day: install/resolution rejects any lockfile entry published less than 24 h ago (`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`). That is a deliberate supply-chain guard. Don't disable it or add excludes; re-resolve only the flagged packages to the newest allowed version (`pnpm update <pkg…> --lockfile-only -r --depth Infinity`) or wait for the window to pass.

## Common commands

Root-level (run from repo root, fan out to all packages via `pnpm -r`):

```bash
pnpm build           # tsc only (no native recompile)
pnpm run rebuild     # node-gyp-build + tsc (use after touching src/*.cpp or binding.gyp)
pnpm test            # all packages
pnpm test:coverage   # with coverage
pnpm clean           # node-gyp clean + rimraf dist
```

Always `pnpm run rebuild`, never bare `pnpm rebuild` — `rebuild` is a pnpm built-in (re-runs dependency install scripts) that shadows the script of the same name and silently skips tsc.

Per-package (run from `packages/casclib/` or `packages/stormlib/`, or with `--filter`):

```bash
pnpm --filter @jamiephan/casclib test
pnpm --filter @jamiephan/stormlib test:coverage
pnpm --filter @jamiephan/casclib build
```

Single test file / test name (Vitest):

```bash
cd packages/casclib
npx vitest run test/hero.online-storage.test.ts
npx vitest run -t "should open online storage"
pnpm typecheck   # tsc --noEmit over test/ + lib/ (Vitest does not type-check)
```

Native-only rebuild (skip tsc):

```bash
cd packages/casclib
npx node-gyp rebuild
```

## Build pipeline (two stages)

1. **Native** (`node-gyp-build`, triggered by `install` script): compiles `src/*.cpp` + every upstream `.cpp` listed in `binding.gyp` into `build/Release/{casclib,stormlib}.node`. `pnpm run prebuildify` (`prebuildify --napi --strip --tag-libc`) produces redistributable binaries under `prebuilds/`. Don't name that script `prebuild`: pnpm treats it as a pre-hook of `build` and would recompile natively on every `pnpm build`. Runtime resolution uses `node-gyp-build` (loads prebuilt if matching arch/platform, otherwise compiles from source).
2. **TypeScript** (`tsc`): `lib/*.ts` → `dist/*.js` + `.d.ts`. Target ES2022, CommonJS, strict mode.
The packages ship CommonJS only (`.node` addons are inherently CJS). ESM consumers `import { Storage } from '@jamiephan/casclib'` straight from `dist/index.js`: Node's CJS named-export detection (cjs-module-lexer) recognises tsc's `Object.defineProperty(exports, …)` / `__exportStar` output, so no `.mjs` wrapper is generated. `import x from …` yields `module.exports`. `test/esm.test.ts` guards this from a real Node ESM context — keep `lib/index.ts` exports static (no computed `exports[name] = …`) or the lexer can't see them.

## WebAssembly fallback (experimental)

A third build of each addon: Emscripten + emnapi compile the same `src/*.cpp` + upstream sources to `prebuilds/wasm32/<pkg>.{js,wasm}`, which `lib/bindings.ts` loads when `node-gyp-build` finds no native build (or `CASCLIB_FORCE_WASM`/`STORMLIB_FORCE_WASM` is set). `runtime` (exported) says which is in use. Node-only: `NODERAWFS` gives the real host filesystem, and async methods run on emnapi's pthread pool (`libemnapi-mt`). Research and benchmarks: `docs/research/wasm-wasi-port.md`.

- Build: `pnpm build:wasm` (emcc on PATH) or `pnpm build:wasm --docker` (pinned `emscripten/emsdk` image, repo mounted at `/src`). `scripts/build-wasm.mjs` reads `binding.gyp` and applies only its `OS=='emscripten'` condition (defines, `sources`, `sources!`), so the gyp file stays the single source list. It throws on gyp keys it doesn't understand; extend it when adding some.
- Browser: `--web` links the same objects into `prebuilds/wasm32-web/<pkg>.{js,wasm}` with MEMFS (exported `Module.FS`), async compilation and `PTHREAD_POOL_SIZE=4`. The pool must be pre-spawned: a Worker can't start while the main thread blocks, and emnapi's async pool waits on it. Pages need COOP/COEP headers (pthreads → SharedArrayBuffer) and a `globalThis.Buffer` before `emnapi.js` loads. Only the raw binding works there. WORKERFS is linked as well. Demos in `examples/wasm/web/` (`serve.mjs` sends the headers): stormlib copies one archive into MEMFS. casclib runs in a Worker and mounts the picked install folder with WORKERFS, which reads `File` slices on demand with `FileReaderSync`, so a multi-GB storage is never copied. The folder comes from `showDirectoryPicker` (Chromium), or `<input webkitdirectory>` elsewhere. The mount is read-only, which needs CascLib patch 0002. Emscripten 6 spawns pthread workers from the script that loaded it (no `mainScriptUrlOrBlob`), so a worker that `importScripts` the module must skip its own code when `self.name === 'em-pthread'`. Not part of `pnpm build:wasm` or CI.
- Test: `pnpm test:wasm` = `vitest run --mode wasm` (the configs set the force env var). casclib excludes the CDN suites there; `test/wasm.test.ts` covers wasm-specific behaviour.
- Toolchain pin: **Emscripten 6.0.2 + emnapi 1.11.3**. Emscripten 6.0.3 renamed the `getUnsharedTextDecoderView` JS-library macro that emnapi 1.x uses (link fails with `ReferenceError`). Newer Emscripten needs emnapi 2.x (beta at the time). The image digest lives in `scripts/build-wasm.mjs` (`EMSDK_IMAGE`) and in the `wasm` job of `build-test.yml`. Bump both, with `emnapi`/`@emnapi/runtime` (same version in both).
- Sync load: the Emscripten factory is `async`, but with `WASM_ASYNC_COMPILATION=0` the module finishes initialising before its first `await`, so the loader reads the module object it passed in (`onRuntimeInitialized` flag) instead of awaiting. `PTHREAD_POOL_SIZE=0`: workers are spawned lazily, so nothing blocks `require()`.
- Upstream patches: before compiling, the script `git apply`s `packages/<pkg>/upstream-patches/*.patch` (the WebAssembly support proposed to CascLib/StormLib) to the package's submodule and reverts them in a `finally`, so the submodule stays at its pinned commit and native builds never see them. A patch that is already applied (interrupted build) is left in place. A patch that applies neither way fails the build: refresh it after a submodule bump, or delete it once upstream has merged it. `--docker` passes the host's `core.autocrlf` into the container (Windows checkouts are CRLF, otherwise the patches don't match). Objects are reused via `-MMD` depfiles, so a patched header rebuilds its dependents. Being under `packages/<pkg>/`, a patch change counts toward that package's release; the folder is not in `files`, so it isn't published.
- casclib online storage: the emscripten condition defines `CASCLIB_NO_SOCKETS` (added by CascLib patch 0001), which compiles `common/Sockets.cpp` as a stub, since its blocking BSD sockets can't work under Emscripten. Online opens fail with `ERROR_NOT_SUPPORTED`; patch 0002 keeps `BaseHttp_Open` from overwriting that error with `ERROR_SUCCESS`.
- `install` is `node-gyp-build || <exit 0 if prebuilds/wasm32/<pkg>.wasm exists>`, so a failed source compile doesn't fail install when the fallback ships.
- CI: `build-test.yml` job `wasm` builds in the pinned image and runs `test:wasm` on Node 26. It does not upload artifacts, so releases still publish only the 8 native targets.

## Two-layer API design

Each package exposes both layers from the same entry point (`lib/index.ts` only re-exports):

- **High-level wrapper** (`lib/storage.ts`+`lib/file.ts` for casclib, `lib/archive.ts`+`lib/file.ts` for stormlib): `Storage` / `Archive` / `File` classes with friendly camelCase methods. A wrapper is always open: the only way to get one is a static factory (`Storage.open/openAsync/openOnline/openOnlineAsync/openEx`, `Archive.open/openAsync/create`) or `new X(binding)` around an already-open binding; there is no instance `open()`, and `isOpen` only turns false after `close()`. Async variants run on worker threads (`readFileAsync`, `extractFileAsync`, ...). The two packages share one shape: `readFile(name, encoding?)` returns a Buffer, or a string when an encoding is given (`fs.readFileSync` convention); `hasFile`; `files(pattern)` / `listFiles(pattern)` / `extractFiles(dir, pattern)` take a `FilePattern` (`string` wildcard mask filtered natively, or `RegExp` tested in JS); `[Symbol.iterator]` and `[Symbol.dispose]`. Keep that shape aligned when adding methods, and prefer an options object over positional optional args. Don't add aliases or one-line convenience wrappers (`readFileAsJson`, `getTotalSize`); the redesign removed them.
- **Low-level bindings** (`lib/bindings.ts`): `CascStorageBinding` / `MPQArchiveBinding` instances exposing **exact upstream C++ function names** (`CascOpenStorage`, `SFileOpenArchive`, `CascGetFileSize64`). See `packages/*/BINDING_NAMING_CONVENTION.md`.

Other TS modules per package: `lib/errors.ts` (`CascError`/`StormError` + `invoke`/`invokeAsync` translation helpers), `lib/constants.ts` (constants). Wrapper classes implement `[Symbol.dispose]()` directly (Node ≥26 has it natively).

Errors: the native layer attaches `code` (numeric, from `GetCascError`/`SErrGetLastError`) and `codeName` (e.g. `"ERROR_FILE_NOT_FOUND"`) to every thrown error/rejection. Wrapper methods route native calls through `invoke()`/`invokeAsync()`, which rethrow as `CascError`/`StormError`. Detection in `from()` is shape-based, not `instanceof Error` — native errors come from the real Node realm and can fail `instanceof` across realms/test-runner sandboxes.

Rule when adding methods: native binding name = upstream C name (no case change, no prefix strip). Wrapper method = simplified camelCase. Helper methods that don't exist upstream (e.g., the binding's `fileExists`, `readFileAll`, `openAsync`) use camelCase in both layers. Wrapper calls go through `invoke(() => …)` / `invokeAsync(() => …)` — pass a function, so synchronous native throws (busy/not-open guards) are translated too.

Adding a new native method requires four edits in lockstep:
1. `src/*.cpp` — implement `Napi::Value` method, register via `InstanceMethod()` in `Init()`.
2. `lib/bindings.ts` — declare on the interface.
3. `lib/storage.ts` / `lib/archive.ts` / `lib/file.ts` — wrap in friendly method via `invoke()`.
4. `test/*.test.ts` — integration test.

## CLI (`lib/cli.ts`, commander)

The two `cli.ts` files deliberately share their core (errors, `Output`, `--mask`/`--exclude` selection, `extractEntries`); change both together. User docs live in each package README's "Command Line" section.

- Exit codes: 0 ok, 1 runtime failure (including partial batch failures, signalled by `ExitStatus`), 2 usage. Commander's own usage errors exit 1, so `main()` maps every non-zero `CommanderError` to 2. Our own usage errors go through `usageError()`.
- Errors print as `<cli>: <subject>: <reason>`. `reason()` maps `codeName`/fs `code` to short text, and `-v` shows the full native message. Subjects are archive names, which are untrusted, so they always go through `escapeControlChars`.
- `--mask` defaults to the `ALL_FILES` sentinel array, and the first `-m` replaces it. Use `masked(options)` (an identity check) to tell whether a mask was given. `extract a.txt` must not enumerate unless `-m` is explicit.
- casclib online options (`--region us`, `--cdn http://us.patch.battle.net:1119`, `--cache` = `$CASCLIB_CACHE_DIR` or `<tmp>/casclib`) have commander defaults. Detect explicit ones with `getOptionValueSource`, not `!== undefined`.
- Bulk extract uses `lib/paths.ts` `safeDestination` (the zip-slip guard shared with `extractFiles`; internal, not exported from `index.ts`).
- StormLib quirks the CLI works around: v1/v2 hash tables don't treat `/` as `\` (`resolveName` retries), `SFileCreateArchive` refuses an existing path (`create --force` removes it first), `SFileAddListFile`/CascLib silently ignore a missing listfile (pre-checked with `fs.accessSync`), and V1/V2 hash tables are fixed-size (`add` grows them with `setMaxFileCount`).
- Tests: stormlib `test/cli.test.ts` spawns `dist/cli.js` against real temp archives. casclib's mocks `Storage`, and its `files()` mock must apply the mask the way the native search does.

## C++ binding conventions

- Returning an object from an `EscapableHandleScope`: `return scope.Escape(obj).As<Napi::Object>();`, never `.ToObject()`. `ToObject()` creates a new handle inside the scope that is about to close. V8 tolerates that dangling handle, but emnapi (wasm) frees it and the method returns `undefined`.
- `NAPI_DISABLE_CPP_EXCEPTIONS` is set. Library failures must be thrown via `ThrowCascError(env, msg)` / `ThrowStormError(env, msg)` (defined in `src/errors.cpp` — appends the error suffix and sets `code`/`codeName` props); plain `Napi::TypeError` for argument validation. Do not use C++ `throw`.
- `src/native_handle.h` (one per package) is the shared plumbing for wrapped handles:
  - Every method starts with `if (!RequireUsable(env, isOpen && h, pendingOps, "File")) return env.Null();` — throws "X is not open" or "X has a pending async operation". `Close()`/open methods use `RequireIdle`.
  - Async methods subclass `PromiseWorker` (e.g. `OpenStorageWorker`, `MpqReadAllWorker`): implement `Execute()` (worker thread; call `Fail(msg)` on error, which captures the library error code + errno) and `Result()` (main thread; build the resolved value), then `return (new XWorker(...))->Start();`. The base owns the deferred, keeps the receiver alive, bumps the owner's `pendingOps` for the worker's lifetime, and rejects with the same `FormatCascError`/`FormatStormError` suffix the sync paths throw. Workers are `friend`s of the wrapped class to reach the raw handle.
- Native handles (storage/archive/file) require explicit `close()`. Wrappers do not auto-close; callers use `try/finally` or `using`. While an async operation runs, every other call on that same JS object (including `close()`) throws — await it first. Both upstreams reference-count, so closing a storage/archive while its files are open is safe (the files keep it alive).
- casclib `src/find.cpp`: the binding's `findFiles(mask)` returns a `Find` object that owns its own CascLib find handle (`next()`/`close()`), so searches nest; `Storage.files()` is built on it. The upstream `CascFindFirstFile`/`NextFile`/`Close` trio stays on the binding only (not wrapped) as a single cursor per storage (a new first-file call replaces the previous search).
- Platform conditionals in `binding.gyp`: Windows enables MSVC `ExceptionHandling=1` and defines `_WINDOWS`/`WIN32`; Linux uses `-std=c++17`; macOS uses libc++, deployment target 10.15. casclib bundles its own zlib (under `packages/casclib/thirdparty/CascLib/src/zlib/`) on all platforms. Never define `Z_SOLO` for it: CascLib's `CascDecompress` passes NULL `zalloc`/`zfree`, and `Z_SOLO` removes zlib's default allocators, so every `inflateInit` fails and all decompression returns `ERROR_FILE_CORRUPT` (1004) at runtime while still building fine. The mac build instead preincludes `stdio.h` (`OTHER_CFLAGS: -include stdio.h`) because the bundled zlib's `zutil.h` otherwise defines `fdopen->NULL` under Apple clang's predefined `TARGET_OS_MAC` and breaks `<stdio.h>` parsing in `zutil.c`.
- `CASCLIB_NO_AUTO_LINK_LIBRARY` prevents pragma-based linking on Windows.
- **stormlib on macOS**: `StormPort.h` auto-defines `__SYS_ZLIB` + `__SYS_BZLIB` on `__APPLE__`, so `StormCommon.h` includes `<zlib.h>` + `<bzlib.h>` (system headers). `binding.gyp` accordingly excludes bundled `zlib/*.c` + `bzip2/*.c` sources on mac and links `-lz -lbz2`. Don't re-add bundled sources to the mac branch — symbols will collide with system libs.

## Tests

Vitest (`packages/*/vitest.config.ts`); import `describe`/`it`/`expect`/`vi` from `vitest` explicitly (no globals). Test files: `packages/*/test/*.test.ts`, type-checked separately by `pnpm typecheck` (`test/tsconfig.json`), which CI runs before tests. Vitest enforces timeouts on sync tests too (Jest did not) — casclib sets `testTimeout: 60_000` for the CDN suites. To re-import a module fresh, use `vi.resetModules()` + `vi.doMock()` + `await import("../lib/x.js")`, not `require()`.

TypeScript 7 (pinned `7.1.2`): root `tsconfig.json` uses `module: node20` + `moduleResolution: node16`, still emitting CommonJS. Relative dynamic `import()` in `lib/` needs a `.js` extension (it stays a real ESM import, e.g. the lazy loads in `lib/cli.ts`).

**casclib tests hit Blizzard CDN** — `*.online-storage.test.ts` connect to live TACT product endpoints (`hero`, `s2`, `agent`, `rtro`) and download into a temp cache. They are slow and network-dependent; CI runs them on every PR. Cleanup happens in `afterEach()`.

casclib's `Storage` wraps any open `CascStorage` binding (`new Storage(binding)`, like stormlib's `Archive`). `test/fake-storage.ts` is an in-memory adapter for it; `test/storage.fake.test.ts` tests the wrapper logic (reads, iteration, extraction + path-traversal guard, info) offline through the real interface — prefer it over `vi.spyOn(storage, …)` on Storage's own methods.

stormlib tests use local MPQ fixtures under `packages/stormlib/test/files/`. `test/constants.test.ts` checks every exported constant against the same-named `#define` in the compiled `StormLib.h`, so a submodule bump that changes a value fails CI; version constants in both packages come from the native addon.

## Release workflow

`.github/workflows/release.yml` — [release-please](https://github.com/googleapis/release-please) (manifest mode, defaults), runs on every push to `master`. Config: `release-please-config.json`; current versions: `.release-please-manifest.json`.

- Commits must follow **Conventional Commits** (squash-merge PR titles). Only commits touching `packages/<pkg>/` count toward that package — this includes its upstream submodule bump (`packages/<pkg>/thirdparty/`).
- One release PR per package. Merging it creates the `<pkg>/vX.Y.Z` tag + a **draft** GitHub release (`draft` + `force-tag-creation` in the config); the workflow then builds + tests prebuilds on 8 targets via `build-test.yml` (see below) with `upload-prebuilds: true`, verifies all 8 are present (Linux files are `*.glibc.node` / `*.musl.node` via `--tag-libc`), runs `npm publish --provenance` (OIDC trusted publishing, bound to the `release.yml` filename — don't rename it), and finally sets the release title to `@jamiephan/<pkg> vX.Y.Z`, renders `.github/release-notes-template.md` (Change Log + Full Changelog compare link vs. the previous stable `<pkg>/v*` tag, then install/platforms/docs; `envsubst` vars `CHANGELOG`, `COMPARE_URL`, `PKG`, `VERSION`, `GITHUB_REPOSITORY`) around release-please's changelog, and un-drafts it.
- **Never bump versions, tag, or edit the manifest by hand.**

`.github/workflows/build-test.yml` (reusable, `workflow_call`) is the single definition of the 8-target matrix (6 OS/arch runner combos + linux musl x64/arm64 in a `docker://node:26-alpine` step, not a job `container:`, because the runner has no arm64 musl Node for JS actions) and of the build: `prebuildify && build && typecheck && <test-script>` — the same native build path that gets published. Inputs: `packages` (JSON array of package dir names), `test-script`, `upload-prebuilds` (artifacts `prebuilds-<pkg>-<job-index>`). Both `pr-test.yml` and `release.yml` call it.

`.github/workflows/pr-test.yml` (workflow name "Test") calls `build-test.yml` with `test:coverage` on every PR, push to `master`, and manual dispatch. A `changes` job (`dorny/paths-filter`) picks the packages from the diff: `packages/<pkg>/**` → that package; shared build inputs (root `package.json`, lockfile, `pnpm-workspace.yaml`/`tsconfig.json`, `.gitmodules`, `pr-test.yml`, `build-test.yml`) → both; anything else (docs, release config) → nothing. Manual dispatch tests both. Add new shared root build files to the `&shared` list there. PR runs cancel superseded runs via `concurrency`. pnpm version comes from the root `packageManager` field (pnpm/action-setup reads it); pnpm store is cached via setup-node.

`.github/dependabot.yml` keeps GitHub Actions (weekly, grouped), npm deps (monthly), and the upstream submodules (monthly) updated, with Conventional Commit prefixes (`ci`, `fix(deps)`/`chore(deps-dev)`, `feat(deps)`) so release-please classifies them.

Supply-chain pins (keep them pinned when editing workflows):
- Every third-party action is pinned to a full commit SHA with a `# vX.Y.Z` comment (`uses: actions/checkout@<sha> # v7.0.1`). Dependabot's github-actions updates bump the SHA and the comment together. Never go back to a moving tag like `@v7`.
- The musl build image is pinned by multi-arch index digest: `docker://node:<ver>-alpine<ver>@sha256:…`. Dependabot does not update `docker://` refs. Bump the tag and digest by hand, taking the digest from Docker Hub (`hub.docker.com/v2/repositories/library/node/tags/<tag>` → `digest`).
- `release.yml` installs an exact npm (`npm install -g npm@X.Y.Z`; trusted publishing needs ≥ 11.5.1), never `npm@latest`. Bump it by hand.
- pnpm comes from the exact `packageManager` version, which both `pnpm/action-setup` and the musl step (`npm install -g $PNPM_SPEC`) use.

## Files worth knowing

- `packages/*/binding.gyp` — source list, defines, platform conds. Edit when adding/removing upstream `.cpp` files.
- `packages/*/lib/bindings.ts` — raw N-API contract (TypeScript declarations of the C++ surface) + native loader.
- `packages/casclib/lib/storage.ts`, `packages/stormlib/lib/archive.ts`, `packages/*/lib/file.ts` — wrapper classes + JSDoc that drives the public API docs.
- `packages/*/lib/errors.ts` — `CascError`/`StormError` and native-error translation.
- `packages/*/lib/constants.ts` — constants (casclib re-exports from the native addon; stormlib hardcodes MPQ flags/locales/compression, checked against `StormLib.h` by `test/constants.test.ts`).
- `packages/*/src/native_handle.h` — `RequireUsable`/`RequireIdle` guards (throw coded errors: `ERROR_INVALID_HANDLE` not open, `ERROR_CAN_NOT_COMPLETE` busy, so they surface as `CascError`/`StormError`) + `PromiseWorker` base for async methods.
- `packages/*/src/errors.cpp` — `ThrowCascError`/`ThrowStormError`, `MakeCascError`/`MakeStormError`, error-name tables.
- `.github/copilot-instructions.md` — original detailed contributor guide; this file is the condensed operating manual.
