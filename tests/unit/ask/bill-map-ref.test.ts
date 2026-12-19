// The optional `bill` on the /api/ask body and the checked reference made from it (show on the map, task 2).
import { describe, expect, it } from "vitest";
import { parseBody } from "@/lib/ask/body";
import { currentCongress } from "@/lib/learn/walk";
import { billMapRef } from "@/lib/ask/bill-map-ref";

const first = { kind: "first_answer", person: "reporter", question: "Who lobbied on this?" };
const TODAY = "2026-12-19"; // the 119th Congress

describe("parseBody bill", () => {
  it("accepts a bill with a first answer", () => {
    const r = parseBody({ ...first, bill: "hr2698-119" });
    expect(r.ok && r.body.bill).toBe("hr2698-119");
  });
  it("rejects a bill on a panel", () => {
    const r = parseBody({ kind: "panel", person: "reporter", nodeId: "client:1", investigationId: "6b4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b0001", bill: "hr2698-119" });
    expect(r).toEqual({ ok: false, message: "Invalid request. bill: only with a first answer" });
  });
  it("rejects junk without echoing it", () => {
    const r = parseBody({ ...first, bill: "drop table" });
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.message).toMatch(/^Invalid request\. bill: /); expect(r.message).not.toContain("drop table"); }
  });
});

describe("billMapRef", () => {
  const ref = (bill?: string) => billMapRef({ ...first, bill } as never, TODAY);
  it("returns a ref for a bill in range", () => expect(ref("s1367-119")).toEqual({ type: "s", number: 1367, congress: 119 }));
  it("is null when absent", () => expect(ref()).toBeNull());
  it("is null before the loaded Congresses", () => expect(ref("hr1-116")).toBeNull());
  it("is null past the current Congress", () => expect(ref("hr1-120")).toBeNull());
  it("is null for junk", () => expect(ref("nonsense")).toBeNull());
  it("takes both ends of the range, not one past", () => {
    const now = currentCongress(TODAY);
    expect(ref("hr1-117")).toEqual({ type: "hr", number: 1, congress: 117 });
    expect(ref(`hr1-${now}`)).toEqual({ type: "hr", number: 1, congress: now });
    expect(ref(`hr1-${now + 1}`)).toBeNull();
  });
  it("is null for a number too big to be exact", () => expect(ref(`hr${"9".repeat(30)}-119`)).toBeNull());
  it("is null for bill number zero", () => expect(ref("hr0-119")).toBeNull());
  it("reads leading zeros as the plain number", () => expect(ref("hr0001-119")).toEqual({ type: "hr", number: 1, congress: 119 }));
});

describe("parseBody bill shape limits", () => {
  it("rejects an id of 41 characters or more", () => {
    expect(parseBody({ ...first, bill: `hr${"9".repeat(36)}-119` }).ok).toBe(false); // 2 + 36 + 4 = 42
  });
  it("accepts an id of exactly 40 characters", () => {
    expect(parseBody({ ...first, bill: `hr${"9".repeat(34)}-119` }).ok).toBe(true);
  });
  it("rejects uppercase", () => expect(parseBody({ ...first, bill: "HR1-119" }).ok).toBe(false));
  it("still parses beside employers, investigationId and nodeId on a first answer", () => {
    const extra = { employers: ["ACME"], investigationId: "6b4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b0002", nodeId: "client:1" };
    expect(parseBody({ ...first, bill: "hr2698-119", ...extra }).ok).toBe(true);
  });
});
