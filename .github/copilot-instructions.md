# Copilot instructions

pnpm monorepo with Node-API bindings for CascLib (CASC) and StormLib (MPQ), each published as a
native package (`packages/<lib>`) and a WebAssembly package (`packages/<lib>-wasm`) built from
the same sources.

Read before changing code:

- [CLAUDE.md](../CLAUDE.md): rules and pitfalls for coding agents, whichever tool you are
- [docs/architecture.md](../docs/architecture.md): how the packages share sources
- [docs/development.md](../docs/development.md): commands, tests, adding a native method
- [docs/webassembly.md](../docs/webassembly.md): the WebAssembly build

Update the docs with the code: `packages/<lib>/docs/api.md` for API changes, `docs/cli.md` there
for CLI changes, and JSDoc on the wrapper classes.
