// The bindings return Node Buffers, so emnapi needs a global Buffer, defined
// before emnapi.js loads (it reads globalThis.Buffer once, at load time). This
// minimal Uint8Array subclass is all emnapi uses; for the full Node Buffer API,
// use the `buffer` npm package instead. Works in pages and workers.
globalThis.Buffer ??= class Buffer extends Uint8Array {
  static from(src, offset, length) {
    if (src instanceof ArrayBuffer || (typeof SharedArrayBuffer === 'function' && src instanceof SharedArrayBuffer)) {
      return new Buffer(src, offset, length);                     // a view, like Node
    }
    const bytes = typeof src === 'string' ? new TextEncoder().encode(src) : src;
    const buf = new Buffer(bytes.length);
    buf.set(bytes);
    return buf;
  }
  static alloc(size) { return new Buffer(size); }
  static isBuffer(value) { return value instanceof Buffer; }
  toString() { return new TextDecoder().decode(this.slice()); }   // slice: TextDecoder rejects shared memory
};
