// Which Congress a bill question means (the owner's S. 1367 bug): a bare number is the current Congress; a named year or Congress
// picks that one. The screen says which, in plain words, with a way to search the other.
import { describe, expect, it } from "vitest";
import { billScope, scopeEvent } from "@/lib/ask/bill-scope";
import { buildMessage } from "@/lib/ask/message";

const NOW = new Date("2026-12-17T12:00:00Z");

describe("billScope", () => {
  it("the current Congress is Washington's year, not UTC's: 11:30 pm Eastern on Dec 31, 2026 is still the 119th (quality 13)", () => {
    expect(billScope("Who lobbied on S. 1367?", new Date("2026-12-31T23:30:00-05:00"))).toMatchObject({ congress: 119, current: 119 });
  });
  it("a fiscal year is the Congress of the year before it, and the year in an Act's title is no year at all (review I3)", () => {
    expect(billScope("Who lobbied on the NDAA for Fiscal Year 2025 (H.R. 8070)?", NOW)).toMatchObject({ congress: 118, named: true });
    expect(billScope("Who lobbied on the FY2025 NDAA, H.R. 8070?", NOW)).toMatchObject({ congress: 118, named: true });
    expect(billScope("Who lobbied on the FY 2026 NDAA, H.R. 8070?", NOW)).toMatchObject({ congress: 119, named: true });
    expect(billScope("Who lobbied on the NO FAKES Act of 2024 (S. 4875)?", NOW)).toMatchObject({ congress: 119, named: false });
    expect(billScope("Who lobbied on the Consolidated Appropriations Act, 2024 (H.R. 2882)?", NOW)).toMatchObject({ congress: 119, named: false });
    expect(billScope("Who lobbied on H.R. 8070 in 2024?", NOW)).toMatchObject({ congress: 118, named: true });
    expect(billScope("Who lobbied on the NDAA for Fiscal Year 2025 (H.R. 8070) in 2024?", NOW)).toMatchObject({ congress: 118, named: true });
  });

  it("reads a simple or concurrent resolution as a bill of the current Congress (review I2)", () => {
    expect(billScope("Who lobbied on H.Res. 5?", NOW)).toMatchObject({ bills: [{ congress: 119, type: "hres", number: 5 }], labels: ["H.Res. 5"], ids: ["bill:hres5-119"] });
    expect(billScope("Who lobbied on S. Con. Res. 3?", NOW)?.ids).toEqual(["bill:sconres3-119"]);
  });

  it("a bare number means the current Congress, the 119th (2025-2026)", () => {
    expect(billScope("Who lobbied on S. 1367?", NOW)).toEqual({
      bills: [{ congress: 119, type: "s", number: 1367 }], labels: ["S. 1367"], ids: ["bill:s1367-119"], congress: 119, years: [2025, 2026], current: 119, named: false,
    });
  });

  it("reads S.1367 and S 1367 the same way", () => {
    expect(billScope("Who lobbied on S.1367?", NOW)?.bills).toEqual([{ congress: 119, type: "s", number: 1367 }]);
    expect(billScope("who lobbied on s 1367", NOW)?.bills).toEqual([{ congress: 119, type: "s", number: 1367 }]);
  });

  it("the /learn handoff question names the bill and the current Congress", () => {
    expect(billScope("Who lobbied on the NO FAKES Act (S. 1367)?", NOW)).toMatchObject({ congress: 119, named: false, bills: [{ type: "s", number: 1367 }] });
  });

  it("a named year picks that year's Congress", () => {
    expect(billScope("Who lobbied on S. 1367 in 2007?", NOW)).toMatchObject({ congress: 110, years: [2007, 2008], named: true });
  });

  it("a named Congress picks it", () => {
    expect(billScope("Who lobbied on S. 1367 in the 110th Congress?", NOW)).toMatchObject({ congress: 110, named: true });
  });

  it("a bill number is never read as a year", () => {
    expect(billScope("Who lobbied on H.R. 2025?", NOW)).toMatchObject({ congress: 119, named: false, bills: [{ type: "hr", number: 2025 }] });
  });

  it("keeps a companion the question names", () => {
    expect(billScope("Who lobbied on S. 1367 and H.R. 2794?", NOW)?.bills).toEqual([{ congress: 119, type: "s", number: 1367 }, { congress: 119, type: "hr", number: 2794 }]);
  });

  it("is null for a question that names no bill", () => {
    expect(billScope("Who lobbied on artificial intelligence in 2026?", NOW)).toBeNull();
  });
});

describe("scopeEvent", () => {
  it("says the current Congress was picked and offers the earlier one", () => {
    const s = billScope("Who lobbied on S. 1367?", NOW);
    expect(scopeEvent(s!)).toEqual({
      type: "bill_scope",
      text: "Showing S. 1367 from the current Congress (2025-2026). Bill numbers start over every two years.",
      other: { label: "Search S. 1367 from 2023-2024 instead", question: "Who lobbied on S. 1367 in the 118th Congress?" },
    });
  });

  it("says an older Congress was asked for and offers the current one", () => {
    const s = billScope("Who lobbied on S. 1367 in 2007?", NOW);
    expect(scopeEvent(s!)).toEqual({
      type: "bill_scope",
      text: "Showing S. 1367 from the 110th Congress (2007-2008), as asked. Bill numbers start over every two years.",
      other: { label: "Search S. 1367 from the current Congress (2025-2026) instead", question: "Who lobbied on S. 1367 in the 119th Congress?" },
    });
  });
});

describe("the agent's message", () => {
  it("tells the agent which Congress the bill is, how to search it, and which bill boxes to draw", () => {
    const m = buildMessage({ kind: "first_answer", person: "reporter", question: "Who lobbied on S. 1367?", billScope: billScope("Who lobbied on S. 1367?", NOW) });
    expect(m).toMatch(/S\. 1367 of the 119th Congress \(2025 and 2026\)/);
    expect(m).toMatch(/filing_specific_lobbying_issues "S\. 1367"/);
    expect(m).toMatch(/get_bill with congress 119/);
    expect(m).toMatch(/only bill:s1367-119/);
  });

  it("says nothing about bills for a question that names none", () => {
    expect(buildMessage({ kind: "first_answer", person: "reporter", question: "Who lobbied on AI?", billScope: null })).not.toMatch(/Congress/);
  });
});
