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
pnpm run rebuild   # node-gyp compile + tsc + ESM wrapper
```

Toolchain: pnpm 10 (version pinned via root `packageManager` field), Node ≥26 (latest LTS; CI/release use Node 26). Windows needs VS build tools; Linux needs `build-essential`, `zlib1g-dev`, `libbz2-dev`; macOS needs Xcode CLT (`xcode-select --install`) — system zlib/bzip2 are linked for stormlib.

`.npmrc` sets `node-linker=hoisted` — pnpm flattens all deps into the root `node_modules` (npm/yarn style). No per-package `node_modules` directories. Don't switch to isolated linker without a reason; native addon resolution and `node -p "require('node-addon-api').include"` already work under hoisted layout.

## Common commands

Root-level (run from repo root, fan out to all packages via `pnpm -r`):

```bash
pnpm build           # tsc + generate-esm only (no native recompile)
pnpm run rebuild     # node-gyp-build + tsc + ESM (use after touching src/*.cpp or binding.gyp)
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

## Build pipeline (three stages)

1. **Native** (`node-gyp-build`, triggered by `install` script): compiles `src/*.cpp` + every upstream `.cpp` listed in `binding.gyp` into `build/Release/{casclib,stormlib}.node`. `pnpm run prebuildify` (`prebuildify --napi --strip --tag-libc`) produces redistributable binaries under `prebuilds/`. Don't name that script `prebuild`: pnpm treats it as a pre-hook of `build` and would recompile natively on every `pnpm build`. Runtime resolution uses `node-gyp-build` (loads prebuilt if matching arch/platform, otherwise compiles from source).
2. **TypeScript** (`tsc`): `lib/*.ts` → `dist/*.js` + `.d.ts`. Target ES2022, CommonJS, strict mode.
3. **ESM wrapper** (`scripts/generate-esm.js`): introspects exported names from `dist/index.js`, emits `dist/index.mjs` using `createRequire(import.meta.url)('./index.js')` and re-exports every named binding. `package.json` `exports` map routes `import` → `.mjs`, `require` → `.js`. Reason: `.node` addons are inherently CJS; this avoids dual compilation.

If you change exports in `lib/index.ts`, re-run `pnpm build` so `.mjs` regenerates — stale ESM wrappers cause silent missing exports.

## Two-layer API design

Each package exposes both layers from the same entry point (`lib/index.ts` only re-exports):

- **High-level wrapper** (`lib/storage.ts`+`lib/file.ts` for casclib, `lib/archive.ts`+`lib/file.ts` for stormlib): `Storage` / `Archive` / `File` classes with friendly camelCase methods, static factories that return opened handles (`Storage.open(...)`, `Archive.create(...)`), Promise-based async variants (`openAsync`, `readFileAsync`, `extractFileAsync`), lazy iteration (`storage.files(mask)`, `Symbol.iterator`), and `Symbol.dispose` support.
- **Low-level bindings** (`lib/bindings.ts`): `CascStorageBinding` / `MPQArchiveBinding` instances exposing **exact upstream C++ function names** (`CascOpenStorage`, `SFileOpenArchive`, `CascGetFileSize64`). See `packages/*/BINDING_NAMING_CONVENTION.md`.

Other TS modules per package: `lib/errors.ts` (`CascError`/`StormError` + `invoke`/`invokeAsync` translation helpers), `lib/constants.ts` (constants), `lib/dispose.ts` (`Symbol.dispose` polyfill).

Errors: the native layer attaches `code` (numeric, from `GetCascError`/`SErrGetLastError`) and `codeName` (e.g. `"ERROR_FILE_NOT_FOUND"`) to every thrown error/rejection. Wrapper methods route native calls through `invoke()`/`invokeAsync()`, which rethrow as `CascError`/`StormError`. Detection in `from()` is shape-based, not `instanceof Error` — native errors come from the real Node realm and can fail `instanceof` across realms/test-runner sandboxes.

