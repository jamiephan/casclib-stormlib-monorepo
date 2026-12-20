# Upstream patches: WebAssembly support for StormLib

`git format-patch` series against the revision the `thirdparty/StormLib` submodule pins, which is also upstream `master` as of 2026-12-21 (`d60b7e6`). The CascLib counterpart is in [`packages/casclib/upstream-patches`](../../casclib/upstream-patches/README.md).

| Patch | Effect on native builds |
|---|---|
| `0001` Support building for WebAssembly (Emscripten and WASI) | None (proven, see below) |

## Use in this repo

`scripts/build-wasm.mjs` applies these patches to `thirdparty/StormLib` before the WebAssembly build and reverts them afterwards; native builds use the unpatched submodule.

After a submodule bump the build fails if a patch no longer applies. Refresh the patch, or delete it once upstream has merged it.

## What it changes

- CMake: `STORM_USE_BUNDLED_LIBRARIES` defaults to ON for Emscripten/WASI, because their sysroots have no zlib/bzip2.
- CMake: on WASI, `_WASI_EMULATED_SIGNAL` + `wasi-emulated-signal`, for libtomcrypt's `raise(SIGABRT)`.
- `StormPort.h`: `O_LARGEFILE` falls back to 0 where it is undefined.

## How it was verified

- **Unmodified upstream:** with Emscripten 7.0.5, configure fails (no system zlib) unless `-DSTORM_USE_BUNDLED_LIBRARIES=ON` is given. wasi-sdk 35 does not compile it (`signal.h`, `O_LARGEFILE`).
- **Patched:** builds with **default options** on Emscripten 7.0.5 and on wasi-sdk 35 `wasm32-wasip1` and `wasm32-wasip2`.
- **Native neutrality:** every translation unit was preprocessed with gcc 15 (Alpine) before and after the patch, together with the CMake compile flags. All 243 TUs are byte-identical. MSVC and macOS were not run; every added line sits behind a condition that is false there (`EMSCRIPTEN`/`WASI` in CMake, or `#ifndef O_LARGEFILE`, which only matters where the code fails to compile today).
- **Runtime, WASI preview 1 under Node.js `node:wasi`:** creates an MPQ, round-trips zlib/bzip2/LZMA/PKWARE files, verifies it, and lists a real `.stormmap` (64 files, same as native).

## Submitting

```bash
git clone https://github.com/<you>/StormLib && cd StormLib
git switch -c wasm-support
git am /path/to/packages/stormlib/upstream-patches/*.patch
git push -u origin wasm-support   # then open a PR against ladislav-zezula/StormLib
```

Context: StormLib PR #407 (2025) proposed a full Emscripten pipeline + demo. The maintainer responded positively, but it was abandoned unmerged. This patch is only the build/portability fixes.
