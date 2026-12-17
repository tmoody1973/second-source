// Task 31: the label swaps Everyone sees. The official text stays the input, so the toggle can show it again.
import { describe, expect, it } from "vitest";
import { plainFree, plainText } from "@/lib/plain/words";

const off = { bill: false };
const bill = { bill: true };

describe("plainText", () => {
  // T30a: dates read as "Oct 5, 2026" in Everyone's words, never 2026-10-05; a string that is not a real date is left alone.
  it("writes the record's dates the way people say them", () => {
    expect(plainText("Posted 2026-07-20 to 2026-10-05", off)).toBe("Posted Jul 20, 2026 to Oct 5, 2026");
    expect(plainFree("Latest action 2025-04-09", off)).toBe("Latest action Apr 9, 2025");
    expect(plainText("2026-13-40", off)).toBe("2026-13-40");
  });

  it("swaps the brief's terms", () => {
    expect(plainText("Firm: Continental Strategy", off)).toBe("Lobbying firm: Continental Strategy");
    expect(plainText("Client: Anthropic", off)).toBe("Who hired them: Anthropic");
    expect(plainText("$150,000 income, whole filing, all issues", off)).toBe("$150,000 paid to the firm, for all their lobbying that quarter");
    expect(plainText("expenses, whole filing, all issues", off)).toBe("spent on its own lobbying, for all their lobbying that quarter");
    expect(plainText("Q3 2026", off)).toBe("July–September 2026");
    expect(plainText("Q2 2025, posted 2025-07-01", off)).toBe("April–June 2025, posted Jul 1, 2025");
    expect(plainText("Organization", off)).toBe("Company or group");
  });

  it('says "this bill" only on a bill', () => {
    expect(plainText("income, whole filing, all issues", bill)).toBe("paid to the firm, for all their lobbying that quarter, not just this bill");
    expect(plainText("income, whole filing, all issues", off)).not.toMatch(/bill/);
  });

  it("leaves names and text with no official term alone", () => {
    for (const s of ["Anthropic", "RADIUS ADVOCACY, LLC", "Who lobbied on it"]) expect(plainText(s, off)).toBe(s);
  });

  it("the server's figure wording reads in plain words", () => {
    expect(plainText("Reported income and expenses", off)).toBe("Reported: paid to lobbying firms, or spent on its own lobbying");
    expect(plainText("Distinct clients, by filed client id", off)).toBe("Organizations that hired them, counted by the ID number on the form");
    expect(plainText("3 reports, whole filing, all issues; an amendment replaces the report it corrects", off)).toBe(
      "3 reports, for all their lobbying that quarter; a corrected form replaces the one it fixes",
    );
  });

  it("sentence text the server writes: filings, amendments, registrants and clients (screenshot review)", () => {
    expect(plainText("The 12 most recent of 40 filings.", off)).toBe("The 12 most recent of 40 forms.");
    expect(plainText("These are the 40 most recent of 279 filings on record; every figure covers those 40 only.", off)).toBe(
      "These are the 40 most recent of 279 forms on record; every figure covers those 40 only.",
    );
    expect(plainText("Q3 2026 amendment: X, filed by Y", off)).toBe("July–September 2026 correction: X, filed by Y");
    expect(plainText("The same wording appears in 6 filings from 1 registrants and 1 clients.", off)).toBe(
      "The same wording appears in 6 forms from 1 lobbying firms and 1 organizations that hired them.",
    );
    expect(plainText("Filings that name it", off)).toBe("Forms that name it");
    expect(plainText("The third quarter 2026 filing shows income of $90,000, 4 times this filer's median of $20,000 across 8 filings.", off)).toBe(
      "The third quarter 2026 form shows pay to the firm of $90,000, 4 times this filer's median of $20,000 across 8 forms.",
    );
    expect(plainText("The 2026 filing shows expenses.", off)).toBe("The 2026 form shows spending on its own lobbying.");
    expect(plainText("Clients on these filings", off)).toBe("Who hired them, on these forms");
  });
});

describe("plainFree: text the model or a hunt writes, or a name (review I5)", () => {
  it("never rewrites a single word inside a bill name, a title or a party name", () => {
    for (const s of [
      "Forms that name H.J.Res. 7, a proposed constitutional amendment",
      "The income tax bill",
      "Small business expenses relief",
      "Clients for Fair income",
      "filing season",
    ]) expect(plainFree(s, off)).toBe(s);
  });

  it("still swaps the exact labels, the server's phrases, the hunts' headline shapes and the periods", () => {
    expect(plainFree("filings", off)).toBe("forms");
    expect(plainFree("Reported dollars by quarter", off)).toBe("Reported pay, three months at a time");
    expect(plainFree("Career, as listed on filings", off)).toBe("Career, as listed on forms");
    expect(plainFree("Each firm whose filings list this lobbyist, first to latest filing", off)).toBe("Each firm whose forms list this lobbyist, first to latest form");
    expect(plainFree("Newest first. The 12 most recent of 40 filings.", off)).toBe("Newest first. The 12 most recent of 40 forms.");
    expect(plainFree("One row per filing, newest first.", off)).toBe("One row per form, newest first.");
    expect(plainFree("Counted by the app from the filings, never by the model.", off)).toBe("Counted by the app from the forms, never by the model.");
    expect(plainFree("The third quarter 2026 filing shows income of $90,000, 4 times this filer's median of $20,000 across 8 filings.", off)).toBe(
      "The third quarter 2026 form shows pay to the firm of $90,000, 4 times this filer's median of $20,000 across 8 forms.",
    );
    expect(plainFree("The same wording appears in 6 filings from 1 registrants and 1 clients.", off)).toBe(
      "The same wording appears in 6 forms from 1 lobbying firms and 1 organizations that hired them.",
    );
    expect(plainFree("An amendment sits beside the report it amends (x).", off)).toBe("A correction sits beside the report it corrects (x).");
    expect(plainFree("Q3 2026", off)).toBe("July–September 2026");
  });
});
