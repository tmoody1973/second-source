// "Check against the filings" (Task 26 part 2): deterministic code, no model. Real fixtures: Continental Strategy's seven
// lda.gov filings for ANTHROPIC, PBC (Phase 0 B3: $740,000 over six reports) and the two articles B5 found, as Exa and TinyFish
// returned them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import { compareArticle, coreName, excerpt, figuresIn } from "@/lib/web/compare";

const read = <T,>(p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/web/${p}`, import.meta.url), "utf8")) as T;
const rec = (f: LdaFiling): SourceRecord => ({ ref: `lda:${f.filing_uuid}` as RecordRef, source: "lda", nativeId: f.filing_uuid, url: String(f.filing_document_url ?? ""), fetchedAt: "2026-12-14T00:00:00.000Z", payload: f });
const FILINGS = read<LdaFiling[]>("continental-anthropic-filings.json");
const RECORDS = FILINGS.map(rec);
const ARTICLES = read<{ results: { url: string; text: string }[] }>("b3-articles.json").results;
const MIXEDTIMES = ARTICLES.find((a) => a.url.includes("mixedtimes"))!.text;
const CRYPTOBRIEFING = read<{ body: { output: { results: { text: string }[] } } }>("monid-tinyfish-fetch.json").body.output.results[0]!.text;
const SIX_REPORTS = ["5fff5235-f4d1-4296-bca8-1d1c78567a8d", "9030b970-d3ec-45ce-b494-ab27bdc93532", "e905059b-0f1e-42e1-bf49-527cb5faf5bb", "7f7435b4-526f-4004-99d2-83d9becd5186", "94ed28d3-d272-40ba-994d-34045d92c6da", "abc974e3-a2b3-41a8-aa82-08e2fae4756c"].map((u) => `lda:${u}`);
const Q3_2026 = FILINGS.find((f) => f.filing_uuid === "abc974e3-a2b3-41a8-aa82-08e2fae4756c")!;
const amendQ3 = (income: string): SourceRecord => rec({ ...Q3_2026, filing_uuid: "0a0a0a0a-0000-4000-8000-000000000001", filing_type: "3A", income, dt_posted: "2026-11-20T10:00:00-05:00" });
const check = (text: string, records = RECORDS) => compareArticle(text, records, "client", "ANTHROPIC, PBC");
const figureRow = (c: ReturnType<typeof check>, needle: string) => c.rows.find((r) => r.kind === "figure" && r.article.includes(needle));

describe("figuresIn: dollar figures exactly as written", () => {
  it("reads commas, decimals and the word after the number", () => {
    expect(figuresIn("paid $740,000, then $1.63 million and $740 million, or $90K and $2 billion").map((f) => f.cents)).toEqual([74_000_000, 163_000_000, 74_000_000_000, 9_000_000, 200_000_000_000]);
  });
});

describe("coreName", () => {
  it("drops the legal form an article leaves out", () => {
    expect(["ANTHROPIC, PBC", "CONTINENTAL STRATEGY, LLC", "DLA PIPER LLP (US)", "FIVETRAN, INC.", "AKIN GUMP STRAUSS HAUER & FELD LLP"].map(coreName)).toEqual(["ANTHROPIC", "CONTINENTAL STRATEGY", "DLA PIPER", "FIVETRAN", "AKIN GUMP STRAUSS HAUER & FELD"]);
  });
});

describe("compareArticle", () => {
  it("$740,000 MATCHES the sum of Continental's six reports, computed here, with each report as a source", () => {
    const row = figureRow(check(MIXEDTIMES), "$740,000");
    expect(row).toMatchObject({ state: "matches" });
    expect([...row!.refs].sort()).toEqual([...SIX_REPORTS].sort());
    expect(row!.filings).toMatch(/^\$740,000: a sum computed here of 6 reports/);
    expect(row!.filings).toContain("CONTINENTAL STRATEGY, LLC");
  });

  it("an amended report is counted once: the amendment replaces it, and the sum still matches", () => {
    const row = figureRow(check(MIXEDTIMES, [...RECORDS, amendQ3("150000.00")]), "$740,000");
    expect(row?.state).toBe("matches");
    expect(row!.refs).toHaveLength(6);
    expect(row!.refs).toContain("lda:0a0a0a0a-0000-4000-8000-000000000001");
    expect(row!.refs).not.toContain("lda:abc974e3-a2b3-41a8-aa82-08e2fae4756c");
  });

  it("an amendment that changes the amount changes the sum: $740,000 is then not in these records", () => {
    expect(figureRow(check(MIXEDTIMES, [...RECORDS, amendQ3("160000.00")]), "$740,000")?.state).toBe("not_in_records");
  });

  it('"$740 million" never matches $740,000', () => {
    const c = check("Anthropic paid $740 million to the firm.");
    expect(c.rows).toEqual([expect.objectContaining({ kind: "figure", state: "not_in_records" })]);
  });

  it("a figure that matches only by rounding is not a match", () => {
    expect(check("Anthropic paid about $750,000, or $0.7 million.").rows.every((r) => r.state === "not_in_records")).toBe(true);
    expect(check("Continental Strategy took in $0.74 million.").rows[0]?.state).toBe("matches"); // written differently, the same figure exactly
  });

  it("one report's amount matches that report; two reports with the same amount are both cited", () => {
    const row = check("Continental Strategy billed $90,000 that quarter.").rows[0];
    expect(row).toMatchObject({ state: "matches" });
    expect(row!.refs).toEqual(expect.arrayContaining(["lda:5fff5235-f4d1-4296-bca8-1d1c78567a8d", "lda:9030b970-d3ec-45ce-b494-ab27bdc93532"]));
    expect(row!.filings).toMatch(/2 reports each show \$90,000/);
  });

  it("$1.63 million, a total across two firms, is not in the records held for one firm's filings", () => {
    expect(figureRow(check(CRYPTOBRIEFING), "$1.63 million")?.state).toBe("not_in_records");
    expect(figureRow(check(CRYPTOBRIEFING), "$740,000")?.state).toBe("matches");
  });

  it("a lobbyist named in full is IN FILING, with the covered position as filed", () => {
    const row = check(MIXEDTIMES).rows.find((r) => r.kind === "person");
    expect(row).toMatchObject({ state: "in_filing" });
    expect(row!.article).toContain("Alberto Martinez");
    expect(row!.filings).toContain("ALBERTO MARTINEZ is listed as a lobbyist on 7 of these filings");
    expect(row!.filings).toContain('"Former Chief of Staff to Marco Rubio"');
    expect(row!.refs).toHaveLength(7);
  });

  it("a surname alone is not a match", () => {
    expect(check("Martinez declined to comment. Calkins did too.").rows).toEqual([]);
  });

  it("covered-position text MATCHES the filing's own words only beside the lobbyist's full name", () => {
    const row = check("Alberto Martinez, former chief of staff to Marco Rubio, joined the firm.").rows.find((r) => r.kind === "position");
    expect(row).toMatchObject({ state: "matches" });
    expect(row!.filings).toContain("ALBERTO MARTINEZ");
  });

  it("covered-position text with no name beside it, or another person's name, is not a match (review I1)", () => {
    expect(check("He is the former chief of staff to Marco Rubio, the filings say.").rows).toEqual([]);
    expect(check("Jane Doe, former chief of staff to Marco Rubio, spoke first.").rows).toEqual([]);
    const far = `Alberto Martinez spoke. ${"Then the hearing went on for a long while about other matters entirely. ".repeat(3)}A former chief of staff to Marco Rubio also spoke.`;
    expect(check(far).rows.filter((r) => r.kind === "position")).toEqual([]);
  });

  it("a figure that equals filed amounts but names neither the subject nor the firm nearby is not a match (review I2)", () => {
    const row = check("Google spent $90,000 on lobbying last quarter.").rows[0];
    expect(row).toMatchObject({ kind: "figure", state: "unlinked", refs: [] });
    expect(row!.filings).toMatch(/does not name ANTHROPIC or CONTINENTAL STRATEGY/);
    expect(check("Anthropic paid $90,000 that quarter.").rows[0]?.state).toBe("matches");
  });

  it("nothing comparable: no rows, and the records checked are still named", () => {
    const c = check("A profile of the company's new office in London.");
    expect(c.rows).toEqual([]);
    expect(c.checked).toEqual({ subject: "ANTHROPIC, PBC", filings: 7, reports: 6 });
  });

  it("rows follow the article's order and never use the words false, wrong, verified or confirmed", () => {
    const c = check(MIXEDTIMES);
    const at = c.rows.map((r) => MIXEDTIMES.replace(/\s+/g, " ").indexOf(r.article.replace(/^…|…$/g, "").slice(0, 20)));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(JSON.stringify(c)).not.toMatch(/\b(false|wrong|verified|confirmed)\b/i);
  });
});

// Fix round 2: a firm with a second client, made up for these tests only, whose name is a common word.
const Q2_2025 = FILINGS.find((f) => f.filing_uuid === "5fff5235-f4d1-4296-bca8-1d1c78567a8d")!;
const GAP_REPORT = rec({ ...Q2_2025, filing_uuid: "0b0b0b0b-0000-4000-8000-000000000002", client: { ...Q2_2025.client, id: 900001, client_id: 900001, name: "GAP, INC." } } as LdaFiling);
const GAP = "lda:0b0b0b0b-0000-4000-8000-000000000002";
const firmCheck = (text: string) => compareArticle(text, [...RECORDS, GAP_REPORT], "registrant", "CONTINENTAL STRATEGY, LLC");

describe("fix round 2: what a name beside a figure can vouch for", () => {
  it("naming one client matches only that client's equal-amount reports, never the other client's", () => {
    const anthropic = firmCheck("Anthropic paid $90,000 that quarter.").rows[0]!;
    expect(anthropic.state).toBe("matches");
    expect(anthropic.refs).not.toContain(GAP);
    expect(anthropic.refs).toHaveLength(2);
    const gap = firmCheck("Gap Inc. paid $90,000 that quarter.").rows[0]!;
    expect(gap).toMatchObject({ state: "matches", refs: [GAP] });
  });

  it("a sum over two clients needs both named, or the firm for its own total", () => {
    expect(firmCheck("Anthropic's lobbying bill reached $830,000.").rows[0]?.state).toBe("unlinked");
    expect(firmCheck("Continental Strategy took in $830,000 in all.").rows[0]).toMatchObject({ state: "matches" });
    expect(firmCheck("Continental Strategy took in $830,000 in all.").rows[0]!.refs).toContain(GAP);
  });

  it("a one-word name that is a common word does not match ordinary prose", () => {
    expect(firmCheck("The project faces a funding gap of $90,000 this year.").rows[0]?.state).toBe("unlinked");
    // Capitalised only because it opens a sentence, in an article that also uses "gap" as a word: not counted.
    expect(firmCheck("There is a gap in the record. Gap spent $90,000 on lobbying.").rows[0]?.state).toBe("unlinked");
    expect(firmCheck("Lobbying by Gap rose. Gap spent $90,000 on it.").rows[0]).toMatchObject({ state: "matches", refs: [GAP] });
    expect(firmCheck("GAP, INC. spent $90,000.").rows[0]).toMatchObject({ state: "matches", refs: [GAP] });
  });

  it("a lobbyist's name only partly inside the window, or just outside it, does not vouch for a covered position", () => {
    const position = "former chief of staff to Marco Rubio";
    for (const gap of [70, 65]) {
      const text = `Alberto Martinez ${"x".repeat(gap - 2)} ${position} spoke.`; // readable() collapses runs of spaces, so pad with a word
      expect(check(text).rows.filter((r) => r.kind === "position")).toEqual([]);
    }
  });
});

describe("excerpt", () => {
  it("keeps whole words around the hit, verbatim", () => {
    const t = "Federal lobbying disclosures show it paid $740,000 to Continental Strategy, a firm run in Washington";
    const at = t.indexOf("$740,000");
    expect(excerpt(t, at, at + 8, 20)).toBe("…disclosures show it paid $740,000 to Continental Strategy,…");
  });

  it("markdown emphasis from a fetched page does not reach the excerpt", () => {
    const row = figureRow(check(CRYPTOBRIEFING), "$740,000");
    expect(row!.article).toContain("it paid $740,000 to Continental Strategy");
  });
});
