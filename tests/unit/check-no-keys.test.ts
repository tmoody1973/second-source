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
