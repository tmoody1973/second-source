import { describe, expect, it } from "vitest";
import { flatten, SchemaMismatch } from "@/lib/hunts/parse";
import type { LdaFiling } from "@/lib/sources/lda";

const ok = (over: Record<string, unknown> = {}): LdaFiling =>
  ({
    filing_uuid: "u-1", filing_type: "Q1", filing_year: 2026, registrant: { id: 1, name: "R" },
    client: { id: 2, name: "C" }, lobbying_activities: [], ...over,
  }) as LdaFiling;
const run = (...f: unknown[]) => () => flatten(f as LdaFiling[]);

describe("flatten rejects malformed filings with named errors", () => {
  it("well-formed input still works; null registrant/lists are empty as in Python", () => {
    const r = flatten([ok({ registrant: null, conviction_disclosures: null, foreign_entities: null })]);
    expect(r.filings[0].registrant_id).toBe("");
  });
  it("wrong-type containers name the field and the filing", () => {
    expect(run(ok({ registrant: "x" }))).toThrow(SchemaMismatch);
    expect(run(ok({ registrant: "x" }))).toThrow(/u-1.*registrant/);
    expect(run(ok({ registrant: [] }))).toThrow(/registrant/);
    expect(run(ok({ lobbying_activities: {} }))).toThrow(/u-1.*lobbying_activities/);
    expect(run(ok({ lobbying_activities: ["x"] }))).toThrow(SchemaMismatch);
    expect(run(ok({ foreign_entities: {} }))).toThrow(/foreign_entities/);
  });
  it("scalar fields reject objects, arrays and non-integer numbers", () => {
    expect(run(ok({ income: { a: 1 } }))).toThrow(/u-1.*income/);
    expect(run(ok({ income: [1] }))).toThrow(SchemaMismatch);
    expect(run(ok({ income: 1.5 }))).not.toThrow();
    expect(flatten([ok({ income: 1.5 })]).filings[0].income).toBe("1.5");
    expect(run(ok({ income: 1e-9 }))).toThrow(SchemaMismatch);
    expect(flatten([ok({ filing_year: 2026 })]).filings[0].filing_year).toBe("2026");
  });
  it("non-object elements throw SchemaMismatch, not TypeError", () => {
    expect(run(null)).toThrow(SchemaMismatch);
    expect(run(42)).toThrow(SchemaMismatch);
    expect(run(ok(), "x")).toThrow(SchemaMismatch);
  });
  it("is named SchemaMismatch", () => {
    expect(() => flatten([null as unknown as LdaFiling])).toThrow(expect.objectContaining({ name: "SchemaMismatch" }));
  });
});
