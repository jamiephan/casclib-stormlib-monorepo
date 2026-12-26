# WebAssembly / WASI port of `@jamiephan/casclib` and `@jamiephan/stormlib`

> Dated research and benchmark record. Paths and mechanisms below (`prebuilds/wasm32`, `*_FORCE_WASM`, `scripts/build-wasm.mjs`, the run-time fallback) describe the first prototype. WebAssembly now ships as separate `-wasm` packages: see [WebAssembly build](../webassembly.md).

Research date: 2026-12-20. Submodule revisions audited: CascLib `52f2edc` (3.0-27), StormLib `d60b7e6` (v9.20-566).
No Emscripten, wasi-sdk or clang toolchain is installed on the research host, so **nothing here was compiled**.
Every "compiles" claim is a reading of upstream headers and libc headers, and is marked *(unverified, not compiled)* where it matters.

## Implementation results (branch `exp/wasm-build`, 2026-12-20)

The recommended route (Emscripten + emnapi `libemnapi-mt`, NODERAWFS, Node-only) was built and tested. Measured on Windows 10 x64, Node 24.22.

- **Both addons compile and pass their suites on wasm with no upstream changes.** stormlib: 341/342 (1 skip = native-only check). casclib offline: 84/85. casclib's CDN suites are excluded, and online storage throws `ERROR_NOT_SUPPORTED` as designed. Native suites are unchanged (stormlib 340, casclib 169 incl. CDN).
- **Real local CASC storage (Heroes of the Storm PTR install)**: native and wasm give identical results: 10,039 `*.txt` files, same bytes and SHA-1 for a sample file. Open took 3.1 s on wasm vs 2.8 s native. 2,000 sync reads (28.6 MB) took 246 ms vs 220 ms. Async reads cost about 0.4 ms per call vs 0.1 ms (pthread hop). RSS was 434 MB vs 331 MB.
- **Windows drive-letter paths work under NODERAWFS** (`C:/Program Files/…`), which resolves that open question.
- **Sync loading works without emnapi 2.x.** The MODULARIZE factory is `async`, but with `WASM_ASYNC_COMPILATION=0` and `PTHREAD_POOL_SIZE=0` the module is ready before the first `await`, so `require()` stays synchronous. Processes exit cleanly with the lazy pthread pool.
- **Corrections to the research below:**
  - Emscripten ≥ 6.0.3 does **not** work with emnapi 1.11.3. 6.0.3 renamed the `getUnsharedTextDecoderView` macro to `getHeapViewOrCopy` (emscripten `a41c221fbe`, #27242), and emnapi 1.x's `library_napi.js` still uses the old name, so the link fails. The build pins **Emscripten 6.0.2**. emnapi 2.0.0-beta.6 uses the new name.
  - `-sWASM_BIGINT` is deprecated in Emscripten 7 and unneeded.
  - `-D_WASI_EMULATED_MMAN` etc. were not needed, since WASI was not used.
- **A latent bug was found in our C++**: `scope.Escape(obj).ToObject()` in all five `NewInstance` helpers created a handle inside the closing `EscapableHandleScope`. V8 tolerated it; emnapi returned `undefined`. Fixed with `.As<Napi::Object>()`.
- **Update (2026-12-21): the wasm build now applies `packages/<pkg>/upstream-patches/`** (the WebAssembly support proposed to CascLib and StormLib) to the submodules before compiling, and reverts them afterwards. That replaced `src/wasm/sockets_stub.cpp` with CascLib's own `CASCLIB_NO_SOCKETS`, and `RejectOnlineOnWasm` with patch 0002, which keeps the socket error. It also dropped `_LARGEFILE64_SOURCE`: em++ predefines `_GNU_SOURCE`, which exposes `lseek64` etc., and the patches add the `O_LARGEFILE` fallback. Suite results are unchanged (stormlib 341, casclib 84). The "Required changes" plan below describes the original, unpatched approach.
- Size: `.wasm` + JS loader are about 0.7 MB (stormlib) and 0.45 MB (casclib) unpacked.

## TL;DR verdict

- **Update (2026-12-27): online storage now works in Node.js**, through CascLib patch 0003. See [Online storage](../webassembly.md#online-storage). The statements below that it is unsupported are out of date.

**Feasible for local storage/archive access. Online CASC (CDN) is the one real blocker.**

- **StormLib → wasm: yes, cleanly.** It is portable C/C++ with a generic "Linux-like" fallback platform branch. Its only OS-specific pieces (mmap, WinINet HTTP, Win32 threads in LZMA) are already compiled out on non-Windows/non-Linux targets. It needs a handful of `-D` defines and no source patches. MPQ read, write, create and compact should all work.
- **CascLib → wasm: yes for local storage. Online storage needs a replacement socket layer.** Local CASC (directory walk, index/data files, all decoders, bundled zlib) is portable. Online storage (`CascOpenOnlineStorage`, `CascCdnDownload`) runs raw blocking BSD sockets with a hand-rolled HTTP/1.1 + Ribbit client (`common/Sockets.cpp`, `common/FileStream.cpp:672-755`):
  - WASI preview1 has no `socket()`/`connect()`, so it does not even compile.
  - Under Emscripten, `-sNODERAWSOCKETS` (Node only, since Emscripten 6.0.2) provides real TCP, but blocking `recv()` returns `EAGAIN`, so `Sockets.cpp` must be replaced (not patched in the submodule; see below).
  - In browsers there is no TCP at all, and you would also need CORS on Blizzard's CDN *(unverified)*.
- **Toolchain: Emscripten + emnapi.** The existing `src/*.cpp` (node-addon-api, `Napi::AsyncWorker`, `ObjectWrap`, `Buffer::Copy`) can be reused nearly unchanged. emnapi gives three async-work modes, and `NODERAWFS` gives real host filesystem access in Node. wasi-sdk/WASI p1 is the weaker choice here: no networking, Node's `node:wasi` is still Stability 1, and filesystem access depends on preopens.
- **Not "alongside prebuildify" in the same mechanism.** `node-gyp-build` only ever resolves `*.node` files, so a wasm fallback needs its own loader branch in `lib/bindings.ts`. It ships either as a separate package (napi-rs pattern) or as a `wasm/` directory in the existing package.
- **Effort.** Roughly 1-2 weeks for a Node-only wasm fallback with local read/write and online disabled. Add about 1 more week for online CASC via a custom socket backend under `NODERAWSOCKETS` + pthreads. Browser support is a separate project, because the filesystem, the threads/COOP-COEP requirement and CDN CORS all change.

## 1. Third-party portability audit

### How the upstreams select a platform under wasm

Neither upstream has any Emscripten/WASI/`__wasm__` handling. `grep -rn "EMSCRIPTEN\|__wasm\|__wasi"` over both `src/` trees returns nothing. Both fall through to their "assume Linux" branch:

- `CascPort.h:119` – "Assumption: we are not on Windows nor Macintosh, so this must be linux". The selected branch (`:120-150`) unconditionally includes `<sys/socket.h>`, `<sys/mman.h>`, `<pthread.h>`, `<netdb.h>` and defines `CASCLIB_PLATFORM_LINUX` + `CASCLIB_PLATFORM_LITTLE_ENDIAN` (`:148`).
- `StormPort.h:283` – "If the platform is not defined, assume a Linux-like platform". `STORMLIB_HAS_MMAP` is only defined when `__linux__`/BSD is defined (`:305-309`). The musl LFS64 remap applies only if `__linux__ && !__GLIBC__` (`:392-401`).

Clang predefines for these targets (`clang/lib/Basic/Targets/OSTargets.h`, `WebAssemblyOSTargetInfo`, `WASIP1TargetInfo`, `EmscriptenTargetInfo`):

- **Emscripten** defines `__EMSCRIPTEN__` and `unix`/`__unix__`.
- **WASI** defines `__wasi__` and `__wasip1__`/`__wasip2__`.
- **Neither defines `__linux__`.**
- **Both define `_GNU_SOURCE` for C++** ("Follow g++ convention").

So on wasm, StormLib gets no mmap and no LFS64 remap, and CascLib gets the full Linux include set.

Upstream issues: there are no CascLib issues mentioning emscripten/wasm/webassembly (`gh search issues`, 2026-12-20). For StormLib:

- **#95** (closed 2016): the bundled bzip2 failed under `emcc` on `_fdopen`. The maintainer "updated" bzip2 and the reporter "verified it compiles without error". The bundled `bzip2/bzlib.c:1432` still has `_fdopen`, but it is guarded by `BZ_STRICT_ANSI`, which this repo already defines for Linux.
- **#199**: a user moved to "pkware-wasm" (pklib only) built with emscripten.

### CascLib

| Area | Evidence (this repo) | wasm verdict |
|---|---|---|
| File I/O | `common/FileStream.cpp:58-140, 174-209, 301-309, 376-378`: Win32 `CreateFile` vs POSIX `open(... O_LARGEFILE)`, `fstat64`, `lseek64`, `ftruncate64`. | **OK with defines.** Emscripten's musl exposes `stat64/fstat64/lseek64/open64` only under `_LARGEFILE64_SOURCE` (`emscripten/system/lib/libc/musl/include/{unistd,sys/stat,fcntl}.h`). This repo already sets `_LARGEFILE64_SOURCE` for Linux (`packages/casclib/binding.gyp:75-80`); reuse it. wasi-libc also accepts `_GNU_SOURCE` (`wasi-libc/libc-top-half/musl/include/unistd.h:287`). `O_LARGEFILE` is not defined in wasi-libc's public `__header_fcntl.h`, so pass `-DO_LARGEFILE=0` for wasi *(unverified, not compiled)*. `off_t` is 64-bit in musl, so >4 GiB files are addressable. |
| mmap | `FileStream.cpp:520-532`: `mmap(PROT_READ, MAP_PRIVATE)`, only reached via the explicit `map:` stream prefix (`:2539`). No caller outside FileStream uses `BASE_PROVIDER_MAP` (grep). | **OK.** Emscripten emulates `mmap`. wasi-libc `sys/mman.h:1-3` `#error`s unless `-D_WASI_EMULATED_MMAN` + `-lwasi-emulated-mman`, and `CascPort.h:125` includes it unconditionally, so that define is required on WASI. |
| Directory walk | `common/Directory.cpp:28, 104-107` `opendir/readdir` | OK on both libcs. |
| Locks / threads | `CascPort.h:363-371`: `CASC_LOCK` = `pthread_mutex_t` on non-Windows. `CascInterlocked*` uses `__sync_*_and_fetch` (`:336`). Used in `CascOpenStorage.cpp:72`, `CascReadFile.cpp:65`, `FileStream.cpp:170…1094`, `Sockets.cpp:63/285`. **No thread creation** anywhere (grep `pthread_create`/`CreateThread`: none in CascLib). | **OK.** pthread mutexes exist on every wasi-sdk target ("`pthread_*` … available on all targets", wasi-sdk README "Notable Limitations") and in Emscripten. Single-threaded builds make them no-ops. |
| Last-error | `common/Common.cpp:81` `static __thread DWORD dwLastError` | OK. TLS works with `-pthread` (shared memory + bulk-memory) and degrades to a global without threads. |
| **Networking (online storage)** | `common/Sockets.cpp`: `getaddrinfo` (`:198`), `socket` (`:227`), `connect` (`:231`), blocking `send(..., MSG_NOSIGNAL)` (`:67`), blocking `recv` loop where `bytes_received <= 0` ends the response (`:103-107`), WinSock `WSAStartup` on Windows (`:204-208`). The HTTP/Ribbit client is hand-written in `FileStream.cpp:672-755` (`"GET %s HTTP/1.1…"` at `:678`, Ribbit `"%s\r\n"` on port 1119, `Sockets.h:33-34`). Default CDN `http://us.patch.battle.net:1119` (`CascFiles.cpp:66`). | **Blocker; needs a replacement TU.** **WASI p1:** wasi-libc declares `socket()`/`connect()` only when `!__wasip1__` (`sys/socket.h:401-412`), so `Sockets.cpp` fails to compile. wasi-sdk README: "The WASIp1 targets do not support networking, but WASIp2/WASIp3 support networking". But emnapi and Node's `node:wasi` are preview1-only. **Emscripten default:** POSIX sockets are emulated over WebSockets and need a WebSockify-type server ("not very complete", `docs/porting/networking.rst`). **Emscripten `-sNODERAWSOCKETS`** (added in 6.0.2, ChangeLog): real TCP via `node:net`, Node only. However, "Blocking sockets cannot actually block… `recv()` fails with `EAGAIN`… Applications should use non-blocking sockets together with `poll()`… which can wait when called from a pthread". Real `getaddrinfo` also blocks only "where its stack can wait (a proxied pthread, ASYNCIFY/JSPI) and returning `EAI_AGAIN` otherwise". CascLib's `recv` loop would therefore misread `EAGAIN` as end-of-response, and sync `openOnline` on the main thread cannot resolve DNS. |
| Bundled zlib | `binding.gyp:40-47`, never `Z_SOLO` (see CLAUDE.md). `zlib/zutil.h:133-178` `fdopen` games are Mac/Windows-only. | OK. Emscripten also offers `-sUSE_ZLIB` (settings.toml), but keep the bundled copy for parity. |
| asm / SIMD | Only `#pragma intrinsic(memset…)` under MSVC (`CascPort.h:54`); no inline asm, no intrinsics outside zlib. | OK. |
| Endianness | Byte-swap macros are no-ops when `CASCLIB_PLATFORM_LITTLE_ENDIAN` (`CascPort.h:290-299`). | OK. Wasm is little-endian ("All values are read and written in little endian byte order", WebAssembly core spec, syntax/instructions.rst, Memory Instructions). |
| Unaligned access | Struct-cast parsing of on-disk headers is typical of the codebase. | OK. "Unaligned access violating that property is still allowed and must succeed" (core spec, exec/instructions.rst:547-550). |
| 32-bit `long`/pointers (wasm32) | Non-Windows typedefs: `DWORD`=`unsigned int`, `LONG`=`int`, `ULONGLONG`=`unsigned long long`, `HANDLE`=`void*` (`CascPort.h:157-178`). `_LZMA_UINT32_IS_ULONG` when `!__LP64__` (`:181`). File handles are cast via `intptr_t`. | OK. Same model as 32-bit Linux, which upstream supports. **Memory ceiling is the real 32-bit risk:** Emscripten `MAXIMUM_MEMORY` defaults to 2 GB with growth (settings.toml), 4 GB max for wasm32. Large WoW storages load big encoding/root tables into RAM *(peak RSS unmeasured)*. |
| Exceptions / setjmp | No `try/throw/catch` and no `setjmp` in CascLib or `src/*.cpp` (grep). The addon already builds with `NAPI_DISABLE_CPP_EXCEPTIONS`. | OK with `-fno-exceptions`. wasi-sdk disables C++ exceptions by default (README), which is no problem here. |

### StormLib

| Area | Evidence | wasm verdict |
|---|---|---|
| File I/O | `FileStream.cpp:96-162, 217-225, 288-296, 356-358`: POSIX `open(... O_LARGEFILE)`, `fstat64`, `lseek64`, `ftruncate64` under `STORMLIB_LINUX`. | **OK with defines.** On wasm the `StormPort.h:381-401` remaps do not fire (no `__linux__`), so add `-D_LARGEFILE64_SOURCE` (Emscripten) and also `-DO_LARGEFILE=0` on WASI. This is the same fix casclib already carries for musl. |
| mmap | `FileStream.cpp:556-569, 629` guarded by `STORMLIB_HAS_MMAP`, which is undefined on wasm (`StormPort.h:305-309`). | Compiled out. `<sys/mman.h>` is not included, so no `_WASI_EMULATED_MMAN` is needed. |
| HTTP streams | `FileStream.cpp:729-850`: WinINet `InternetOpen` only under `STORMLIB_WINDOWS`. Other platforms get a failing stub. | Same as on Linux/mac today: `http:` MPQ streams unsupported. No new loss. |
| Threads | Only `lzma/C/Threads.c` (`CreateThread`/`_beginthreadex`, `:35-37`), compiled only on Windows (`binding.gyp:78-81`). Linux/mac define `_7ZIP_ST` (`binding.gyp:93-94, 104-105`; `LzmaEnc.c:16`). | Define `_7ZIP_ST` on wasm. No threads needed. |
| Last-error | `SMemUtf8.cpp:558-563` `static thread_local DWORD dwLastError` | OK (see CascLib). |
| bzip2 | `bzip2/bzlib.c:1428-1432` `_fdopen` unless `BZ_STRICT_ANSI`; upstream issue #95 (emcc failure on this line). | Define `BZ_STRICT_ANSI`, as the Linux branch does (`binding.gyp:93`). |
| zlib | bundled; `zlib/zutil.h:115-152` `fdopen` macros are Mac/Windows-only | OK. Do **not** copy the mac `sources!`/`-lz -lbz2` branch: there is no system zlib in a wasm sysroot unless you use Emscripten ports. |
| libtomcrypt | x86 inline asm only under `__x86_64__`/`__i386__` (`tomcrypt_macros.h:245, 344-374`). Endianness auto-detect falls to `ENDIAN_NEUTRAL` (portable C) on other arches (`tomcrypt_cfg.h:67-136`). PRNGs disabled (`tomcrypt_custom.h:7` `LTC_NO_PRNGS`), so no `/dev/urandom`. `LTC_PTHREAD` is not defined. | OK. Optionally `-DLTC_NO_ASM` for clarity. |
| libtommath | `MP_64BIT` only if `__x86_64__` (`tommath.h:49-53`); otherwise 32-bit digits. | OK (slower bignum for signature verify; negligible). |
| pklib, huffman, adpcm, sparse, lzma, jenkins | Pure C/C++, no OS calls (grep for asm/intrinsics/threads: none outside the above). | OK. |
| 32-bit types | `DWORD_PTR`/`LONG_PTR` = `unsigned long`/`long` (`StormPort.h:329-331`), 32-bit on wasm32 like the pointers. `_LZMA_UINT32_IS_ULONG` when `!__LP64__` (`:346-347`). | OK (same as 32-bit Linux). |
| Exceptions | None used (grep). | OK with `-fno-exceptions`. |

### N-API glue (`packages/*/src`)

- **Pure node-addon-api.** It uses `ObjectWrap`, `Buffer::Copy` (e.g. `casclib/src/file.cpp:45,117,131`, `find.cpp:8-9`) and **no** external buffers or threadsafe functions (grep `ThreadSafe`/`External`: none). Copy semantics avoid emnapi's ArrayBuffer/wasm-memory caveats (emnapi docs `reference/list.md`, "ArrayBuffer related").
- **Async.** `PromiseWorker : Napi::AsyncWorker` (`native_handle.h:45-90` casclib, `:56-` stormlib) queues `napi_async_work`. Async methods: casclib `openAsync`, `openOnlineAsync`, `readAllAsync`; stormlib `openAsync`, `extractFileAsync`, `openFileArchiveAsync`, `readAllAsync`.
- **One `#ifdef _WIN32`** (`casclib/src/addon.cpp:136-144`, FILE_BEGIN constants). It falls to the SEEK_* branch on wasm, which is correct.

## 2. Toolchain options

| | Emscripten + emnapi | wasi-sdk (`wasm32-wasip1-threads`) + emnapi | wasi-sdk `wasm32-wasip2` (components) |
|---|---|---|---|
| N-API | emnapi (`library_napi.js` + `libemnapi*.a`); node-addon-api supported (needs `FinalizationRegistry`/`WeakRef`) | emnapi + `@emnapi/core` | **no emnapi target**; emnapi lists Emscripten, wasip1, wasip1-threads and bare wasm32 only |
| Async work | A: libuv-port on pthreads (`libemnapi-mt`); B: single-thread JS mock (`libemnapi-basic`). **"`libemnapi.a` … `napi_*_async_work` … always return `napi_generic_failure`"**, so do not link that one | A (pthread/libuv) or C (Web-Worker pool via `libemnapi-basic-mt`) or B | n/a |
| Filesystem in Node | `-sNODERAWFS`: "replaces all normal filesystem access with direct Node.js operations… initial working directory will be same as process.cwd()" | `node:wasi` preopens (napi-rs loader "preopens the host filesystem root") | host-dependent |
| Networking | WebSocket emulation (default); `-sNODERAWSOCKETS` real TCP on Node (Emscripten ≥ 6.0.2) with the blocking caveats above; `PROXY_POSIX_SOCKETS` via native proxy server (browser, testing only) | **none** (p1 has only `sock_accept/recv/send/shutdown`, `wasi_snapshot_preview1.witx:497-534`) | `wasi:sockets` (Phase 3 proposal) but not usable via emnapi/Node |
| Node host status | Emscripten JS glue is plain JS, no flags | `node:wasi` is **"Stability: 1 - Experimental"**; only `unstable`/`preview1` versions; "does not provide secure sandboxing" (nodejs.org/api/wasi.md) | Node has no native component support *(not researched further)* |
| Browser | Emscripten pthreads are "considered stable" but need COOP/COEP for `SharedArrayBuffer`; emnapi recommends Emscripten (A & D) for multithreaded browser use, since wasi-libc's `pthread_mutex_lock` may `memory.atomic.wait32` on the main thread | as left, plus that caveat | – |
| node-gyp | emnapi README "Using node-gyp" (marked "(Experimental)" on the stable v1.x branch): node-gyp ≥ 10.2.0, `GYP_CROSSCOMPILE=1`, `CC_target/CXX_target/AR_target`, `node-gyp rebuild --arch=wasm32 --nodedir=./node_modules/emnapi -- -f make-emscripten [-Dwasm_threads=1]`, gyp `OS=='emscripten'`/`'wasi'`, `"product_extension": "js"` required for emscripten. On Windows: "Use make generator… Run the bat file in POSIX-like environment". The emnapi-docs FAQ still says "node-gyp is not supported" (stale vs. README). CMake is the primary path. | `-f make-wasi` | – |
| Versions | emnapi npm `latest` = **1.11.3**, `beta` = 2.0.0-beta.6 (npm view, 2026-12-20); README main is the 2.x branch and needs Emscripten ≥ 4.1.7 / wasi-sdk ≥ 26, Node ≥ 22.12. Emscripten latest 7.0.5 (emsdk tag). | wasi-sdk-35 (2026-12-11). Note: "The wasi-libc futex ABI changed in wasi-sdk 34", so emnapi ships a separate `wasm32-wasip1-threads-wasi-sdk-34` lib dir. | wasi-sdk-35 |

### Loader / packaging

- **`node-gyp-build` cannot load wasm.** `node_modules/node-gyp-build/node-gyp-build.js` (v4.8.4) matches `build/Release/*.node` only (`matchBuild`: `/\.node$/`). Prebuilds are matched by `prebuilds/<platform>-<arch>` tuples from `os.platform()/os.arch()` and loaded with `require`. It throws "No native build was found" otherwise. prebuildify drives native node-gyp per `--arch`/platform. A wasm artifact therefore sits outside both tools.
- **napi-rs pattern** (`napi-rs/website content/docs/concepts/webassembly.en.mdx`):
  - The main loader "first tries the native binary… If native loading fails, it tries: a local `my-addon.wasi.cjs`; the separately published `@scope/my-addon-wasm32-wasi` package". `NAPI_RS_FORCE_WASI=error` forces it in tests.
  - It uses `wasm32-wasip1-threads` as the supported default, the async pool size from `UV_THREADPOOL_SIZE`, and a separate `browser` entry.
  - Its own warning: "A WASI build is not automatically equivalent to a native addon… Test the WASI artifact as a separate release target."
- **Sync loading matters here.** `lib/bindings.ts:13` does a synchronous `require('node-gyp-build')(…)` at import time, and the public API (`Storage.open`, `Archive.open`) is synchronous.
  - The Emscripten emnapi flow is `const Module = await init(); Module.emnapiInit({context})` (emnapi README), which is async by default.
  - Sync is possible in Node with `-sWASM_ASYNC_COMPILATION=0`, but a pthread pool has to load workers. emnapi's `instantiateAddonSync`/`loadAddonSync` "start loading the pool workers in the background and return without waiting", and "A thread started on a pool worker that is still loading runs once that worker has loaded" (emnapi README, instantiateAddon reference). So a sync load with a background pool looks workable *(unverified for the Emscripten output; documented for the `@emnapi/core` path)*.

## 3. Feature matrix (Node.js host unless stated)

| Feature | Emscripten, no threads (`libemnapi-basic`, NODERAWFS) | Emscripten + pthreads (`libemnapi-mt`, NODERAWFS) | wasip1-threads + `node:wasi` | Browser |
|---|---|---|---|---|
| CASC local open / read / find | ✅ | ✅ | ✅ (preopen root) | ⚠️ needs MEMFS/OPFS/`File` backend; can't point at a game install dir |
| MPQ open / read / extract | ✅ | ✅ | ✅ | ⚠️ same (in-memory FS) |
| MPQ create / add / compact / write | ✅ | ✅ | ✅ | ⚠️ in-memory only, export via JS |
| `*Async` methods | ⚠️ return Promises but run on the main thread (emnapi "single thread mock") | ✅ real parallelism on Web-Worker pthreads (`PTHREAD_POOL_SIZE`, `asyncWorkPoolSize`) | ✅ | ⚠️ needs COOP/COEP; else single-thread mock |
| CASC online (CDN) | ❌ | ⚠️ only with `-sNODERAWSOCKETS` **and** a replacement `Sockets.cpp` (poll/non-blocking, DNS from a pthread); sync `openOnline` on main thread can't resolve DNS, so `openOnlineAsync` only | ❌ (no sockets in p1) | ❌ no TCP; a fetch-based JS backend would need CDN CORS + mixed-content (http) allowances *(unverified; open question)* |
| `CascCdnDownload` | same as online | same | ❌ | ❌ |
| StormLib `http:` streams | ❌ (already ❌ on Linux/mac) | ❌ | ❌ | ❌ |
| Files > 2/4 GB (offsets) | ✅ 64-bit `off_t` | ✅ | ✅ | depends on FS backend |
| Very large CASC (WoW) in RAM | ⚠️ 2 GB default / 4 GB hard cap (wasm32) | ⚠️ | ⚠️ | ⚠️ |
| Performance | ⚠️ slower than native (no SIMD/asm paths; 32-bit bignum) *(unmeasured)* | ⚠️ | ⚠️ | ⚠️ |
| Windows paths (`C:\…`) | ⚠️ NODERAWFS is "as portable as a Node.js program"; CascLib path code accepts both separators (`common/Path.h:72-80,188`), but drive-letter handling under the non-Windows build is untested | ⚠️ | ⚠️ WASI preopen mapping of drive letters *(unverified)* | n/a |

## 4. Recommendation

**Ship a Node-only wasm fallback built with Emscripten + emnapi (`libemnapi-mt`, pthreads, NODERAWFS), as a separate optional package per library, with online CASC disabled in v1.** Treat browser support and online CASC as follow-ups.

Why Emscripten rather than wasi-sdk:

- Its Node filesystem (NODERAWFS) is not tied to the experimental `node:wasi`.
- It is the only route to TCP (NODERAWSOCKETS).
- emnapi recommends it for multithreaded browser use, keeping the browser door open.
- node-gyp has an `OS=='emscripten'` path, so `binding.gyp` stays the single source list.

### Required changes

1. **`binding.gyp`** (both packages): add an `OS=='emscripten'` condition.
   - `"product_extension": "js"` (required by emnapi's gyp integration).
   - Defines: `_LARGEFILE64_SOURCE` (both); `BZ_STRICT_ANSI` and `_7ZIP_ST` (stormlib).
   - cflags: `-pthread -fno-exceptions`.
   - ldflags: `-pthread -sPTHREAD_POOL_SIZE=4 -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=4gb -sNODERAWFS=1 -sWASM_BIGINT=1 -sMODULARIZE=1`, plus emnapi's `requiredConfig.emscripten.settings` (`EXPORTED_FUNCTIONS`/`EXPORTED_RUNTIME_METHODS`, see the emnapi README build line), linked with `-lemnapi-mt`.
   - Keep the bundled zlib/bzip2 sources (no `-lz`).
   - For casclib, swap `thirdparty/CascLib/src/common/Sockets.cpp` for an in-package `src/wasm/sockets_stub.cpp`. It implements the `Sockets.h` surface (`sockets_connect`, `sockets_set_caching`, `CASC_SOCKET::ReadResponse/Release`, …) by returning `ERROR_NETWORK_NOT_AVAILABLE`, so the submodule stays untouched and release-please is unaffected.
   - A later `sockets_noderaw.cpp` can do non-blocking `connect` + `poll` + `recv` under `NODERAWSOCKETS`, valid from pthreads only.
2. **Package layout**: publish `@jamiephan/casclib-wasm32` / `@jamiephan/stormlib-wasm32`. Each contains the `.js` + `.wasm` (+ pthread worker) and depends on `@emnapi/runtime` at the matching version. The main package lists it as an `optionalDependency` or documents a manual install.
   - The napi-rs `-wasm32-wasi` package convention is the model. Whether npm installs a `cpu: ["wasm32"]` optional dep automatically was **not verified**.
   - The alternative is a `wasm/` dir inside the main package, which is simpler but makes every native user download the wasm.
3. **Loader (`lib/bindings.ts`)**: keep the synchronous API.
   - Try `node-gyp-build` first. On failure, or when `CASCLIB_FORCE_WASM`/`STORMLIB_FORCE_WASM` is set (mirroring `NAPI_RS_FORCE_WASI=error`), load the wasm package synchronously (`-sWASM_ASYNC_COMPILATION=0` + emnapi sync instantiate with background pool).
   - Export a `runtime: 'native' | 'wasm'` flag so `Storage.openOnline*` can throw a clear `CascError(ERROR_NOT_SUPPORTED)` on wasm.
   - The `install` script (`node-gyp-build`) still tries a from-source compile when no prebuild matches. Consider `node-gyp-build-optional-packages` or `|| exit 0` so a missing compiler doesn't fail install when the wasm fallback exists.
4. **CI (`build-test.yml`)**: add a 9th job `wasm32` on `ubuntu-latest`.
   - Steps: emsdk (pin by SHA per repo policy), `pnpm install`, build the emnapi wasm, run the **same Vitest suite** with `*_FORCE_WASM=1`. Online CDN suites are skipped or expected to throw `ERROR_NOT_SUPPORTED`.
   - Upload as `prebuilds-<pkg>-wasm32`. Extend `release.yml`'s "all 8 present" check and the publish step (second `npm publish --provenance` for the wasm package).
5. **Tests**:
   - `test/constants.test.ts` (stormlib) compares against `StormLib.h`; values are platform-independent, so it should pass.
   - The ESM test (`test/esm.test.ts`) must also run against the wasm loader.

### Build sketch (Linux CI; Windows needs a POSIX make, per emnapi README)

```bash
# once: emsdk install/activate 7.0.x ; pnpm add -D emnapi@1.11.3 ; pnpm add @emnapi/runtime@1.11.3
export GYP_CROSSCOMPILE=1
export AR_target="$EMSDK/upstream/emscripten/emar"
export CC_target="$EMSDK/upstream/emscripten/emcc"
export CXX_target="$EMSDK/upstream/emscripten/em++"
cd packages/stormlib
emmake npx node-gyp rebuild --arch=wasm32 --nodedir=../../node_modules/emnapi \
  -- -f make-emscripten -Dwasm_threads=1 -Dmax_memory=4294967296
# -> build/Release/stormlib.js + stormlib.wasm  (not *.node, so node-gyp-build ignores it)

# equivalent direct compile (useful for a first spike outside gyp):
em++ -O3 -pthread -fno-exceptions -DBUILDING_NODE_EXTENSION -DNAPI_DISABLE_CPP_EXCEPTIONS \
  -D__STORMLIB_NO_STATIC_LINK__ -D_LARGEFILE64_SOURCE -DBZ_STRICT_ANSI -D_7ZIP_ST \
  -I../../node_modules/emnapi/include/node -I"$(node -p "require('node-addon-api').include_dir")" \
  -Ithirdparty/StormLib/src  src/*.cpp <every source in binding.gyp> \
  -L../../node_modules/emnapi/lib/wasm32-emscripten --js-library=../../node_modules/emnapi/dist/library_napi.js \
  -sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=4gb -sWASM_BIGINT=1 -sMODULARIZE=1 \
  -sWASM_ASYNC_COMPILATION=0 -sPTHREAD_POOL_SIZE=4 \
  -sEXPORTED_FUNCTIONS="$(node -p "JSON.stringify(require('emnapi').requiredConfig.emscripten.settings.EXPORTED_FUNCTIONS)")" \
  -sEXPORTED_RUNTIME_METHODS="$(node -p "JSON.stringify(require('emnapi').requiredConfig.emscripten.settings.EXPORTED_RUNTIME_METHODS)")" \
  -o wasm/stormlib.js -lemnapi-mt
# casclib: same, plus -DCASCLIB_NO_AUTO_LINK_LIBRARY and src/wasm/sockets_stub.cpp instead of common/Sockets.cpp
```

### Effort (rough)

- **Spike (stormlib first, then casclib):** compile, load, run the local test suites: 2-3 days.
- **Loader fallback, packaging, CI job, release wiring, docs:** 3-5 days.
- **Online CASC via `NODERAWSOCKETS` + replacement socket TU + async-only online path:** about 1 week, plus CDN test flakiness.
- **Browser target** (FS backend, COOP/COEP, CDN proxy/CORS, ESM bundle): separate project, 2+ weeks.

### Risks

- emnapi 2.x is in beta and its gyp path is "Experimental". Pin 1.11.x, and pin `emnapi`, `@emnapi/runtime` and `@emnapi/core` to the same version ("Each package should match the same version").
- Memory ceiling: 4 GB wasm32. Emscripten `MEMORY64` would lift it but was not researched against emnapi.
- Pthread pool startup, and keeping the Node process alive or shutting it down cleanly: emnapi notes `Module._uv_library_shutdown()` / `ctx.destroy()` for cleanup.
- Windows-host path semantics under NODERAWFS are untested.
- Performance regressions vs native are unmeasured.
- Supply chain: emsdk must be SHA-pinned (CLAUDE.md policy), and Dependabot will not track an emsdk *version* input.

## 5. Open questions

1. Does the Emscripten-generated module + `libemnapi-mt` support a fully synchronous load in Node (no top-level await) with `WASM_ASYNC_COMPILATION=0` and a background pthread pool? This is documented only for `instantiateAddonSync`/`loadAddonSync` in the 2.x README. Needs a spike.
2. Does npm/pnpm install a `cpu: ["wasm32"]` optional dependency on normal hosts? This decides between the separate-package and in-package approaches.
3. Peak memory of `CascOpenStorage` on a full WoW install, and whether it fits under 4 GB.
4. Do Blizzard CDN hosts (`*.patch.battle.net:1119`, `level3.blizzard.com`, …) send CORS headers? They decide whether a browser fetch-based backend is possible at all.
5. Is `NODERAWSOCKETS` reliable for CascLib's keep-alive socket cache (`Sockets.cpp:380-470`) and Ribbit (raw TCP 1119)?
6. Exact compile errors, if any, under emcc 7.x and wasi-sdk-35. Nothing was compiled for this report.

## Sources

Repo (this checkout):
- `packages/casclib/thirdparty/CascLib/src/CascPort.h`
- `packages/casclib/thirdparty/CascLib/src/common/{FileStream.cpp,Sockets.cpp,Sockets.h,Directory.cpp,Common.cpp,Path.h}`
- `packages/casclib/thirdparty/CascLib/src/CascFiles.cpp`
- `packages/stormlib/thirdparty/StormLib/src/{StormPort.h,FileStream.cpp,SMemUtf8.cpp}`
- `packages/stormlib/thirdparty/StormLib/src/bzip2/bzlib.c`
- `packages/stormlib/thirdparty/StormLib/src/libtomcrypt/src/headers/{tomcrypt_cfg.h,tomcrypt_macros.h,tomcrypt_custom.h}`
- `packages/stormlib/thirdparty/StormLib/src/libtommath/tommath.h`
- `packages/stormlib/thirdparty/StormLib/src/lzma/C/{Threads.c,LzmaEnc.c}`
- `packages/*/binding.gyp`, `packages/*/src/native_handle.h`, `packages/*/src/*.cpp`, `packages/*/lib/bindings.ts`
- `node_modules/node-gyp-build/node-gyp-build.js` (4.8.4), `.github/workflows/build-test.yml`

Primary external:
- emnapi README (main = 2.x, and `v1.x` branch): https://github.com/toyobayashi/emnapi
- emnapi docs: https://github.com/toyobayashi/emnapi-docs (`src/guide/multithreaded-async.md`, `src/guide/faq.md`, `src/reference/list.md`); npm `emnapi` dist-tags
- napi-rs WebAssembly docs: https://github.com/napi-rs/website/blob/main/content/docs/concepts/webassembly.en.mdx and `content/docs/cli/artifacts.en.mdx`
- Node.js `node:wasi`: https://nodejs.org/api/wasi.md
- Emscripten:
  - networking: https://github.com/emscripten-core/emscripten/blob/main/site/source/docs/porting/networking.rst
  - settings: https://github.com/emscripten-core/emscripten/blob/main/src/settings.toml (`NODERAWFS`, `NODERAWSOCKETS`, `MAXIMUM_MEMORY`, `WASM_ASYNC_COMPILATION`, `PTHREAD_POOL_SIZE`)
  - ChangeLog: https://github.com/emscripten-core/emscripten/blob/main/ChangeLog.md (6.0.2: NODERAWSOCKETS; 7.0.6-dev: `emscripten_dns_lookup_promise`)
  - pthreads: https://github.com/emscripten-core/emscripten/blob/main/site/source/docs/porting/pthreads.rst
  - Fetch: https://github.com/emscripten-core/emscripten/blob/main/site/source/docs/api_reference/fetch.rst
  - musl headers: `system/lib/libc/musl/include/{unistd.h,sys/stat.h,fcntl.h}`
- wasi-sdk README (Supported Targets, Notable Limitations): https://github.com/WebAssembly/wasi-sdk ; release `wasi-sdk-35`
- wasi-libc headers: https://github.com/WebAssembly/wasi-libc `libc-top-half/musl/include/{sys/mman.h,sys/socket.h,netdb.h,unistd.h,sys/stat.h,fcntl.h}`, `libc-bottom-half/headers/public/__header_fcntl.h`
- WASI: https://github.com/WebAssembly/WASI (README; `proposals/sockets/README.md`, Phase 3); preview1 witx: https://github.com/WebAssembly/WASI/blob/wasi-0.1/preview1/witx/wasi_snapshot_preview1.witx
- Clang target predefines: https://github.com/llvm/llvm-project/blob/main/clang/lib/Basic/Targets/OSTargets.h
- WebAssembly core spec: https://github.com/WebAssembly/spec (`document/core/syntax/instructions.rst` little-endian; `document/core/exec/instructions.rst:547-550` unaligned access)
- Upstream issues: https://github.com/ladislav-zezula/StormLib/issues/95 , https://github.com/ladislav-zezula/StormLib/issues/199 ; CascLib: no wasm/emscripten issues found
