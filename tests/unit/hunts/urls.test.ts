import { describe, expect, it } from "vitest";
import { ldaPrintUrl, urls } from "@/lib/hunts/common";

describe("urls", () => {
  it("maps each uuid to its own URL, falling back to the print page", () => {
    const m = urls([{ filing_uuid: "a", filing_document_url: "https://x/a" }, { filing_uuid: "b" }]);
    expect(m.a).toBe("https://x/a");
    expect(m.b).toBe(ldaPrintUrl("b"));
  });
  it("an id named like an Object member is not found, so callers fall back to the print URL", () => {
    const m = urls([{ filing_uuid: "a", filing_document_url: "https://x/a" }]);
    for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
      expect(m[id] || ldaPrintUrl(id), id).toBe(ldaPrintUrl(id));
    }
  });
  it("a filing whose own uuid is __proto__ is still looked up", () => {
    expect(urls([{ filing_uuid: "__proto__", filing_document_url: "https://x/p" }])["__proto__"]).toBe("https://x/p");
  });
});
