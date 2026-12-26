# Development

## Setup

Requires Node.js 26 or later, pnpm 12, and a C/C++ toolchain:

- **Windows:** Visual Studio build tools
- **Linux:** `build-essential`, `zlib1g-dev`, `libbz2-dev`
- **macOS:** Xcode command line tools (`xcode-select --install`)

```bash
git clone --recurse-submodules https://github.com/jamiephan/casclib-stormlib-monorepo.git
cd casclib-stormlib-monorepo
pnpm install
pnpm run rebuild      # native addons + TypeScript
```

If the build can't find `CascLib.h` or `StormLib.h`, the submodules are missing:
`git submodule update --init --recursive`.

The WebAssembly packages don't need the C/C++ toolchain, only Docker or Emscripten. See
[WebAssembly build](webassembly.md).

## Commands

Run from the repository root:

| Command | Does |
| --- | --- |
| `pnpm build` | TypeScript of all four packages |
| `pnpm run rebuild` | Native addons + TypeScript. Needed after changing `src/`, `binding.gyp` or a submodule. Not `pnpm rebuild`, which is a pnpm built-in |
| `pnpm test`, `pnpm test:coverage` | Native packages |
| `pnpm build:wasm` | WebAssembly modules (add `--docker` if Emscripten isn't installed) |
| `pnpm test:wasm` | WebAssembly packages. Run `pnpm build` and `pnpm build:wasm` first |
| `pnpm clean` | Remove build output |

One package: `pnpm --filter @jamiephan/casclib test`. One file or test, from the package
directory: `npx vitest run test/errors.test.ts` or `npx vitest run -t "name"`.

## Tests

- Vitest does not type-check. `pnpm typecheck` in a package does, and CI runs it.
- `casclib`'s `*.online-storage.test.ts` suites download from Blizzard's CDN: they are slow
  and need a network. `test/fake-storage.ts` is an in-memory binding for offline tests of
  the wrapper logic.
- `stormlib` uses the archives in `test/files/`.
- Native suites also run against the wasm packages, except `hero.online-storage.test.ts`,
  which is too slow there. A test that uses the
  built `dist/` must find it through `test/package-root.ts`, or it would test the native
  package twice. Behaviour specific to wasm goes in `packages/<lib>-wasm/test/`.

## Adding a native method

1. **C++** (`src/*.cpp`): implement it and register it with `InstanceMethod()` in `Init()`,
   under the upstream C name. Start with `RequireUsable(...)`. Throw `Napi::TypeError` for bad
   arguments and `ThrowCascError` / `ThrowStormError` when the library fails; never C++ `throw`.
2. **Declaration** (`lib/bindings.ts`): add it to the interface.
3. **Wrapper** (`lib/storage.ts`, `lib/archive.ts` or `lib/file.ts`): a camelCase method that
   calls the binding through `invoke(() => ...)` or `invokeAsync(() => ...)`, which translate errors.
4. **Test** (`test/*.test.ts`).
5. **Docs**: `docs/api.md`, and the table in `BINDING_NAMING_CONVENTION.md`.

```typescript
/** Removes unused space from the archive. */
compact(): boolean {
  return invoke(() => this.archive.SFileCompactArchive());
}
```

All of this applies to the wasm packages without further changes. A new upstream `.cpp` only
needs adding to `binding.gyp`.

A CLI change goes in both `lib/cli.ts` files where it applies to both (they share their
structure on purpose), and in `docs/cli.md`.

## Continuous integration

| Workflow | Runs |
| --- | --- |
| `pr-test.yml` | On pull requests and `master`: picks packages from the changed files, then calls the two below |
| `build-test.yml` | Native packages on 8 targets: Windows, macOS, Linux glibc and musl, each x64 and arm64 |
| `build-test-wasm.yml` | WebAssembly packages, once, on Linux |
| `release.yml` | On `master`: release pull requests, and publishing once one is merged |

## Releases

[release-please](https://github.com/googleapis/release-please) does versioning. Use
[Conventional Commits](https://www.conventionalcommits.org/) and never edit versions, tags or
the manifest by hand.

- Only commits that touch `packages/<pkg>/` count for a package.
- `<lib>` and `<lib>-wasm` are linked: they always release together, with the same version, in
  one release pull request. That is how a change in the shared sources reaches the wasm package.
- Merging the pull request builds and tests everything again, publishes to npm with provenance,
  and makes the GitHub releases public.

npm trusted publishing is configured per package on npmjs.com and can only be set up for a
package that already exists. A new package therefore needs one manual `npm publish` first.
