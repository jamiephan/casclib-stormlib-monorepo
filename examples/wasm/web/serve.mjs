// Tiny static server for the browser demos (no dependencies).
//
//   node examples/wasm/web/serve.mjs [port]
//
// It sends the two headers that make a page cross-origin isolated. The wasm
// build uses pthreads, which need SharedArrayBuffer, which browsers only enable
// on isolated pages. Any server works if it sends the same headers.

import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';

const port = Number(process.argv[2] ?? 8080);
const here = import.meta.dirname;
const packages = path.resolve(here, '../../../packages');

const pages = ['stormlib.html', 'casclib.html', 'casclib-worker.js', 'shared.js', 'shared.css'];
// The published packages export these folders as @jamiephan/<lib>-wasm/web/*.
const webBuild = (lib) => ['buffer-shim.js', 'emnapi.js', `${lib}.js`, `${lib}.wasm`]
  .map((name) => [`/${lib}/${name}`, path.join(packages, `${lib}-wasm/wasm/web`, name)]);

// URL path -> file on disk. Nothing else is served.
const routes = new Map([
  ['/', path.join(here, 'stormlib.html')],
  ...pages.map((name) => [`/${name}`, path.join(here, name)]),
  ...webBuild('stormlib'),
  ...webBuild('casclib'),
  ['/sample.stormmap', path.join(packages, 'stormlib/test/files/hero/s2ma/AlteracPass20260219.stormmap')],
]);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };

http.createServer((req, res) => {
  const file = routes.get(new URL(req.url, 'http://x').pathname);
  if (!file || !fs.existsSync(file)) {
    res.writeHead(404).end(file ? `missing ${file}: run "pnpm build:wasm" first` : 'not found');
    return;
  }
  res.writeHead(200, {
    'Content-Type': types[path.extname(file)] ?? 'application/octet-stream',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
  });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => {
  console.log(`StormLib: http://localhost:${port}/stormlib.html`);
  console.log(`CascLib:  http://localhost:${port}/casclib.html`);
});
