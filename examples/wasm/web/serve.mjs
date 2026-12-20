// Tiny static server for the browser sample (no dependencies).
//
//   node examples/wasm/web/serve.mjs [port]      then open http://localhost:8080
//
// It sends the two headers that make the page cross-origin isolated
// (Cross-Origin-Opener-Policy + Cross-Origin-Embedder-Policy). The wasm build
// uses pthreads, which need SharedArrayBuffer, which browsers only enable on
// isolated pages. Any server works if it sends the same headers.

import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';

const repo = path.resolve(import.meta.dirname, '../../..');
const port = Number(process.argv[2] ?? 8080);

// URL path -> file on disk. Nothing else is served.
const routes = {
  '/': path.join(import.meta.dirname, 'index.html'),
  '/stormlib.js': path.join(repo, 'packages/stormlib/prebuilds/wasm32-web/stormlib.js'),
  '/stormlib.wasm': path.join(repo, 'packages/stormlib/prebuilds/wasm32-web/stormlib.wasm'),
  '/emnapi.js': path.join(repo, 'node_modules/@emnapi/runtime/dist/emnapi.iife.js'),
  '/sample.stormmap': path.join(repo, 'packages/stormlib/test/files/hero/s2ma/AlteracPass20260219.stormmap'),
};
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };

http.createServer((req, res) => {
  const file = routes[new URL(req.url, 'http://x').pathname];
  if (!file || !fs.existsSync(file)) {
    res.writeHead(404).end(file ? `missing ${path.relative(repo, file)}: run the web build first` : 'not found');
    return;
  }
  res.writeHead(200, {
    'Content-Type': types[path.extname(file)] ?? 'application/octet-stream',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
  });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}`));
