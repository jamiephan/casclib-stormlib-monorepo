// Helpers shared by the demo pages (classic script: plain globals).

const $ = (id) => document.getElementById(id);
const status = (text, isError = false) => { $('status').textContent = text; $('status').className = isError ? 'error' : ''; };

/** Wraps an event handler so that errors end up in the status line. */
const guard = (fn) => async (...args) => {
  try { await fn(...args); } catch (err) {
    if (err.name === 'AbortError') return;   // the user closed a file dialog
    console.error(err);
    status(`Error: ${err.message}${err.codeName ? ` (${err.codeName})` : ''}`, true);
  }
};

/** The wasm build uses pthreads, which need SharedArrayBuffer, which needs isolation. */
function requireIsolation() {
  if (!crossOriginIsolated) throw new Error('page is not cross-origin isolated; serve it with COOP/COEP headers (see serve.mjs)');
}

/** Text of the first 64 KiB, or a hex dump of the first 1 KiB of binary data. */
const previewText = (bytes) => (looksLikeText(bytes)
  ? new TextDecoder().decode(bytes.subarray(0, 64 * 1024))
  : hexDump(bytes.subarray(0, 1024)));

function looksLikeText(bytes) {
  const n = Math.min(bytes.length, 4096);
  for (let i = 0; i < n; i++) { const b = bytes[i]; if (b === 0 || b < 9 || (b > 13 && b < 32)) return false; }
  return true;
}
function hexDump(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 16) {
    const row = bytes.subarray(i, i + 16);
    s += i.toString(16).padStart(6, '0') + '  ' + [...row].map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(48) +
      '  ' + [...row].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('') + '\n';
  }
  return s;
}
function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function save(name, bytes) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes])), download: name.split(/[\\/]/).pop() });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