Rule when adding methods: native binding name = upstream C name (no case change, no prefix strip). Wrapper method = simplified camelCase. Helper methods that don't exist upstream (e.g., `fileExists`, `readFileAll`, `openAsync`) use camelCase in both layers.

Adding a new native method requires four edits in lockstep:
1. `src/*.cpp` — implement `Napi::Value` method, register via `InstanceMethod()` in `Init()`.
2. `lib/bindings.ts` — declare on the interface.
3. `lib/storage.ts` / `lib/archive.ts` / `lib/file.ts` — wrap in friendly method via `invoke()`.
4. `test/*.test.ts` — integration test.

## C++ binding conventions

- `NAPI_DISABLE_CPP_EXCEPTIONS` is set. Library failures must be thrown via `ThrowCascError(env, msg)` / `ThrowStormError(env, msg)` (defined in `src/errors.cpp` — appends the error suffix and sets `code`/`codeName` props); plain `Napi::TypeError` for argument validation. Do not use C++ `throw`.
- Async methods use `Napi::AsyncWorker` subclasses defined in the same `.cpp` (e.g. `OpenStorageWorker`, `MpqReadAllWorker`). Pattern: worker holds a `Napi::Promise::Deferred` + `Napi::ObjectReference` on the receiver (keeps the JS object and native handle alive), captures the error code in `Execute()` (thread-safe), rejects with `MakeCascError`/`MakeStormError` in `OnError()`. Worker classes are `friend`s of the wrapped class to reach the raw handle.
- Native handles (storage/archive/file) require explicit `close()`. Wrappers do not auto-close; callers use `try/finally` or `using`. Don't interleave other operations on a handle while one of its async operations is pending.
- Platform conditionals in `binding.gyp`: Windows enables MSVC `ExceptionHandling=1` and defines `_WINDOWS`/`WIN32`; Linux uses `-std=c++17`; macOS uses libc++, deployment target 10.15. casclib bundles its own zlib (under `packages/casclib/thirdparty/CascLib/src/zlib/`) on all platforms. Never define `Z_SOLO` for it: CascLib's `CascDecompress` passes NULL `zalloc`/`zfree`, and `Z_SOLO` removes zlib's default allocators, so every `inflateInit` fails and all decompression returns `ERROR_FILE_CORRUPT` (1004) at runtime while still building fine. The mac build instead preincludes `stdio.h` (`OTHER_CFLAGS: -include stdio.h`) because the bundled zlib's `zutil.h` otherwise defines `fdopen->NULL` under Apple clang's predefined `TARGET_OS_MAC` and breaks `<stdio.h>` parsing in `zutil.c`.
- `CASCLIB_NO_AUTO_LINK_LIBRARY` prevents pragma-based linking on Windows.
- **stormlib on macOS**: `StormPort.h` auto-defines `__SYS_ZLIB` + `__SYS_BZLIB` on `__APPLE__`, so `StormCommon.h` includes `<zlib.h>` + `<bzlib.h>` (system headers). `binding.gyp` accordingly excludes bundled `zlib/*.c` + `bzip2/*.c` sources on mac and links `-lz -lbz2`. Don't re-add bundled sources to the mac branch — symbols will collide with system libs.

## Tests

Vitest (`packages/*/vitest.config.ts`); import `describe`/`it`/`expect`/`vi` from `vitest` explicitly (no globals). Test files: `packages/*/test/*.test.ts`, type-checked separately by `pnpm typecheck` (`test/tsconfig.json`), which CI runs before tests. Vitest enforces timeouts on sync tests too (Jest did not) — casclib sets `testTimeout: 60_000` for the CDN suites. To re-import a module fresh, use `vi.resetModules()` + `vi.doMock()` + `await import("../lib/x.js")`, not `require()`.

TypeScript 7 (pinned `7.1.2`): root `tsconfig.json` uses `module: node20` + `moduleResolution: node16`, still emitting CommonJS. Relative dynamic `import()` in `lib/` needs a `.js` extension (it stays a real ESM import, e.g. the lazy loads in `lib/cli.ts`).

