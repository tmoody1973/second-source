import { describe, expect, it } from "vitest";
import { CONFIRMED_COMPANIES, companyBySlug } from "@/lib/money/companies";

describe("CONFIRMED_COMPANIES", () => {
  it("lists Anthropic first, with the client names and employer spellings as filed", () => {
    const a = CONFIRMED_COMPANIES[0]!;
    expect(a).toMatchObject({ slug: "anthropic", label: "Anthropic", clientName: "Anthropic" });
    expect(a.clientNames).toEqual(["Anthropic", "Anthropic, PBC"]);
    expect(a.employerSpellings).toEqual(["ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC"]);
  });

  it("holds the PAC as a candidate with FEC's affiliated committee name, and never as an input to a read", () => {
    const a = companyBySlug("anthropic")!;
    expect(a.candidatePac).toEqual({ committeeId: "C00946111", name: "ANTHROPIC PBC POLITICAL ACTION COMMITTEE", affiliatedCommitteeName: "ANTHROPIC PBC", checkedOn: "2026-12-18" });
    expect(a.pacCommitteeId).toBeUndefined();
    expect(a).not.toHaveProperty("confirmedPac");
  });

  it("an unknown slug is null, never a guess", () => {
    expect(companyBySlug("acme")).toBeNull();
    expect(companyBySlug("")).toBeNull();
  });

  it("slugs are unique", () => {
    expect(new Set(CONFIRMED_COMPANIES.map((c) => c.slug)).size).toBe(CONFIRMED_COMPANIES.length);
  });
});
