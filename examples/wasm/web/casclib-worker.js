// casclib runs here, not on the page. CascLib reads files synchronously, and the
// only way to read a user's File objects synchronously is FileReaderSync, which
// only exists in workers. Emscripten's WORKERFS wraps exactly that: it mounts
// File/Blob objects as a read-only directory and reads byte ranges on demand,
// so a multi-GB game install is never copied.
//
// Messages: { id, type: 'ping' | 'open' | 'list' | 'read', ... } -> { id, result } | { id, error }

// casclib/ is @jamiephan/casclib-wasm/web/. Order matters: emnapi reads
// globalThis.Buffer when it loads.
importScripts('casclib/buffer-shim.js', 'casclib/emnapi.js', 'casclib/casclib.js');

// Emscripten spawns its pthread workers from the script that loaded it, which
// is this file (Emscripten 6 has no option to point them elsewhere). In those,
// casclib.js has already started its pthread runtime by itself (the
// "em-pthread" worker name), so skip the demo code below.
if (self.name !== 'em-pthread') {
  const MOUNT = '/game';
  let Module;    // Emscripten module (Module.FS)
  let casc;      // raw N-API binding: { Storage, File, CascStorageProduct, ... }
  let storage;   // the open casc.Storage

  const ready = (async () => {
    // In a worker, casclib.wasm is looked up next to *this* script by default.
    Module = await casclibWasm({ locateFile: (name) => `casclib/${name}` });
    casc = Module.emnapiInit({ context: emnapi.getDefaultContext() });
  })();

  const handlers = {
    ping() { return true; },   // resolves once casclib.wasm is loaded

    // files: [{ path: 'HeroesData/data/data.000', file: File }, ...], paths relative to the install folder
    open({ files }) {
      if (storage) { storage.CascCloseStorage(); storage = undefined; }
      const { FS } = Module;
      if (FS.analyzePath(MOUNT).exists) FS.unmount(MOUNT); else FS.mkdir(MOUNT);
      FS.mount(FS.filesystems.WORKERFS, { blobs: files.map(({ path, file }) => ({ name: path, data: file })) }, MOUNT);

      const t0 = performance.now();
      const s = new casc.Storage();
      s.CascOpenStorage(MOUNT, 0);
      storage = s;
      const product = storage.CascGetStorageInfo(casc.CascStorageProduct);
      const total = storage.CascGetStorageInfo(casc.CascStorageTotalFileCount);
      return { codeName: product.codeName, buildNumber: product.buildNumber, fileCount: total.fileCount, ms: performance.now() - t0 };
    },

    // CASC wildcard mask, matched natively. Returns the first `limit` matches and the total.
    list({ mask, limit }) {
      const find = storage.findFiles(mask || '*');
      const files = [];
      let total = 0;
      try {
        for (let f; (f = find.next()); total++) {
          if (files.length < limit) files.push({ name: f.fileName, size: f.fileSize, available: f.available });
        }
      } finally {
        find.close();
      }
      return { files, total };
    },

    read({ name }) {
      const file = storage.CascOpenFile(name, 0);
      try {
        const bytes = file.readFileAll().slice();   // own copy, so it can be transferred
        return { bytes: bytes.buffer };
      } finally {
        file.CascCloseFile();
      }
    },
  };

  self.onmessage = async ({ data }) => {
    const { id, type, ...args } = data;
    try {
      await ready;
      const result = handlers[type](args);
      self.postMessage({ id, result }, result?.bytes ? [result.bytes] : []);
    } catch (err) {
      self.postMessage({ id, error: { message: err?.message ?? String(err), codeName: err?.codeName } });
    }
  };
}
