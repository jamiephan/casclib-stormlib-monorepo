/**
 * lib/constants.ts mirrors StormLib.h by hand. Monthly submodule bumps can
 * change the header underneath it, so check every exported constant that has a
 * same-named numeric #define against the header actually being compiled.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";
import * as constants from "../lib/constants";

const HEADER = path.join(__dirname, "../thirdparty/StormLib/src/StormLib.h");

/** Numeric `#define NAME value` lines; values are literals or `(A | B)` of earlier names. */
function parseDefines(source: string): Map<string, number> {
  const defines = new Map<string, number>();
  const line = /^\s*#define\s+([A-Z_][A-Z0-9_]*)\s+(.+?)\s*(?:\/\/.*)?$/gm;
  for (const [, name, raw] of source.matchAll(line)) {
    const expr = raw.replace(/\/\*.*?\*\//g, "").trim();
    // Only plain integer expressions: literals, names already seen, | & << >> ( ) ~ + -
    const substituted = expr
      .replace(/\b(0x[0-9a-fA-F]+|\d+)[uUlL]*\b/g, "$1")
      .replace(/\b[A-Z_][A-Z0-9_]*\b/g, ref => (defines.has(ref) ? String(defines.get(ref)) : "NaN"));
    if (!/^[\s0-9a-fA-FxX|&<>()~+\-NaN]+$/.test(substituted) || substituted.includes("NaN")) continue;
    try {
      const value = Function(`"use strict"; return (${substituted});`)() as number;
      if (Number.isFinite(value)) defines.set(name, value >>> 0);
    } catch {
      /* not an expression we model */
    }
  }
  return defines;
}

describe("StormLib constants match StormLib.h", () => {
  const defines = parseDefines(fs.readFileSync(HEADER, "utf8"));
  const exported = Object.entries(constants).filter(
    (entry): entry is [string, number] => typeof entry[1] === "number" && defines.has(entry[0])
  );

  it("finds a meaningful number of shared names (parser sanity check)", () => {
    expect(exported.length).toBeGreaterThan(100);
  });

  it.each(exported)("%s", (name, value) => {
    expect(value >>> 0).toBe(defines.get(name));
  });

  it("version string comes from the compiled header", () => {
    const str = /#define\s+STORMLIB_VERSION_STRING\s+"([^"]+)"/.exec(fs.readFileSync(HEADER, "utf8"))![1];
    expect(constants.STORMLIB_VERSION_STRING).toBe(str);
  });
});
