// The panel's figures (decision 021), against real saved lda.gov filings: Radius Advocacy's 2026 reports (with the Q1
// amendment of decision 018 and a Q3 amendment) and the registrations in the replies' record cache (LD-1, no amount).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { panelFacts } from "@/lib/panel/facts";
import { factRows, typeWords } from "@/lib/panel/rows";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8")) as LdaFiling[];
const rec = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: String(f.filing_document_url ?? ""), fetchedAt: "2026-12-14T00:00:00.000Z", payload: f });

const RADIUS = read("lda/radius-400599826.json").map(rec);
const CACHE = read("replies/record-cache.json").map(rec);
const Q1_ORIGINAL = "lda:cf029e6d-05a0-4451-9efa-8444890a9ec0"; // CAPITOL DOME ADVOCACY OBO ASCAP, Q1, income 110000
const Q1_AMENDMENT = "lda:0cbc32ed-55c5-4b5f-bede-4eeecc5de51f"; // its 1A, income 30000
const CAPITOL_DOME_OBO = 193416;
// Same registrant, client, year, period, kind and amount, no amendment: counted once (Task 22 fix 1, controller ruling).
const BEER_A = "lda:c38d254f-7be8-4312-8e2c-b567f27aa9fb";
const BEER_B = "lda:700174f1-3349-48af-9576-1c577fed8211";
const HDA_A = "lda:f589b972-1edf-43a7-a5af-dcc93f09e091";
const HDA_B = "lda:e694f503-df57-4f74-90e0-32ed7488135d";

describe("factRows", () => {
  it("leaves out the report an amendment replaced, so the quarter's amount is counted once", () => {
    const rows = factRows(RADIUS);
    expect(rows).toHaveLength(57); // 59 filings, two of them replaced (Q1 by 1A, Q3 by 3A)
    expect(rows.map((r) => r.ref)).not.toContain(Q1_ORIGINAL);
    const amendment = rows.find((r) => r.ref === Q1_AMENDMENT);
    expect(amendment).toMatchObject({ amountUsd: 30000, amountKind: "income", typeWords: "Amendment", replaces: 1, period: "Q1 2026", onBehalfOf: true, date: "2026-07-19" });
  });

  it("an LD-1 registration has no amount: null, never 0", () => {
    const rr = factRows(CACHE).find((r) => r.ref === "lda:0200656a-c22b-464c-a506-6fe1932e4dde");
    expect(rr).toMatchObject({ typeWords: "Registration", amountUsd: null, amountKind: null, firm: { id: 76855 }, client: { id: 70592 } });
  });

  it("carries the filing's own self-filed mark, and leaves it out when the filing gives none (review I1)", () => {
    const base = RADIUS[0]?.payload as LdaFiling;
    const withMark = (v: unknown) => factRows([rec({ ...base, client: { ...(base.client as { id: number }), client_self_select: v } as LdaFiling["client"] })])[0];
    expect(withMark(true)?.selfFiled).toBe(true);
    expect(withMark(false)?.selfFiled).toBe(false);
    expect(withMark(null)).not.toHaveProperty("selfFiled");
  });

  it("names filing types in lda.gov's words", () => {
    expect(["RR", "RA", "Q2", "Q2Y", "2A", "3T", "1@", "YY", "MMY"].map(typeWords)).toEqual([
      "Registration", "Registration amendment", "Report", "Report", "Amendment", "Termination", "Termination amendment", "Report", "Report",
    ]);
  });
});

