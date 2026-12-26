'use strict';
// Loads the WebAssembly addon in Node.js. scripts/wasm/build.mjs writes this to
// wasm/node/index.cjs; it is what `#addon` means in the -wasm packages (see
// types/addon.d.ts for the contract).
const path = require('node:path');
const { getDefaultContext } = require('@emnapi/runtime');
const createModule = require('./__NAME__.js');

// The Emscripten factory is an async function, but the module is built with
// WASM_ASYNC_COMPILATION=0, so it is initialised before the factory's first
// await. Reading the object we pass in, instead of awaiting, keeps require()
// synchronous.
let ready = false;
const instance = { onRuntimeInitialized() { ready = true; } };
createModule(instance).catch((err) => { if (!ready) console.error(err); });
if (!ready) throw new Error('__NAME__.wasm did not initialise synchronously');

exports.native = instance.emnapiInit({
  context: getDefaultContext(),
  filename: path.join(__dirname, '__NAME__.js'),
});
exports.runtime = 'wasm';
