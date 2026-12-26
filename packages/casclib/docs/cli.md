# casclib command line

If you wish to use the command line interface instead of the library, you can run the following commands. Skip this section if you only intend to use the library programmatically.

```bash
npx @jamiephan/casclib --help
npx @jamiephan/casclib info "/path/to/HeroesData"
npx @jamiephan/casclib list "/path/to/HeroesData" --mask "*.xml" --long
npx @jamiephan/casclib cat "/path/to/HeroesData" "mods/core.stormmod/base.stormdata/DataBuildId.txt"
npx @jamiephan/casclib extract "/path/to/HeroesData" --mask "*.xml" --output ./out
```

| Command | Output / behavior |
| --- | --- |
| `info <storage>` | Product code, build number and total file count; `--json` for JSON |
| `list <storage>` | File names, one per line; `-l` adds sizes, `--json` prints an array of `{ name, size }`, `--json-lines` one object per line |
| `cat <storage> <file>` | Raw file bytes on stdout, with no added newline |
| `extract <storage> [files...]` | Extracts the named files, or all files matching `--mask` (default `*`, all files), into `-o, --output <dir>` (default `.`), keeping their paths |

## Online storage

With `--online`, `<storage>` is a [TACT product code](https://wowdev.wiki/TACT)
(`hero`, `s2`, `wow`, ...) and data is downloaded from Blizzard's CDN. The first
run can take several minutes; downloads are cached for later runs. Without options,
this connects to region `us` through `http://us.patch.battle.net:1119` and caches
under the system temp directory.

```bash
npx @jamiephan/casclib info hero --online
npx @jamiephan/casclib list hero --online --region eu --mask "*.xml"
npx @jamiephan/casclib extract hero --online --cache ./casc-cache --mask "*.txt" -o ./out
```

| Option | Meaning |
| --- | --- |
| `--region <code>` | Region such as `us`, `eu`, `kr` (default `us`) |
| `--cache <dir>` | Download cache (default `$CASCLIB_CACHE_DIR`, else `casclib` in the system temp directory, e.g. `/tmp/casclib`). The OS may clear temp, so point this at a lasting directory to keep downloads between sessions |
| `--cdn <url>` | CDN server (default `http://us.patch.battle.net:1119`) |

A raw CascLib connection string (`cache*product[*region]`) is still accepted in
place of the product code.

## Selecting files

`list` and `extract` take `-m, --mask <pattern>` (default `*`, all files) and
`-x, --exclude <pattern>`, both repeatable: a file is selected when it matches any mask and no exclude. `*` matches
any run of characters (including path separators) and `?` one character. Matching
ignores case and treats `/` and `\` as the same. Quote patterns so the shell does not
expand them. `--listfile <path>` supplies an external listfile to resolve file names.

## Conventions

- `extract` never overwrites existing files unless `-f, --force` is given. Names
  that would escape the output directory are skipped. A failed file is reported and
  extraction continues; the exit status is then 1.
- `-v, --verbose` lists each extracted file and shows full native error details.
- Errors go to stderr as `casclib: <file>: <reason>`. Exit status is 0 on success,
  1 on failure and 2 for invalid usage.
- `cat` and `extract` read each file into memory, so memory use scales with file size.
- Use `casclib <command> --help` for every option and `--version` for the package version.

Note: When installed globally (using `npm install -g @jamiephan/casclib`), the executable is named `casclib`.
