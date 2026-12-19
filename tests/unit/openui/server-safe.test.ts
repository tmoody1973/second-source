import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// promptFor runs in the Next server (the agent route). A "use client" module there arrives as a client reference, not
// the real object, so nothing promptFor imports may be one. Walk the local import graph from prompts.ts.
const ROOT = resolve(".");
const EXT = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
const resolveLocal = (from: string, spec: string): string | null => {
  const base = spec.startsWith("@/") ? resolve(ROOT, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (base === null) return null; // a package: not ours to walk
  for (const e of EXT) if (existsSync(base + e) && /\.(ts|tsx)$/.test(base + e)) return base + e;
  return null;
};
const importsOf = (file: string): string[] =>
  [...readFileSync(file, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']/g)].map((m) => (m[1] ?? m[2]) as string);
const firstStatement = (file: string): string => {
  const text = readFileSync(file, "utf8").replace(/^(\s*\/\/[^\n]*\n|\s*\/\*[\s\S]*?\*\/)*/, "");
  return text.trimStart().slice(0, 40);
};

function reachable(entry: string): string[] {
  const seen = new Set<string>();
  const walk = (f: string) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const s of importsOf(f)) {
      const r = resolveLocal(f, s);
      if (r) walk(r);
    }
  };
  walk(entry);
  return [...seen];
}

describe("promptFor's import graph", () => {
  const files = reachable(resolve("lib/openui/prompts.ts"));

  it("reaches the prompt library and the schemas", () => {
    expect(files.map((f) => f.replace(`${ROOT}/`, ""))).toEqual(expect.arrayContaining(["lib/openui/prompt-library.ts", "lib/map/schema.ts"]));
  });

  it('reaches no file whose first statement is "use client"', () => {
    const offenders = files.filter((f) => /^["']use client["']/.test(firstStatement(f))).map((f) => f.replace(`${ROOT}/`, ""));
    expect(offenders).toEqual([]);
  });
});
