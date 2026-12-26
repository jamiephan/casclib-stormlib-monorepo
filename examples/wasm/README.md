# WebAssembly examples

Build the packages first, from the repository root:

```bash
pnpm install --ignore-scripts   # skips compiling the native addons
pnpm build:wasm --docker
pnpm build
```

## Node.js

| Command | Shows |
| --- | --- |
| `node examples/wasm/node/stormlib.mjs` | Create, list and read an MPQ archive |
| `node examples/wasm/node/stormlib-raw-binding.mjs` | The same with the low-level binding |
| `node examples/wasm/node/casclib.mjs "<game folder>"` | Read an installed game's CASC storage |

## Browser

```bash
node examples/wasm/web/serve.mjs
```

- <http://localhost:8080/stormlib.html>: open, preview and create MPQ archives. They are copied
  into the module's memory. Add `?sample` to open a bundled map.
- <http://localhost:8080/casclib.html>: browse an installed game. CascLib runs in
  `casclib-worker.js` and reads the chosen folder on demand, without copying it.
