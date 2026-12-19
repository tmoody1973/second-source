// Review C1 (bill-work-review.md): a solid line is one filed record. A filing that names the bill's number is about that bill
// only if its period reaches the bill's introduction and its text does not tie the number to another Act, a law or a Congress.
// Every filing here is a real lda.gov record (tests/fixtures/lda/bill-match and filings), recorded 2026-12-17.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { billMatch, billMatches, ordinal, type BillFacts, type BillRef, type LdaFiling } from "@/lib/sources/lda";

const filing = (uuid: string) => {
  const dir = existsSync(`tests/fixtures/lda/bill-match/${uuid}.json`) ? "bill-match" : "filings";
  return JSON.parse(readFileSync(`tests/fixtures/lda/${dir}/${uuid}.json`, "utf8")) as LdaFiling;
};
const facts = (file: string): BillFacts => {
  const b = JSON.parse(readFileSync(`tests/fixtures/congress/${file}.json`, "utf8")).bill.bill;
  return { title: b.title, introducedDate: b.introducedDate };
};

const s1367: BillRef = { congress: 119, type: "s", number: 1367 };
const hr4346: BillRef = { congress: 118, type: "hr", number: 4346 };
const NO_FAKES = facts("s1367-119"); // introduced 2025-04-09
const SMALL_BANK = facts("hr4346-118"); // the 118th Congress's H.R. 4346: Small Bank Holding Company Relief Act of 2023, introduced 2023-06-23

describe("billMatch: the filing's period against the bill's introduction", () => {
  it("leaves out a Q1 2025 filing that names S. 1367: it covers January to March, before the bill was introduced", () => {
    for (const u of ["43876fcf-564b-4783-be19-2512786c6a80", "d1fc7251-32b4-4f44-b803-6888f5e8aa05", "b45fcc71-357f-4dd1-8bc2-52fe5b1a3245"]) {
      expect(billMatch(filing(u), s1367, NO_FAKES).tier).toBe("no");
      expect(billMatches(filing(u), s1367, NO_FAKES)).toBe(false);
    }
  });

  it("keeps a 2026 filing that names S. 1367 and the NO FAKES Act", () => {
    for (const u of ["9c77e617-034a-4699-9be7-ad87582b6061", "00378105-c9a7-4056-9518-092b71a301a1", "3754d07c-7ecc-4531-85c0-e4c3de7642a6"]) {
      expect(billMatch(filing(u), s1367, NO_FAKES).tier).toBe("match");
    }
  });

  it("leaves out a Q1 2023 CHIPS filing: H.R. 4346 of the 118th Congress was introduced in June", () => {
    expect(billMatch(filing("4e5b0783-954e-411d-8466-cab90e0f8896"), hr4346, SMALL_BANK).tier).toBe("no");
  });
});

