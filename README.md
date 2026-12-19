# casclib-stormlib-monorepo

![GitHub Actions Workflow Status](https://img.shields.io/github/actions/workflow/status/jamiephan/casclib-stormlib-monorepo/release.yml?logo=github)
[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fcasclib?logo=npm&label=%40jamiephan%2Fcasclib)](https://www.npmjs.com/package/@jamiephan/casclib)
[![NPM Version](https://img.shields.io/npm/v/%40jamiephan%2Fstormlib?logo=npm&label=%40jamiephan%2Fstormlib)](https://www.npmjs.com/package/@jamiephan/stormlib)

A monorepo containing Node.js native bindings for [**CascLib**](https://github.com/ladislav-zezula/CascLib) and [**StormLib**](https://github.com/ladislav-zezula/StormLib) - libraries for reading and writing Blizzard game archives.

## 📦 Packages

- **[@jamiephan/casclib](https://www.npmjs.com/package/@jamiephan/casclib)** - Native bindings for CascLib (CASC storage from modern Blizzard games) 
  - [./packages/casclib](./packages/casclib)
- **[@jamiephan/stormlib](https://www.npmjs.com/package/@jamiephan/stormlib)** - Native bindings for StormLib (MPQ archives from classic Blizzard games) 
  - [./packages/stormlib](./packages/stormlib)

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

See the [CASC CLI reference](packages/casclib/README.md#command-line) and
[MPQ CLI reference](packages/stormlib/README.md#command-line) for options and examples.

## 📄 License

MIT

## Credits

- [CascLib](https://github.com/ladislav-zezula/CascLib) by Ladislav Zezula
- [StormLib](https://github.com/ladislav-zezula/StormLib) by Ladislav Zezula

For issues and questions:
- GitHub Issues: [Create an issue](https://github.com/jamiephan/casclib-stormlib-monorepo/issues)
- Documentation: See individual package READMEs
