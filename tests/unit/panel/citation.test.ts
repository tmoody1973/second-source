// Task 30b item 7: a figure's citation, written by code from the figure the panel shows and the filings it is counted from.
import { describe, expect, it } from "vitest";
import { barCitation, tileCitation } from "@/lib/panel/citation";
import { recordUrl } from "@/lib/map/record-url";

const A = "lda:0200656a-c22b-464c-a506-6fe1932e4dde" as const;
const B = "lda:dd1167c8-bdd9-4b20-970d-a5c0523e07fc" as const;
const urlFor = recordUrl;

describe("a stat tile's citation", () => {
  it("names the exact figure, what it is, its qualifiers, how many filings, the source and the day, then every filing's link", () => {
    const text = tileCitation({
      value: 711600, unit: "USD", label: "Reported income and expenses",
      sub: "29 reports, whole filing, all issues; an amendment replaces the report it corrects; 4 filings report the same amount for the same client and quarter; counted once",
      refs: [A, B], accessed: "2026-12-17", urlFor,
    });
    const [first, ...links] = text.split("\n");
    expect(first).toBe(
      "$711,600, reported income and expenses (29 reports, whole filing, all issues; an amendment replaces the report it corrects; 4 filings report the same amount for the same client and quarter; counted once), across 2 filings, Senate LDA, accessed Dec 17, 2026.",
    );
    expect(links).toEqual([recordUrl(A), recordUrl(B)]);
  });

  it("a dollar figure always carries the whole-filing qualifier, even when its sub-line does not say it", () => {
    const text = tileCitation({ value: 2_220_000, unit: "USD", label: "Reported", refs: [A], accessed: "2026-12-18", urlFor });
    expect(text.split("\n")[0]).toBe("$2,220,000, reported (whole filing, all issues), from 1 filing, Senate LDA, accessed Dec 18, 2026.");
  });

  it("a count and a date are cited as written, with no dollar qualifier", () => {
    expect(tileCitation({ value: 7, unit: "filings", label: "Filings in these records", sub: "Posted 2025-05-07 to 2026-10-19", refs: [A, B], accessed: "2026-12-18", urlFor }).split("\n")[0])
      .toBe("7 filings, filings in these records (Posted May 7, 2025 to Oct 19, 2026), across 2 filings, Senate LDA, accessed Dec 18, 2026.");
    expect(tileCitation({ value: "2026-10-19", unit: "", label: "Latest filing posted", refs: [A], accessed: "2026-12-18", urlFor }).split("\n")[0])
      .toBe("Oct 19, 2026, latest filing posted, from 1 filing, Senate LDA, accessed Dec 18, 2026.");
  });

  it("a record with no page to name is listed by its id, never an invented link", () => {
    const text = tileCitation({ value: 1, unit: "vote", label: "Votes", refs: ["senate:119-1-00042"], accessed: "2026-12-18", urlFor });
    expect(text).toBe("1 vote, votes, from 1 record, Senate.gov, accessed Dec 18, 2026.\nsenate:119-1-00042");
  });
});

describe("a bar's citation", () => {
  it("names the bar, its value, what is measured and its note", () => {
    const text = barCitation({ label: "CONTINENTAL STRATEGY, LLC", value: 740000, unit: "USD", measure: "reported income or expenses, whole filing, all issues", note: "6 filings", refs: [A, B], accessed: "2026-12-18", urlFor });
    expect(text.split("\n")[0]).toBe(
      "CONTINENTAL STRATEGY, LLC: $740,000, reported income or expenses, whole filing, all issues (6 filings), across 2 filings, Senate LDA, accessed Dec 18, 2026.",
    );
  });

  it("a count bar says its unit", () => {
    const text = barCitation({ label: "INTEL CORPORATION", value: 126, unit: "filings", measure: "filings that name this bill", refs: [A], accessed: "2026-12-18", urlFor });
    expect(text.split("\n")[0]).toBe("INTEL CORPORATION: 126 filings, filings that name this bill, from 1 filing, Senate LDA, accessed Dec 18, 2026.");
  });
});
