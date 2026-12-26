# stormlib command line

If you wish to use the command line interface instead of the library, you can run the following commands. Skip this section if you only intend to use the library programmatically.

```bash
npx @jamiephan/stormlib --help
npx @jamiephan/stormlib info ./war3map.w3x
npx @jamiephan/stormlib list ./war3map.w3x --mask "*.j" --long
npx @jamiephan/stormlib cat ./war3map.w3x war3map.j
npx @jamiephan/stormlib extract ./war3map.w3x --output ./war3map
npx @jamiephan/stormlib verify ./war3map.w3x
```

| Command | Output / behavior |
| --- | --- |
| `info <archive>` | Format version, header offset, archive and sector size, hash/block table sizes, file capacity, file count and size totals, signature type; `--json` for JSON |
| `list <archive>` | File names, one per line; `-l` adds size and compressed size, `--json` prints an array of `{ name, size, compressedSize }`, `--json-lines` one object per line |
| `cat <archive> <file>` | Raw file bytes on stdout, with no added newline |
| `extract <archive> [files...]` | Extracts the named files, or all files matching `--mask` (default `*`, all files), into `-o, --output <dir>` (default `.`), keeping their paths |
| `verify <archive> [files...]` | Checks sector CRCs, CRC32 and MD5 checksums and the archive signature; prints failures (all files with `-v`) and a summary |
| `create <archive>` | Creates an empty MPQ with an internal listfile |
| `add <archive> <sources...>` | Adds files, or directories recursively |
| `remove <archive> <files...>` | Removes entries |

Create and modify an archive:

```bash
npx @jamiephan/stormlib create ./data.mpq --format-version 2 --attributes
npx @jamiephan/stormlib add ./data.mpq ./config.json                  # stored as config.json
npx @jamiephan/stormlib add ./data.mpq ./mod --prefix Scripts         # contents of ./mod under Scripts\
npx @jamiephan/stormlib add ./data.mpq ./new.json --name config.json --force
npx @jamiephan/stormlib remove ./data.mpq config.json
```

| Option | Meaning |
| --- | --- |
| `create --format-version <1-4>` | MPQ format (default 1, the most widely readable) |
| `create --max-files <n>` | Initial file capacity (default 1000); `add` grows it automatically when needed |
| `create --attributes` | Store an `(attributes)` file with CRC32/MD5 checksums, which `verify` checks |
| `create -f, --force` | Replace an existing file |
| `add -n, --name <name>` | Archive name for a single source file (default: its base name) |
| `add -p, --prefix <dir>` | Archive directory to add under (default: the root) |
| `add -c, --compression <method>` | `zlib` (default), `bzip2`, `lzma`, `pkware` or `none`. Older games may only read `zlib`/`pkware` |
| `add -f, --force` | Replace existing entries |

A directory source adds its contents, named relative to the directory (symlinks are
not followed). Archive names are stored with `\` separators; `/` is accepted
anywhere a name is typed.

## Selecting files

`list`, `extract` and `verify` take `-m, --mask <pattern>` (default `*`, all files) and
`-x, --exclude <pattern>`, both repeatable: a file is selected when it matches any mask and no
exclude. `*` matches any run of characters (including path separators) and `?` one
character. Matching ignores case and treats `/` and `\` as the same. Quote patterns so
the shell does not expand them. Listings include internal entries such as
`(listfile)`; use `-x "(*"` to hide them. `--listfile <path>` (repeatable, also on
`info`) merges external listfiles so entries without a stored name can be listed.

## Conventions

- Read commands open the archive read-only.
- `extract` never overwrites existing files unless `-f, --force` is given. Names that
  would escape the output directory are skipped.
- Batch commands (`extract`, `add`, `remove`, `verify`) report each failure and
  continue; the exit status is then 1.
- `-v, --verbose` lists each processed file and shows full native error details.
- Errors go to stderr as `stormlib: <file>: <reason>`. Exit status is 0 on success,
  1 on failure and 2 for invalid usage.
- `cat` and `extract` read each file into memory, so memory use scales with file size.
  Prefer `extract` for binary files when using shells that may transform redirected
  stdout.
- Use `stormlib <command> --help` for every option and `--version` for the package version.

Note: When installed globally (using `npm install -g @jamiephan/stormlib`), the executable is named `stormlib`.
