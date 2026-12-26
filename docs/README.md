# Documentation

## Using the packages

| Package | Start here | Reference |
| --- | --- | --- |
| `@jamiephan/casclib` | [README](../packages/casclib/README.md) | [Guide](../packages/casclib/docs/guide.md) · [API](../packages/casclib/docs/api.md) · [CLI](../packages/casclib/docs/cli.md) |
| `@jamiephan/stormlib` | [README](../packages/stormlib/README.md) | [Guide](../packages/stormlib/docs/guide.md) · [API](../packages/stormlib/docs/api.md) · [CLI](../packages/stormlib/docs/cli.md) |
| `@jamiephan/casclib-wasm` | [README](../packages/casclib-wasm/README.md) | Same API and CLI as `casclib` |
| `@jamiephan/stormlib-wasm` | [README](../packages/stormlib-wasm/README.md) | Same API and CLI as `stormlib` |

## Working on this repository

| Document | Contents |
| --- | --- |
| [Architecture](architecture.md) | How the four packages share one set of sources; the layers inside a package |
| [Development](development.md) | Setup, commands, tests, adding a native method, releases |
| [WebAssembly build](webassembly.md) | Build pipeline, toolchain pins, upstream patches, browser build |
| [WebAssembly research](research/wasm-wasi-port.md) | Why Emscripten + emnapi; benchmarks. A dated record, not maintained |
