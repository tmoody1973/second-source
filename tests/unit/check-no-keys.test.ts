import { describe, expect, it } from "vitest";
import { findKeyValues } from "../../scripts/check-no-keys.mjs";

type Hit = { path: string; line: number };
const find = findKeyValues as (
  files: { path: string; text: string }[],
  secrets: string[],
) => Hit[];

const SECRET = "zz-test-secret-value-1234567890";

describe("findKeyValues", () => {
  it("returns path and 1-based line for a file containing a secret", () => {
    const files = [{ path: "a.ts", text: `const a = 1;\nconst k = "${SECRET}";\n` }];
    expect(find(files, [SECRET])).toEqual([{ path: "a.ts", line: 2 }]);
  });

  it("returns nothing for a clean file", () => {
    expect(find([{ path: "b.ts", text: "const b = 2;\n" }], [SECRET])).toEqual([]);
  });

  it("never returns the secret itself", () => {
    const files = [{ path: "a.ts", text: `x ${SECRET}` }];
    expect(JSON.stringify(find(files, [SECRET]))).not.toContain(SECRET);
  });

  it("ignores empty and very short secret values", () => {
    expect(find([{ path: "c.ts", text: "true 1 abc" }], ["", "1", "abc"])).toEqual([]);
  });
});

import { parseEnvValues, scan } from "../../scripts/check-no-keys.mjs";

describe("parseEnvValues", () => {
  const parse = parseEnvValues as (t: string) => string[];
  it("reads a plain value", () => expect(parse("A=plainvalue1")).toEqual(["plainvalue1"]));
  it("strips an unquoted inline comment", () =>
    expect(parse("A=abc123xyz   # exa.ai")).toEqual(["abc123xyz"]));
  it("handles an export prefix", () => expect(parse("export A=exported99")).toEqual(["exported99"]));
  it("keeps # inside double quotes", () =>
    expect(parse('A="ab#cd1234" # note')).toEqual(["ab#cd1234"]));
  it("unquotes single quotes", () => expect(parse("A='single-val-1'")).toEqual(["single-val-1"]));
  it("skips blank values and comment lines", () =>
    expect(parse("# c\nA=\nB=   # only comment\n\nC=real-value-1")).toEqual(["real-value-1"]));
});

describe("scan", () => {
  const run = scan as (o: {
    envText: string | null;
    files: { path: string; text: string }[];
    allowMissing?: boolean;
  }) => { code: number; hits: { path: string; line: number }[]; message?: string };
  it("exits 2 with a message when the env file is missing", () => {
    const r = run({ envText: null, files: [] });
    expect(r.code).toBe(2);
    expect(r.message).toBe("no .env.local found; nothing to scan against");
  });
  it("passes when missing and --allow-missing is set", () =>
    expect(run({ envText: null, files: [], allowMissing: true }).code).toBe(0));
  it("finds a commented secret by its bare value", () => {
    const r = run({ envText: "K=abcdef123456 # x", files: [{ path: "f", text: "\nabcdef123456" }] });
    expect(r).toMatchObject({ code: 1, hits: [{ path: "f", line: 2 }] });
  });
});