describe("billMatch: the text next to the number", () => {
  it("is a near match when the number is tied to the CHIPS and Science Act (the 117th Congress's H.R. 4346)", () => {
    for (const u of ["c6c316ee-48ac-4a7b-ac1a-756e8c53845f", "d4da02ba-72e9-4033-b661-134cfeacba6e", "34e3655d-0a2f-400a-8559-9c2773029c4e"]) {
      const m = billMatch(filing(u), hr4346, SMALL_BANK);
      expect(m.tier).toBe("near");
      expect(billMatches(filing(u), hr4346, SMALL_BANK)).toBe(false);
    }
    expect(billMatch(filing("c6c316ee-48ac-4a7b-ac1a-756e8c53845f"), hr4346, SMALL_BANK)).toMatchObject({ why: expect.stringContaining("Science Act") });
  });

  it("matches the 2023 filing that lists H.R. 4346 as the Small Bank Holding Company Relief Act, after another Act's number", () => {
    expect(billMatch(filing("9f3db4d1-bbf9-4cad-8f23-686f8f74a51d"), hr4346, SMALL_BANK).tier).toBe("match");
  });

  const mk = (description: string): LdaFiling => ({
    filing_uuid: "u", filing_type: "Q3", filing_year: 2025, filing_period: "third_quarter", registrant: { id: 1 }, client: { id: 2 }, lobbying_activities: [{ description }],
  });

  it("is a near match on a public law or another Congress next to the number", () => {
    expect(billMatch(mk("Implementation of P.L. 117-167, S. 1367"), s1367, NO_FAKES).tier).toBe("near");
    expect(billMatch(mk("S. 1367 (Public Law) implementation"), s1367, NO_FAKES).tier).toBe("near");
    expect(billMatch(mk("S. 1367 of the 118th Congress"), s1367, NO_FAKES).tier).toBe("near");
    expect(billMatch(mk("S. 1367 of the 119th Congress"), s1367, NO_FAKES).tier).toBe("match");
    expect(billMatch(mk("S. 1367, P.L. 119-4"), s1367, NO_FAKES).tier).toBe("match"); // a law of the bill's own Congress
  });

  it("reads only the stretch that belongs to this number", () => {
    expect(billMatch(mk("S. 1367, NO FAKES Act; H.R. 1, One Big Beautiful Bill Act"), s1367, NO_FAKES).tier).toBe("match");
    expect(billMatch(mk("H.R. 2794 / S. 1367 - NO FAKES Act S. XXXX - Generative AI Copyright Disclosure Act of 2024"), s1367, NO_FAKES).tier).toBe("match");
    expect(billMatch(mk("Monitor S. 1367 and HR 2794 -- NO FAKES Act"), s1367, NO_FAKES).tier).toBe("match");
  });

  it("does not judge the Act without the bill's title, and checks no date without its introduction", () => {
    expect(billMatch(mk("S. 1367, the CHIPS and Science Act"), s1367).tier).toBe("match");
    expect(billMatch(filing("43876fcf-564b-4783-be19-2512786c6a80"), s1367).tier).toBe("match");
  });

  it("is no when the number is not there or the year is outside the Congress", () => {
    expect(billMatch(mk("S. 13670"), s1367, NO_FAKES).tier).toBe("no");
    expect(billMatch({ ...mk("S. 1367"), filing_year: 2024 }, s1367, NO_FAKES).tier).toBe("no");
  });
});

// Review I2: resolutions fell back into the oldest-first bug: "H.Res. 5" was not read as a bill number, so no scope line was set
// and lda.gov was searched across every year. Simple and concurrent resolutions are bills of their Congress like any other.
describe("resolutions", () => {
  const mk = (description: string): LdaFiling => ({
    filing_uuid: "u", filing_type: "Q3", filing_year: 2025, filing_period: "third_quarter", registrant: { id: 1 }, client: { id: 2 }, lobbying_activities: [{ description }],
  });
  it("reads every resolution's number out of text, apart from the bill of the same number", async () => {
    const { billsIn, billLabel, billSpellings, onlyBills } = await import("@/lib/sources/lda");
    expect(billsIn("H.Res. 5; S. Res. 12, S.Con.Res. 3 and H. Con. Res. 14, H.R. 5")).toEqual([
      { type: "hres", number: 5 }, { type: "sres", number: 12 }, { type: "sconres", number: 3 }, { type: "hconres", number: 14 }, { type: "hr", number: 5 },
    ]);
    expect(onlyBills("H.Res. 5")).toBe(true);
    expect(billLabel({ type: "sconres", number: 3 })).toBe("S.Con.Res. 3");
    expect(billSpellings({ type: "hres", number: 5 })).toContain('"H.Res. 5"');
  });
  it("matches a resolution's own number and not the bill or joint resolution of that number", () => {
    const hres5: BillRef = { congress: 119, type: "hres", number: 5 };
    expect(billMatch(mk("H. Res. 5, a resolution"), hres5).tier).toBe("match");
    expect(billMatch(mk("H.R. 5"), hres5).tier).toBe("no");
    expect(billMatch(mk("H.Res. 5"), { congress: 119, type: "hr", number: 5 }).tier).toBe("no");
    expect(billMatch(mk("S.Con.Res. 3"), { congress: 119, type: "sconres", number: 3 }).tier).toBe("match");
    expect(billMatch(mk("S.Con.Res. 3"), { congress: 119, type: "sres", number: 3 }).tier).toBe("no");
  });
  it("parses every resolution's node id", async () => {
    const { parseBillId } = await import("@/lib/sources/lda");
    expect(parseBillId("hconres14-119")).toEqual({ type: "hconres", number: 14, congress: 119 });
    expect(parseBillId("sres1-119")).toEqual({ type: "sres", number: 1, congress: 119 });
    expect(parseBillId("xres1-119")).toBeNull();
  });
});