describe("panelFacts", () => {
  it("a firm: filings, clients, reported dollars with amendments counted once, span and quarters", () => {
    const f = panelFacts(factRows(RADIUS), "registrant");
    expect(f.filings.count).toBe(57);
    expect(f.clients).toBe(18);
    expect(f.firms).toBe(1);
    // Recomputed by hand from the fixture: every income except the two replaced reports, with each repeated amount once
    // (BEER INSTITUTE Q1 $40,000 twice, HEALTHCARE DISTRIBUTION ALLIANCE Q2 $50,000 twice): 2,220,000 - 90,000.
    expect(f.dollars).toMatchObject({ total: 2_130_000, reports: 54 });
    expect(f.dollars?.refs).toContain(Q1_AMENDMENT);
    expect(f.dollars?.refs).not.toContain(Q1_ORIGINAL);
    expect(f.dollars?.refs).toEqual(expect.arrayContaining([BEER_A, BEER_B, HDA_A, HDA_B])); // both stay visible as sources
    expect(f.repeats).toEqual({ groups: 2, filings: 4, extra: [BEER_A, HDA_A] }); // posted the same day: the lower uuid is the one counted
    expect(f.span).toEqual({ from: "2026-04-16", to: "2026-10-20" });
    expect(f.byPeriod.map((p) => [p.label, p.total])).toEqual([["Q1 2026", 710_000], ["Q2 2026", 710_000], ["Q3 2026", 710_000]]);
    // By hand: BEER Q1 40k twice, Q2 40k, Q3 40k; HDA Q1 50k, Q2 50k twice, Q3 50k. All four filings stay listed.
    expect(f.byClient.find((c) => c.id === 193425)).toMatchObject({ filings: 4, total: 120_000 });
    expect(f.byClient.find((c) => c.id === 193438)).toMatchObject({ filings: 4, total: 150_000 });
    expect(f.subcontracts).toBeNull(); // on the firm's own screen a subcontract is the firm's income
    const dome = f.byClient.find((c) => c.id === CAPITOL_DOME_OBO);
    expect(dome).toMatchObject({ filings: 4, total: 90_000 }); // RA (no amount) + 1A 30000 + Q2 30000 + Q3 30000
    expect(f.cut).toBeNull();
  });

  it("anyone but the firm keeps 'on behalf of' amounts out of the total and shows them apart (decision 012)", () => {
    const rows = factRows(RADIUS).filter((r) => r.client?.id === CAPITOL_DOME_OBO);
    const f = panelFacts(rows, "client");
    expect(f.dollars).toBeNull(); // every amount here is a subcontract
    expect(f.subcontracts).toMatchObject({ total: 90_000 });
    expect(f.byPeriod).toEqual([]);
  });

  it("registrations alone: counts and dates, no dollars and no quarters", () => {
    const rows = factRows(CACHE).filter((r) => r.firm?.id === 76855);
    const f = panelFacts(rows, "registrant");
    expect(f.filings.count).toBe(4);
    expect(f.dollars).toBeNull();
    expect(f.byPeriod).toEqual([]);
    expect(f.byClient.every((c) => c.total === null)).toBe(true);
  });

  it("says what a total covers when the records were cut", () => {
    const f = panelFacts(factRows(RADIUS.slice(0, 40)), "registrant", { shown: 40, total: 59 });
    expect(f.cut).toEqual({ shown: 40, total: 59 });
    expect(panelFacts([], "registrant", { shown: 0, total: 0 }).cut).toBeNull();
  });

  it("nothing in, nothing claimed", () => {
    const f = panelFacts([], "bill");
    expect(f).toMatchObject({ filings: { count: 0 }, span: null, latest: null, dollars: null, subcontracts: null, byClient: [], byFirm: [] });
  });
});

describe("repeated amounts (Task 22 fix 1)", () => {
  const pair = () => factRows(RADIUS).filter((r) => r.ref === BEER_A || r.ref === BEER_B);
  it("the same amount for the same firm, client and quarter is counted once; both filings stay", () => {
    const f = panelFacts(pair(), "client");
    expect(f.dollars).toMatchObject({ total: 40_000, reports: 1 });
    expect(f.dollars?.refs).toEqual(expect.arrayContaining([BEER_A, BEER_B]));
    expect(f.filings.count).toBe(2);
    expect(f.repeats).toEqual({ groups: 1, filings: 2, extra: [BEER_A] });
  });

  it("the same quarter with a different amount is not merged", () => {
    const [a, b] = pair();
    const f = panelFacts([a!, { ...b!, amountUsd: 41_000 }], "client");
    expect(f.dollars).toMatchObject({ total: 81_000, reports: 2 });
    expect(f.repeats).toBeNull();
  });

  it("income and expenses of the same figure are not merged", () => {
    const [a, b] = pair();
    expect(panelFacts([a!, { ...b!, amountKind: "expenses" }], "client").dollars?.total).toBe(80_000);
  });

  it("two identical 'on behalf of' filings are counted once in the subcontract line too", () => {
    const [a, b] = pair().map((r) => ({ ...r, onBehalfOf: true }));
    const f = panelFacts([a!, b!], "client");
    expect(f.dollars).toBeNull();
    expect(f.subcontracts).toMatchObject({ total: 40_000 });
  });
});