**casclib tests hit Blizzard CDN** — `*.online-storage.test.ts` connect to live TACT product endpoints (`hero`, `s2`, `agent`, `rtro`) and download into a temp cache. They are slow and network-dependent; CI runs them on every PR. Cleanup happens in `afterEach()`.

stormlib tests use local MPQ fixtures under `packages/stormlib/test/files/`.

## Release workflow

`.github/workflows/release.yml` — [release-please](https://github.com/googleapis/release-please) (manifest mode, defaults), runs on every push to `master`. Config: `release-please-config.json`; current versions: `.release-please-manifest.json`.

- Commits must follow **Conventional Commits** (squash-merge PR titles). Only commits touching `packages/<pkg>/` count toward that package — this includes its upstream submodule bump (`packages/<pkg>/thirdparty/`).
- One release PR per package. Merging it creates the `<pkg>/vX.Y.Z` tag + a **draft** GitHub release (`draft` + `force-tag-creation` in the config); the workflow then builds prebuilds on 8 targets (linux/win/mac × x64/arm64, plus linux musl x64/arm64 — built in a `docker://node:26-alpine` step, not a job `container:`, because the runner has no arm64 musl Node for JS actions), verifies all 8 are present (Linux files are `*.glibc.node` / `*.musl.node` via `--tag-libc`), runs `npm publish --provenance` (OIDC trusted publishing, bound to the `release.yml` filename — don't rename it), and finally sets the release title to `@jamiephan/<pkg> vX.Y.Z`, renders `.github/release-notes-template.md` (Change Log + Full Changelog compare link vs. the previous stable `<pkg>/v*` tag, then install/platforms/docs; `envsubst` vars `CHANGELOG`, `COMPARE_URL`, `PKG`, `VERSION`, `GITHUB_REPOSITORY`) around release-please's changelog, and un-drafts it.
- **Never bump versions, tag, or edit the manifest by hand.**

`.github/workflows/pr-test.yml` (workflow name "Test") matrix-tests the same 8 targets as the release build (6 OS/arch runner combos + linux musl x64/arm64 in a `docker://node:26-alpine` step) on every PR, push to `master`, and manual dispatch. A `changes` job (`dorny/paths-filter`) picks the packages from the diff: `packages/<pkg>/**` → that package; shared build inputs (root `package.json`, lockfile, workspace/npmrc/tsconfig, `.gitmodules`, `scripts/`, `pr-test.yml`) → both; anything else (docs, release config) → nothing. Manual dispatch tests both. Add new shared root build files to the `&shared` list there. PR runs cancel superseded runs via `concurrency`. pnpm version comes from the root `packageManager` field (pnpm/action-setup reads it); pnpm store is cached via setup-node.

`.github/dependabot.yml` keeps GitHub Actions (weekly, grouped), npm deps (monthly), and the upstream submodules (monthly) updated, with Conventional Commit prefixes (`ci`, `fix(deps)`/`chore(deps-dev)`, `feat(deps)`) so release-please classifies them.

## Files worth knowing

- `packages/*/binding.gyp` — source list, defines, platform conds. Edit when adding/removing upstream `.cpp` files.
- `packages/*/lib/bindings.ts` — raw N-API contract (TypeScript declarations of the C++ surface) + native loader.
- `packages/casclib/lib/storage.ts`, `packages/stormlib/lib/archive.ts`, `packages/*/lib/file.ts` — wrapper classes + JSDoc that drives the public API docs.
- `packages/*/lib/errors.ts` — `CascError`/`StormError` and native-error translation.
- `packages/*/lib/constants.ts` — constants (casclib re-exports from the native addon; stormlib hardcodes MPQ flags/locales/compression).
- `packages/*/src/errors.cpp` — `ThrowCascError`/`ThrowStormError`, `MakeCascError`/`MakeStormError`, error-name tables.
- `scripts/generate-esm.js` — ESM wrapper generator; runs per-package via `pnpm build`.
- `.github/copilot-instructions.md` — original detailed contributor guide; this file is the condensed operating manual.
