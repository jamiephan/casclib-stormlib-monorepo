# casclib-stormlib-monorepo

![GitHub Actions Workflow Status](https://img.shields.io/github/actions/workflow/status/jamiephan/casclib-stormlib-monorepo/release.yml?logo=github)
[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fcasclib?logo=npm&label=%40jamiephan%2Fcasclib)](https://www.npmjs.com/package/@jamiephan/casclib)
[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fstormlib?logo=npm&label=%40jamiephan%2Fstormlib)](https://www.npmjs.com/package/@jamiephan/stormlib)

A monorepo containing Node.js bindings, native and WebAssembly, for [**CascLib**](https://github.com/ladislav-zezula/CascLib) and [**StormLib**](https://github.com/ladislav-zezula/StormLib) - libraries for reading and writing Blizzard game archives.

## 📦 Packages

| Package | Reads | Runs on |
| --- | --- | --- |
| [`@jamiephan/casclib`](packages/casclib/README.md) | CASC storage (modern Blizzard games) | Node.js, native addon |
| [`@jamiephan/stormlib`](packages/stormlib/README.md) | MPQ archives (classic Blizzard games), also writes them | Node.js, native addon |
| [`@jamiephan/casclib-wasm`](packages/casclib-wasm/README.md) | Same as `casclib`, local storage only | Node.js on any platform, browsers (WebAssembly, experimental) |
| [`@jamiephan/stormlib-wasm`](packages/stormlib-wasm/README.md) | Same as `stormlib` | Node.js on any platform, browsers (WebAssembly, experimental) |

Each `-wasm` package has the same API and command line as its native counterpart. Start with the
native one, and use WebAssembly where it can't be installed or in a browser.

## Command Line

Both packages include CLIs that can be run as a `npx` command.

```bash
npx @jamiephan/casclib --help
npx @jamiephan/casclib list hero --online --mask "*.xml" --long
npx @jamiephan/casclib extract "/path/to/HeroesData" --mask "*.txt" --output ./out

npx @jamiephan/stormlib --help
npx @jamiephan/stormlib info ./war3map.w3x
npx @jamiephan/stormlib extract ./war3map.w3x --output ./war3map
npx @jamiephan/stormlib add ./data.mpq ./mod --prefix Scripts
```

| CLI | Commands |
| --- | --- |
| `casclib` | `info`, `list`, `cat`, `extract` for local storage, or online storage from Blizzard's CDN with `--online` |
| `stormlib` | `info`, `list`, `cat`, `extract`, `verify`, `create`, `add`, `remove` |

Both CLIs work the same way: `-m/--mask` and `-x/--exclude` select files (default
`*`, all files), `--json`/`--json-lines` give machine-readable output, `-f/--force`
allows overwriting, and `-v/--verbose` lists processed files and shows full error
details. Exit status is 0 on success, 1 on failure and 2 for invalid usage.

See the [CASC CLI reference](packages/casclib/docs/cli.md) and
[MPQ CLI reference](packages/stormlib/docs/cli.md) for options and examples.

## Documentation

All guides and references, for users and contributors: [docs](docs/README.md).
Runnable WebAssembly examples: [examples/wasm](examples/wasm/README.md).

## 📄 License

MIT

## Credits

- [CascLib](https://github.com/ladislav-zezula/CascLib) by Ladislav Zezula
- [StormLib](https://github.com/ladislav-zezula/StormLib) by Ladislav Zezula

For issues and questions:
- GitHub Issues: [Create an issue](https://github.com/jamiephan/casclib-stormlib-monorepo/issues)