describe("ordinal (review minor: the panel wrote '121th Congress')", () => {
  it("says 121st, 122nd, 123rd, 111th and 119th", () => {
    expect([121, 122, 123, 111, 112, 119].map(ordinal)).toEqual(["121st", "122nd", "123rd", "111th", "112th", "119th"]);
  });
});

// The CHIPS run (2026-12-17): H.R. 4346 of the 117th Congress has carried 9 titles. Filings name it by any of them: "CHIPS Act",
// "Supreme Court Security Funding Act", "Legislative Branch Appropriations Act, 2022". Checked against the display title alone,
// those were near matches (dashed, uncounted). 25 real filings, the first distinct ones lda.gov returns for "H.R. 4346" in 2022.
describe("billMatch against every title the bill has carried (H.R. 4346, 117th)", () => {
  const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
  const real: LdaFiling[] = read("tests/fixtures/lda/bill-match/hr4346-117-2022-first25.json").filings;
  const titles: string[] = [...new Set<string>(read("tests/fixtures/congress/titles/hr4346-117.json").titles.map((t: { title: string }) => t.title))];
  const chips = { congress: 117, type: "hr", number: 4346 } as const;
  const display = { title: "CHIPS and Science Act", introducedDate: "2021-07-02" };
  const tiers = (facts?: BillFacts) => real.reduce<Record<string, number>>((t, f) => ({ ...t, [billMatch(f, chips, facts).tier]: (t[billMatch(f, chips, facts).tier] ?? 0) + 1 }), {});

  it("with no title to check against, all 25 name the bill", () => {
    expect(tiers()).toEqual({ match: 25 });
  });

  it("with the display title alone, the filings that use its other names are near matches", () => {
    expect(tiers(display).near).toBeGreaterThanOrEqual(5);
  });

  it("with every title, all 25 match", () => {
    expect(tiers({ ...display, titles })).toEqual({ match: 25 });
  });

  const mk = (description: string): LdaFiling => ({
    filing_uuid: "u", filing_type: "Q3", filing_year: 2022, filing_period: "third_quarter", registrant: { id: 1 }, client: { id: 2 }, lobbying_activities: [{ description }],
  });

  it("another Act's name next to the number stays near, whatever the bill's titles", () => {
    expect(billMatch(mk("H.R. 4346, Inflation Reduction Act of 2022"), chips, { ...display, titles }).tier).toBe("near");
    expect(billMatch(mk("H.R. 4346 - Infrastructure Investment and Jobs Act"), chips, { ...display, titles }).tier).toBe("near");
  });

  it("an Act of a year, a comma year or none is the same name", () => {
    for (const d of ["H.R. 4346, the CHIPS Act", "H.R. 4346 - CHIPS Act of 2022", "H.R. 4346, Legislative Branch Appropriations Act 2022", "H.R. 4346 (Supreme Court Security Funding Act)"]) {
      expect(billMatch(mk(d), chips, { ...display, titles }).tier).toBe("match");
    }
  });

  it("a list that writes the name before the number and the next entry's name after it is the bill's", () => {
    // Real text, filing d3bf144e (2022): the name before each number.
    expect(billMatch(mk("CHIPS and Science Act of 2022, H.R.4346, Inflation Reduction Act of 2022, H.R. 5376"), chips, { ...display, titles }).tier).toBe("match");
  });
});
