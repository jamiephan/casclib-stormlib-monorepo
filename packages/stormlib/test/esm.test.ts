/**
 * The package ships CommonJS only; ESM consumers rely on Node's CJS
 * named-export detection (cjs-module-lexer) to `import { Archive } from ...`.
 * Guard that from a real Node ESM context (Vitest's own loader would hide it).
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { pathToFileURL } from "url";
import { packageRoot } from "./package-root";

const dist = path.join(packageRoot, "dist/index.js");

describe.skipIf(!fs.existsSync(dist))("ESM import of the built package", () => {
  it("exposes every CommonJS export as a named ESM export", () => {
    const url = pathToFileURL(dist).href;
    const script = `
      import * as esm from ${JSON.stringify(url)};
      import { createRequire } from "module";
      const cjs = createRequire(import.meta.url)(${JSON.stringify(dist)});
      const missing = Object.keys(cjs).filter(k => !(k in esm));
      if (missing.length) throw new Error("missing ESM exports: " + missing.join(", "));
      if (typeof esm.Archive !== "function" || esm.default.Archive !== esm.Archive) throw new Error("bad Archive export");
      console.log(Object.keys(cjs).length);
    `;
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
    expect(Number(out.trim())).toBeGreaterThan(50);
  });
});
