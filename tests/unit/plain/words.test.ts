// Task 31: the label swaps Everyone sees. The official text stays the input, so the toggle can show it again.
import { describe, expect, it } from "vitest";
import { plainText } from "@/lib/plain/words";

const off = { bill: false };
const bill = { bill: true };

describe("plainText", () => {
  it("swaps the brief's terms", () => {
    expect(plainText("Firm: Continental Strategy", off)).toBe("Lobbying firm: Continental Strategy");
    expect(plainText("Client: Anthropic", off)).toBe("Who hired them: Anthropic");
    expect(plainText("$150,000 income, whole filing, all issues", off)).toBe("$150,000 paid to the firm, for all their lobbying that quarter");
    expect(plainText("expenses, whole filing, all issues", off)).toBe("spent on its own lobbying, for all their lobbying that quarter");
    expect(plainText("Q3 2026", off)).toBe("July–September 2026");
    expect(plainText("Q2 2025, posted 2025-07-01", off)).toBe("April–June 2025, posted 2025-07-01");
    expect(plainText("Organization", off)).toBe("Company or group");
  });

  it('says "this bill" only on a bill', () => {
    expect(plainText("income, whole filing, all issues", bill)).toBe("paid to the firm, for all their lobbying that quarter, not just this bill");
    expect(plainText("income, whole filing, all issues", off)).not.toMatch(/bill/);
  });

  it("leaves names and text with no official term alone", () => {
    for (const s of ["Anthropic", "RADIUS ADVOCACY, LLC", "Who lobbied on it", "2026-10-20"]) expect(plainText(s, off)).toBe(s);
  });

  it("the server's figure wording reads in plain words", () => {
    expect(plainText("Reported income and expenses", off)).toBe("Reported: paid to lobbying firms, or spent on its own lobbying");
    expect(plainText("Distinct clients, by filed client id", off)).toBe("Organizations that hired them, counted by the ID number on the form");
    expect(plainText("3 reports, whole filing, all issues; an amendment replaces the report it corrects", off)).toBe(
      "3 reports, for all their lobbying that quarter; a corrected form replaces the one it fixes",
    );
  });
});
