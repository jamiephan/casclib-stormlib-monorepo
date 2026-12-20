# Upstream patches: WebAssembly support for CascLib

`git format-patch` series against the revision the `thirdparty/CascLib` submodule pins, which is also upstream `master` as of 2026-12-21 (`52f2edc`). The StormLib counterpart is in [`packages/stormlib/upstream-patches`](../../stormlib/upstream-patches/README.md).

| Patch | Effect on native builds |
|---|---|
| `0001` Support building for WASI (wasi-sdk) | None (proven, see below) |
| `0002` Open storages on read-only file systems; keep socket errors | **Bug fix, changes native behaviour.** Independent of 0001 |

## Use in this repo

`scripts/build-wasm.mjs` applies these patches to `thirdparty/CascLib` before the WebAssembly build and reverts them afterwards; native builds use the unpatched submodule. The `OS=='emscripten'` condition in `binding.gyp` defines `CASCLIB_NO_SOCKETS`, which 0001 adds, and 0002 makes online opens fail with that code instead of `ERROR_SUCCESS`.

After a submodule bump the build fails if a patch no longer applies. Refresh the patch, or delete it once upstream has merged it. `.gitattributes` keeps the files byte-exact: the `CMakeLists.txt` hunk is CRLF upstream.

## What they change

**0001**
- New `CASCLIB_NO_SOCKETS`: automatic on WASI preview 1, which has no `<netdb.h>`/`socket()`, and usable by anyone. Online opens then fail with `ERROR_NOT_SUPPORTED`.
- The public header only includes `<sys/mman.h>` on WASI when mmap emulation is on.
- `O_LARGEFILE` fallback.
- CMake: WASI mmap emulation, and a static library by default (wasi-sdk has no usable shared libraries).

**0002** (bugs found while testing, not wasm-specific)
- `CheckCascBuildFileExact()` / `FileAlreadyExists()` opened files read-write just to test that they exist. So a storage on a read-only filesystem or in a non-writable directory fails to open, with `ERROR_FILE_NOT_FOUND`.
- `BaseHttp_Open()` overwrote the socket error with `ERROR_SUCCESS`.

## How they were verified

- **Unmodified upstream:** Emscripten 7.0.5 builds it. wasi-sdk 35 does not compile it (`sys/mman.h`, `netdb.h` on preview 1, `O_LARGEFILE`).
- **Patched:** builds with **default options** on Emscripten 7.0.5 and on wasi-sdk 35 `wasm32-wasip1` and `wasm32-wasip2`.
- **Native neutrality (0001):** every translation unit was preprocessed with gcc 15 (Alpine) before and after the patch, together with the CMake compile flags. All 31 TUs are byte-identical. MSVC and macOS were not run; every added line sits behind a condition that is false there (`__wasi__`, `__wasip1__`, `WASI` in CMake, or `#ifndef O_LARGEFILE`, which only matters where the code fails to compile today).
- **Runtime, WASI preview 1 under Node.js `node:wasi` on Linux:** opens a local Heroes of the Storm storage mounted **read-only** (which needs 0002 too). It finds 10,039 `*.txt` files, the same as native, and reads one with an identical SHA-1. `CascOpenOnlineStorage()` returns `ERROR_NOT_SUPPORTED`.
- **0002, natively (Linux, gcc):** the same read-only storage fails to open before the patch (error 2) and opens after it (10,039 files).

## Submitting

```bash
git clone https://github.com/<you>/CascLib && cd CascLib
git switch -c wasm-support
git am /path/to/packages/casclib/upstream-patches/*.patch
git push -u origin wasm-support   # then open a PR against ladislav-zezula/CascLib
```

Submit `0002` as its own PR if you want the wasm change reviewed separately; the two apply independently.

## Related upstream issues found (not patched)

- `cmake_minimum_required` is too old for CMake 4. It needs `-DCMAKE_POLICY_VERSION_MINIMUM=3.5` on every platform.
- It does not build natively on musl (Alpine) without `-D_LARGEFILE64_SOURCE` (`stat64`/`off64_t`). Our `binding.gyp` works around it.
- `CheckCascBuildFileDirs()` never increments `dwLevelCount`, so its "don't go indefinitely" limit doesn't apply.
- Not upstream: Node's WASI on **Windows** returns `ENOSYS` for `fd_readdir`. CascLib can't locate the data folder there; it works under Node on Linux.
