// The owner's bug (2026-12-17): "Who lobbied on S. 1367?" made the agent call search_lobbying({filing_specific_lobbying_issues:
// "S. 1367"}) with no year. lda.gov answered with filings from 2004 to 2008, oldest first, so the map showed S. 1367 of the 110th
// Congress. Bill numbers start over every Congress: a bill-number search is the asked Congress's years, every spelling, joined.
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { LdaFiling, LdaFilingQuery } from "@/lib/sources/lda";
import type { ToolDeps } from "@/lib/agent/tools";
import { searchLobbying } from "@/lib/agent/tools";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
}, 60_000);

const filing = (uuid: string, year: number, text: string, posted = `${year}-04-20T10:00:00-04:00`): LdaFiling => ({
  filing_uuid: uuid,
  filing_type: "Q1",
  filing_year: year,
  filing_period: "first_quarter",
  dt_posted: posted,
  income: "10000.00",
  registrant: { id: 1, name: "A FIRM" },
  client: { id: Number(uuid.slice(-2)), name: `CLIENT ${uuid.slice(-2)}` },
  lobbying_activities: [{ general_issue_code: "CPT", description: text }],
  filing_document_url: `https://lda.gov/filings/public/filing/${uuid}/print/`,
});

const OLD = filing("00000000-0000-4000-8000-000000000007", 2007, "S. 1367, a bill about something else in 2007");
const NOW_DOT = filing("00000000-0000-4000-8000-000000000025", 2025, "S.1367/H.R.2794 - NO FAKES Act of 2025");
const NOW_SPACE = filing("00000000-0000-4000-8000-000000000026", 2026, "S. 1367 - NO FAKES Act");
const HOUSE_ONLY = filing("00000000-0000-4000-8000-000000000027", 2026, "H.R. 2794, NO FAKES Act");
const TITLE_ONLY = filing("00000000-0000-4000-8000-000000000028", 2026, "Digital replicas (NO FAKES), mentions 1367 nowhere as a bill");

/** A fake lda.gov: phrase search by the spelling it is given, filtered by year when one is given, like the real one. */
function fakeLda(all: readonly LdaFiling[], cutOff: (q: LdaFilingQuery) => boolean = () => false, title?: string) {
  const asked: LdaFilingQuery[] = [];
  const pages: (number | undefined)[] = [];
  const deps: ToolDeps = {
    db,
    now: () => "2026-12-17T12:00:00.000Z",
    sources: {
      searchFilings: async (q, o) => {
        asked.push(q);
        pages.push(o?.maxPages);
        const phrase = (q.filing_specific_lobbying_issues ?? "").replace(/"/g, "");
        const same = (want: unknown, got: unknown) => want === undefined || want === got;
        const rows = all.filter(
          (f) =>
            same(q.filing_year, f.filing_year) && same(q.registrant_id, f.registrant?.id) && same(q.client_id, f.client?.id) && same(q.filing_period, f.filing_period) &&
            (f.lobbying_activities ?? []).some((a) => (a.description ?? "").includes(phrase)),
        );
        if (rows.length && cutOff(q)) return { status: "ok", rows, fetchedAt: "2026-12-17T12:00:00.000Z", truncated: { fetched: rows.length, reason: "page_cap" } };
        return rows.length ? { status: "ok", rows, fetchedAt: "2026-12-17T12:00:00.000Z" } : { status: "none", fetchedAt: "2026-12-17T12:00:00.000Z" };
      },
      getFiling: async () => ({ status: "none", fetchedAt: "x" }),
      getBill: async (b) =>
        title
          ? { status: "ok", rows: [{ congress: b.congress, type: b.type.toUpperCase(), number: String(b.number), title, introducedDate: "2025-04-09", originChamber: "Senate", legislationUrl: `https://www.congress.gov/bill/119th-congress/senate-bill/${b.number}`, sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null, summaries: [], laws: [] }], fetchedAt: "x" }
          : { status: "none", fetchedAt: "x" },
      getReceipts: async () => ({ status: "none", fetchedAt: "x" }),
    },
  };
  return { asked, pages, deps };
}

const uuids = (r: Awaited<ReturnType<typeof searchLobbying>>): string[] => (r.status === "ok" ? r.records.map((x) => String(x.ref).replace(/^lda:/, "")).sort() : []);

describe("search_lobbying with a bill number", () => {
  it("a bare number means the current Congress: 2025 and 2026 only, never the 2007 S. 1367", async () => {
    const { asked, deps } = fakeLda([OLD, NOW_DOT, NOW_SPACE]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(uuids(r)).toEqual([NOW_DOT.filing_uuid, NOW_SPACE.filing_uuid].sort());
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((q) => q.filing_year === 2025 || q.filing_year === 2026)).toBe(true);
  });

  it("searches every spelling (S. 1367, S.1367, S 1367) and joins them by filing_uuid", async () => {
    const { asked, deps } = fakeLda([NOW_DOT, NOW_SPACE]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    const phrases = new Set(asked.flatMap((q) => (q.filing_specific_lobbying_issues === undefined ? [] : [q.filing_specific_lobbying_issues])));
    expect(phrases).toEqual(new Set(['"S. 1367"', '"S.1367"', '"S 1367"']));
    expect(uuids(r)).toHaveLength(2); // NOW_SPACE answers two spellings; it comes back once
  });

  it("keeps the billMatches check: a filing the phrase search returns without the bill's own number is left out", async () => {
    const { deps } = fakeLda([NOW_SPACE, { ...TITLE_ONLY, lobbying_activities: [{ description: "S 13670 and H.R. 1367, never the Senate bill" }] }]);
    expect(uuids(await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps))).toEqual([NOW_SPACE.filing_uuid]);
  });

  it("a named year picks that year's Congress: 2007 means the 110th, 2007 and 2008", async () => {
    const { asked, deps } = fakeLda([OLD, NOW_DOT]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367", filing_year: 2007 }, deps);
    expect(uuids(r)).toEqual([OLD.filing_uuid]);
    expect(new Set(asked.map((q) => q.filing_year))).toEqual(new Set([2007, 2008]));
  });

  it("a companion named in the same search is searched too, and its filings join the same list", async () => {
    const { deps } = fakeLda([NOW_DOT, NOW_SPACE, HOUSE_ONLY]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367 / H.R. 2794" }, deps);
    expect(uuids(r)).toEqual([NOW_DOT.filing_uuid, NOW_SPACE.filing_uuid, HOUSE_ONLY.filing_uuid].sort());
  });

  it("says no records when the current Congress has none, and never falls back to an older one", async () => {
    const { deps } = fakeLda([OLD]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(r.status).toBe("none");
  });

  it("says which bill and Congress it searched, newest filing first", async () => {
    const { deps } = fakeLda([NOW_DOT, NOW_SPACE]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S.1367" }, deps);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r).toMatchObject({ bill: { bills: ["S. 1367"], congress: 119, years: [2025, 2026], ids: ["bill:s1367-119"] } });
    expect(r.records[0]?.year).toBe(2026);
  });

  it("leaves a topic search alone: one query, as asked", async () => {
    const { asked, deps } = fakeLda([NOW_SPACE]);
    await searchLobbying({ filing_specific_lobbying_issues: '"NO FAKES"', filing_year: 2026 }, deps);
    expect(asked).toEqual([{ filing_specific_lobbying_issues: '"NO FAKES"', filing_year: 2026 }]);
  });

  it("reads every page of each spelling, not the two pages a topic search reads (the S. 1367 bars, 2026-12-17)", async () => {
    const { asked, pages, deps } = fakeLda([NOW_SPACE]);
    await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    const phrase = pages.filter((_, i) => asked[i]?.filing_specific_lobbying_issues !== undefined);
    expect(phrase.length).toBeGreaterThan(0);
    expect(phrase.every((n) => n !== undefined && n >= 20)).toBe(true);
  });

  it("one spelling cut off by the page cap: the joined list is marked partial, never passed off as whole", async () => {
    const { deps } = fakeLda([NOW_DOT, NOW_SPACE], (q) => q.filing_specific_lobbying_issues === '"S. 1367"' && q.filing_year === 2026);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(r).toMatchObject({ status: "ok", truncated: true });
    expect((r as { bill?: { note: string } }).bill?.note).toMatch(/partial/i);
  });

  it("also searches the bill's short title, which finds 'H.R. 2794/S. 1367' that no number phrase does; the number check still applies", async () => {
    const SLASHED = filing("00000000-0000-4000-8000-000000000031", 2026, "H.R. 2794/S. 1367, NO FAKES Act");
    const OTHER = filing("00000000-0000-4000-8000-000000000032", 2026, "NO FAKES Act (no bill number)");
    // The fake matches by substring, so a number phrase would find SLASHED; make it answer as lda.gov does: no hit for it.
    const { asked, deps } = fakeLda([SLASHED, OTHER, NOW_SPACE], () => false, "NO FAKES Act of 2025");
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => {
      const r = await real(q, o);
      if (r.status !== "ok" || /NO FAKES/.test(q.filing_specific_lobbying_issues ?? "")) return r;
      const rows = r.rows.filter((f) => f !== SLASHED);
      return rows.length ? { ...r, rows } : { status: "none", fetchedAt: r.fetchedAt };
    };
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(new Set(asked.map((q) => q.filing_specific_lobbying_issues))).toContain('"NO FAKES Act"');
    expect(uuids(r)).toEqual([NOW_SPACE.filing_uuid, SLASHED.filing_uuid].sort());
  });
});

// Review I1: the bill search kept only the number and threw away every other filter, so "Microsoft's filings on S. 1367" came
// back as the newest 40 from every client, and filing_year 2025 came back as 2026 filings.
describe("search_lobbying with a bill number and other filters", () => {
  const MS = { ...filing("00000000-0000-4000-8000-000000000031", 2025, "S. 1367, NO FAKES Act"), client: { id: 31, name: "MICROSOFT CORPORATION", state: "WA" }, filing_period: "third_quarter", filing_type: "Q3" };
  const MS_26 = { ...filing("00000000-0000-4000-8000-000000000032", 2026, "S. 1367, NO FAKES Act"), client: { id: 31, name: "MICROSOFT CORPORATION", state: "WA" } };
  const OTHER = filing("00000000-0000-4000-8000-000000000033", 2025, "S. 1367, NO FAKES Act");

  it("keeps the client's name filter", async () => {
    const { deps } = fakeLda([MS, MS_26, OTHER]);
    const r = await searchLobbying({ client_name: "Microsoft", filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(uuids(r)).toEqual([MS.filing_uuid, MS_26.filing_uuid].sort());
  });

  // The CHIPS run (2026-12-18): the agent is told "filing_year 2021" to pick the 117th Congress, and the year then cut the list
  // to 2021's Legislative Branch filings, so no CHIPS-era filer reached the map. The year picks the Congress; both years count.
  it("a filing_year picks the Congress and never cuts the list to that one year: 2025 returns 2025 and 2026 filings", async () => {
    const { deps } = fakeLda([MS, MS_26, OTHER]);
    const r = await searchLobbying({ filing_year: 2025, filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(uuids(r)).toEqual([MS.filing_uuid, MS_26.filing_uuid, OTHER.filing_uuid].sort());
  });

  it("keeps the period, type, registrant, state and ids", async () => {
    const { deps } = fakeLda([MS, MS_26, OTHER]);
    const only = async (q: LdaFilingQuery) => uuids(await searchLobbying({ ...q, filing_specific_lobbying_issues: "S. 1367" }, deps));
    expect(await only({ filing_period: "third_quarter" })).toEqual([MS.filing_uuid]);
    expect(await only({ filing_type: "Q3" })).toEqual([MS.filing_uuid]);
    expect(await only({ client_state: "WA", filing_year: 2026 })).toEqual([MS.filing_uuid, MS_26.filing_uuid].sort());
    expect(await only({ client_id: 33 })).toEqual([OTHER.filing_uuid]);
    expect(await only({ registrant_name: "a firm", client_id: 31 })).toEqual([MS.filing_uuid, MS_26.filing_uuid].sort());
  });

  it("a filter that leaves nothing is none, and the count is the filtered one", async () => {
    const { deps } = fakeLda([MS, OTHER]);
    const r = await searchLobbying({ client_name: "Nobody Inc", filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(r.status).toBe("none");
  });
});

// Review I8: an amendment that took the bill off a report does not name the bill, so the bill search never returns it, and
// the original it replaced still counted. Each report found is looked up by registrant, client and year (every period at once).
describe("a report replaced by an amendment that no longer names the bill", () => {
  const amendment = (of: LdaFiling, text: string): LdaFiling => ({
    ...of,
    filing_uuid: "00000000-0000-4000-8000-0000000000a6",
    filing_type: "1A",
    dt_posted: "2026-06-01T10:00:00-04:00",
    lobbying_activities: [{ general_issue_code: "CPT", description: text }],
  });

  it("leaves the bill's filings: neither the original nor the amendment is counted", async () => {
    const { asked, deps } = fakeLda([NOW_SPACE, amendment(NOW_SPACE, "Test row: H.R. 9999, another bill"), NOW_DOT]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(uuids(r)).toEqual([NOW_DOT.filing_uuid]);
    expect(asked).toContainEqual({ registrant_id: 1, client_id: 26, filing_year: 2026 });
  });

  it("an amendment that still names the bill takes the original's place", async () => {
    const { deps } = fakeLda([NOW_SPACE, amendment(NOW_SPACE, "Test row: S. 1367 - NO FAKES Act, amended")]);
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367", filing_year: 2026 }, deps);
    expect(uuids(r)).toEqual(["00000000-0000-4000-8000-0000000000a6"]);
  });

  it("looks each registrant, client and year up once, not once a quarter", async () => {
    const Q2 = { ...NOW_SPACE, filing_uuid: "00000000-0000-4000-8000-0000000000b6", filing_type: "Q2", filing_period: "second_quarter" };
    const { asked, deps } = fakeLda([NOW_SPACE, Q2]);
    await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    const lookups = asked.filter((q) => q.registrant_id !== undefined);
    expect(lookups).toEqual([{ registrant_id: 1, client_id: 26, filing_year: 2026 }]);
  });

  it("a lookup that fails keeps the filings and says how many report groups could not be checked for an amendment", async () => {
    const { deps } = fakeLda([NOW_SPACE, NOW_DOT]);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.registrant_id !== undefined ? { status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 90 } : real(q, o));
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(uuids(r)).toEqual([NOW_DOT.filing_uuid, NOW_SPACE.filing_uuid].sort());
    expect(r).toMatchObject({ status: "ok", truncated: true, busy: true });
    expect((r as { bill?: { note: string } }).bill?.note).toMatch(/busy/);
  });

  // The live CHIPS check (2026-12-17) read "the 40 newest of 451 filings" beside "give no count or total": a busy list's total
  // is only what was read.
  it("a busy list cut to the newest 40 says the total is of the filings read so far", async () => {
    const many = Array.from({ length: 45 }, (_, i) => ({ ...NOW_SPACE, filing_uuid: `00000000-0000-4000-8000-${String(900 + i).padStart(12, "0")}`, client: { ...NOW_SPACE.client, id: 1000 + i } }));
    const { deps } = fakeLda(many);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.registrant_id !== undefined ? { status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 90 } : real(q, o));
    const out = (await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps)) as { bill?: { note: string }; posted?: unknown };
    const note = out.bill?.note ?? "";
    expect(out.posted).toEqual({ from: "2026-04-20", to: "2026-04-20" }); // the days the filings read were posted (Job C)
    expect(note).toMatch(/45 forms read so far/);
    expect(note).not.toMatch(/newest/);
  });
});

// Ruling 2 (2026-12-18): the model is given the clients with the most forms naming the bill, ranked in code, with their counts,
// in place of "the 40 newest" filings; the records map draws the same ranked set.
describe("a bill search returns the clients ranked by forms naming the bill", () => {
  const form = (i: number, client: number, posted: string) => ({ ...NOW_SPACE, filing_uuid: `00000000-0000-4000-8000-${String(700 + i).padStart(12, "0")}`, dt_posted: posted, client: { id: client, name: `CLIENT ${client}` } });
  // 16 clients: client 1 on three forms, client 2 on two, the rest on one each (newest posted first among those).
  const forms = [form(1, 1, "2026-01-20T10:00:00-05:00"), form(2, 1, "2026-04-20T10:00:00-04:00"), form(3, 1, "2026-07-20T10:00:00-04:00"), form(4, 2, "2026-02-20T10:00:00-05:00"), form(5, 2, "2026-03-20T10:00:00-04:00"),
    ...Array.from({ length: 14 }, (_, i) => form(10 + i, 100 + i, `2026-05-${String(10 + i).padStart(2, "0")}T10:00:00-04:00`))];
  type Out = { records: { ref: string }[]; total?: number; ranked?: { clients: number; top: { client: { id: number }; forms: number; ref: string }[] }; bill?: { note: string } };

  it("ranks the top 14 clients by forms, most first, ties by newest, and says how many clients there were", async () => {
    const { deps } = fakeLda(forms);
    const out = (await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps)) as unknown as Out;
    expect(out.total).toBe(19);
    expect(out.ranked?.clients).toBe(16);
    expect(out.ranked?.top.map((c) => [c.client.id, c.forms]).slice(0, 4)).toEqual([[1, 3], [2, 2], [113, 1], [112, 1]]);
    expect(out.ranked?.top).toHaveLength(14);
    expect(out.ranked?.top[0]?.ref).toBe("lda:00000000-0000-4000-8000-000000000703"); // client 1's newest form
  });

  it("sends only the ranked clients' forms, each one's newest first, and the note says the ranking is a count of forms", async () => {
    const { deps } = fakeLda(forms);
    const out = (await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps)) as unknown as Out;
    const top = new Set(out.ranked?.top.map((c) => c.ref));
    expect(out.records.slice(0, 14).every((r) => top.has(r.ref))).toBe(true);
    expect(out.records.map((r) => r.ref)).not.toContain("lda:00000000-0000-4000-8000-000000000710"); // client 100: 15th and 16th are not drawn
    expect(out.records).toHaveLength(17); // the 14 clients' 17 forms
    expect(out.bill?.note).toMatch(/14 client records to draw, ranked in code family by family \(a family is the records whose names match once case, punctuation and endings such as Inc are set aside\), each family by its combined forms that name S\. 1367 and one of its titles in the same activity, then by all forms naming S\. 1367/);
    expect(out.bill?.note).toMatch(/2 other client records/);
    expect(out.bill?.note).toMatch(/count of forms/);
    expect(out.bill?.note).not.toMatch(/newest/);
  });
});

// Rulings 1 to 4 (2026-12-18, decision 038): forms naming the bill and a title in one activity rank first; records whose names match
// once case, punctuation and Inc/Corp endings are set aside rank as one family and are drawn whole, each its own box; the map holds
// about 14 boxes, the bill and each outside firm counted.
describe("a bill search ranks by number and title, in name families, to the map's size", () => {
  const form = (i: number, client: { id: number; name: string }, text: string, firm = { id: 1, name: "A FIRM" }) =>
    ({ ...NOW_SPACE, filing_uuid: `00000000-0000-4000-8000-${String(900 + i).padStart(12, "0")}`, dt_posted: `2026-05-${String(10 + i).padStart(2, "0")}T10:00:00-04:00`, client, registrant: firm, lobbying_activities: [{ general_issue_code: "CPT", description: text }] });
  type Top = { client: { id: number; name: string }; forms: number; named: number; family: string; firm: { id: number; name: string } | null };
  type Out = { ranked?: { clients: number; bill: { label: string; title: string | null }; top: Top[] }; bill?: { note: string } };
  const ACME = [form(1, { id: 1, name: "ACME CORP" }, "S. 1367 - NO FAKES Act", { id: 51, name: "FIRM ONE" }), form(2, { id: 2, name: "Acme Corporation" }, "S. 1367 - NO FAKES Act", { id: 52, name: "FIRM TWO" })];
  const BUSY = [form(3, { id: 3, name: "BUSY CO" }, "S. 1367 and others"), form(4, { id: 3, name: "BUSY CO" }, "S. 1367, more"), form(5, { id: 3, name: "BUSY CO" }, "S. 1367 again")];

  it("a form naming the number and the title outranks three naming the number only; same-name records come together, each its own record", async () => {
    const { deps } = fakeLda([...ACME, ...BUSY], () => false, "NO FAKES Act of 2025");
    const out = (await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps)) as unknown as Out;
    expect(out.ranked?.top.map((c) => [c.client.id, c.named, c.forms, c.family])).toEqual([[2, 1, 1, "acme"], [1, 1, 1, "acme"], [3, 0, 3, "busy"]]); // within a family, the newest first
    expect(out.ranked?.top[0]?.firm).toEqual({ id: 52, name: "FIRM TWO" });
    expect(out.ranked?.bill).toEqual({ label: "S. 1367", title: "NO FAKES Act of 2025" });
    expect(out.bill?.note).toMatch(/separate records and may not be one organization/);
  });

  it("an in-house filer has no firm", async () => {
    const own = form(6, { id: 7, name: "SELF INC" }, "S. 1367 - NO FAKES Act", { id: 7, name: "SELF INC" });
    const { deps } = fakeLda([{ ...own, client: { ...own.client, client_self_select: true } as never }], () => false, "NO FAKES Act of 2025");
    const out = (await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps)) as unknown as Out;
    expect(out.ranked?.top[0]?.firm).toBeNull();
  });

  it("draws at most 2 records of one family, and firms do not count against the 14 organizations (decisions 039 and 040)", async () => {
    // 13 clients of one name, each through its own firm: the family's top 2 are drawn, the other 11 are counted.
    const big = Array.from({ length: 13 }, (_, i) => form(10 + i, { id: 100 + i, name: "BIG CO" }, "S. 1367 - NO FAKES Act", { id: 200 + i, name: `FIRM ${i}` }));
    const { deps } = fakeLda(big, () => false, "NO FAKES Act of 2025");
    const out = (await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps)) as unknown as Out;
    expect(out.ranked?.top).toHaveLength(2);
    expect(out.ranked?.top.map((t) => (t as { notDrawn?: number }).notDrawn)).toEqual([0, 11]);
    expect(out.bill?.note).toMatch(/At most 2 records of a family are listed/);
    expect(out.ranked?.clients).toBe(13);
  });
});

// Job C (2026-12-17): the owner's H.R. 4346 map drew 2021 legislative-branch filings, because lda.gov answers oldest first and the
// app read 39 forms before lda.gov was busy. A bill search now asks for the newest first, reads the number searches (newest year
// first) before the title search, and says which part was read.
describe("a bill search reads the newest filings first", () => {
  const hr4346 = { type: "hr" as const, number: 4346, congress: 117 };
  const CHIPS_TITLE = "CHIPS and Science Act";

  it("asks lda.gov for every bill search newest first", async () => {
    const { asked, deps } = fakeLda([NOW_DOT, NOW_SPACE], () => false, "NO FAKES Act of 2025");
    await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    const searches = asked.filter((q) => q.filing_specific_lobbying_issues !== undefined);
    expect(searches.length).toBeGreaterThan(0);
    expect(searches.every((q) => q.ordering === "-dt_posted")).toBe(true);
  });

  it("reads the later year whole (numbers, then title) before any search of the earlier year is sent (the CHIPS order bug)", async () => {
    const order: string[] = [];
    const { deps } = fakeLda([], () => false, CHIPS_TITLE);
    const real = deps.sources.searchFilings;
    const open = new Set<string>();
    deps.sources.searchFilings = async (q, o) => {
      if (q.filing_specific_lobbying_issues === undefined) return real(q, o);
      const isTitle = q.filing_specific_lobbying_issues === `"${CHIPS_TITLE}"`;
      const tag = `${isTitle ? "title" : "number"} ${q.filing_year}`;
      // Nothing of 2021 starts while anything of 2022 runs, and a title search starts only once its year's numbers are done.
      if (q.filing_year === 2021) expect([...open].some((x) => x.endsWith("2022"))).toBe(false);
      if (isTitle) expect(open.has(`number ${q.filing_year}`)).toBe(false);
      order.push(tag);
      open.add(tag);
      await new Promise((r) => setTimeout(r, 2));
      open.delete(tag);
      return real(q, o);
    };
    const { billFilings } = await import("@/lib/agent/tools");
    await billFilings([hr4346], deps);
    expect([...new Set(order)]).toEqual(["number 2022", "title 2022", "number 2021", "title 2021"]);
  });

  it("a read lda.gov cuts after the first few requests holds 2022 filings, not 2021 (ruling 1, 2026-12-18)", async () => {
    const f22 = (n: number) => ({ ...filing(`00000000-0000-4000-8000-0000000002${n}`, 2022, "H.R. 4346, CHIPS and Science Act", `2022-10-${10 + n}T10:00:00-04:00`), filing_period: "third_quarter", filing_type: "Q3" });
    const f21 = (n: number) => ({ ...filing(`00000000-0000-4000-8000-0000000001${n}`, 2021, "H.R. 4346, Legislative Branch Appropriations Act, 2022", `2021-10-${10 + n}T10:00:00-04:00`), filing_period: "third_quarter", filing_type: "Q3" });
    const { deps } = fakeLda([f22(1), f22(2), f22(3), f21(1), f21(2), f21(3)]); // no bill record: no date check against the fake's 2025 one
    const real = deps.sources.searchFilings;
    let budget = 4; // lda.gov answers four searches, then is busy
    deps.sources.searchFilings = async (q, o) => (budget-- > 0 ? real(q, o) : { status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 60 });
    const { billFilings } = await import("@/lib/agent/tools");
    const r = await billFilings([hr4346], deps);
    const years = r.result.status === "ok" ? r.result.rows.map((f) => f.filing_year) : [];
    expect(years.length).toBeGreaterThan(0);
    expect(years.every((y) => y === 2022)).toBe(true);
  });

  it("once lda.gov is busy on a 2021 number search, the 2021 title search is not sent, and the list says which part was read", async () => {
    const chips = { ...NOW_SPACE, filing_uuid: "00000000-0000-4000-8000-000000000041", filing_year: 2022, dt_posted: "2022-10-20T10:00:00-04:00", lobbying_activities: [{ general_issue_code: "SCI", description: "H.R. 4346, CHIPS and Science Act" }] };
    const { asked, deps } = fakeLda([chips], () => false, CHIPS_TITLE);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) =>
      q.filing_specific_lobbying_issues === '"HR 4346"' && q.filing_year === 2021 ? { status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 90 } : real(q, o);
    const { billFilings } = await import("@/lib/agent/tools");
    const r = await billFilings([hr4346], deps);
    expect(asked.some((q) => q.filing_specific_lobbying_issues === `"${CHIPS_TITLE}"` && q.filing_year === 2021)).toBe(false);
    expect(r.result.status === "ok" && r.result.truncated).toMatchObject({ reason: "source_busy", numbers: "part", title: "part" });
  });

  it("a whole read of the numbers with the last title search unanswered says the numbers were read in full", async () => {
    const chips = { ...NOW_SPACE, filing_uuid: "00000000-0000-4000-8000-000000000042", filing_year: 2022, dt_posted: "2022-10-20T10:00:00-04:00", lobbying_activities: [{ general_issue_code: "SCI", description: "H.R. 4346, CHIPS and Science Act" }] };
    const { deps } = fakeLda([chips], () => false, CHIPS_TITLE);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.filing_specific_lobbying_issues === `"${CHIPS_TITLE}"` && q.filing_year === 2021 ? { status: "could_not_check", source: "lda", reason: "timeout" } : real(q, o));
    const { billFilings } = await import("@/lib/agent/tools");
    const r = await billFilings([hr4346], deps);
    expect(r.result.status === "ok" && r.result.truncated).toMatchObject({ reason: "source_busy", numbers: "whole", title: "part", unanswered: 1 });
  });
});

// The CHIPS run (2026-12-17): one busy page out of dozens used to make the whole bill "could not check", though lda.gov holds
// hundreds of its filings. What was read is kept; what was not is said.
describe("a bill search that lda.gov is too busy to answer in full", () => {
  it("one spelling that gets no answer: the others' filings are kept, marked partial, with the searches not answered", async () => {
    const { deps } = fakeLda([NOW_DOT, NOW_SPACE]);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.filing_specific_lobbying_issues === '"S.1367"' ? { status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 90 } : real(q, o));
    const { billFilings } = await import("@/lib/agent/tools");
    const r = await billFilings([{ type: "s", number: 1367, congress: 119 }], deps);
    expect(r.result.status).toBe("ok");
    expect(r.result.status === "ok" && r.result.truncated).toMatchObject({ reason: "source_busy", unanswered: expect.any(Number) });
  });

  it("a spelling read in part: its read and listed counts add up across the searches", async () => {
    const { deps } = fakeLda([NOW_DOT, NOW_SPACE]);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => {
      const r = await real(q, o);
      return r.status === "ok" && q.filing_specific_lobbying_issues === '"S. 1367"' ? { ...r, truncated: { fetched: r.rows.length, reason: "source_busy", read: 25, of: 69 } } : r;
    };
    const { billFilings } = await import("@/lib/agent/tools");
    const r = await billFilings([{ type: "s", number: 1367, congress: 119 }], deps);
    expect(r.result.status === "ok" && r.result.truncated).toMatchObject({ reason: "source_busy", read: 25, of: 69, searches: 1 });
  });

  it("every search unanswered is could not check: nothing was read", async () => {
    const { deps } = fakeLda([NOW_DOT]);
    deps.sources.searchFilings = async () => ({ status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 90 });
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(r.status).toBe("could_not_check");
  });

  it("a partial list says the posting dates of the filings it read, from the records", async () => {
    const early = { ...NOW_DOT, dt_posted: "2025-07-18T16:05:00-04:00" };
    const late = { ...NOW_SPACE, dt_posted: "2026-10-20T23:40:00-04:00" };
    const { deps } = fakeLda([early, late]);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.filing_specific_lobbying_issues === '"S 1367"' && q.filing_year === 2025 ? { status: "could_not_check", source: "lda", reason: "rate_limited", retryAfterSec: 90 } : real(q, o));
    const { billFilings } = await import("@/lib/agent/tools");
    const r = await billFilings([{ type: "s", number: 1367, congress: 119 }], deps);
    // The day as filed (lda.gov writes Eastern time): 23:40 on Oct 20 is Oct 20, not the UTC Oct 21.
    expect(r.result.status === "ok" && r.result.truncated).toMatchObject({ posted: { from: "2025-07-18", to: "2026-10-20" } });
  });

  // Decision 036: a list lda.gov was too busy to finish is kept five minutes, still partial; with no keeping (Try again) it is read again.
  it("a busy partial list is kept for the next ask, still partial; with no keeping it reads lda.gov again", async () => {
    const { asked, deps } = fakeLda([NOW_DOT, NOW_SPACE]);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.filing_specific_lobbying_issues === '"S.1367"' ? { status: "could_not_check", source: "lda", reason: "timeout" } : real(q, o));
    await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    const first = asked.length;
    const kept = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    expect(asked.length).toBe(first);
    expect(kept).toMatchObject({ status: "ok", busy: true });
    await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, { ...deps, busyKeepMs: 0 });
    expect(asked.length).toBeGreaterThan(first);
  });
});

// Fix 4d (2026-12-18): H.R. 3684 has about 20,600 results; the person waited 270 s and got no map. A bill's read now stops at a
// ceiling of results, newest first, shared by all its searches; past it each search reads its newest page only (which also gives
// its count). The list is counted from what was read and says so: never the whole record, never "not counted".
describe("a very large bill is read to a ceiling of results, newest first", () => {
  it("spends at most the ceiling's pages, reads one page of the searches past it, and says it read the newest part", async () => {
    const { billFilings, RESULTS_CEILING } = await import("@/lib/agent/tools");
    const given: number[] = [];
    const { deps } = fakeLda([]);
    deps.sources.searchFilings = async (q, o) => {
      const pages = o?.maxPages ?? 1;
      if (q.filing_specific_lobbying_issues === undefined) return { status: "none", fetchedAt: "x" }; // amendment lookups
      given.push(pages);
      const f = { ...NOW_SPACE, filing_uuid: `00000000-0000-4000-8000-${String(given.length).padStart(12, "0")}`, filing_year: q.filing_year ?? 2026 };
      return { status: "ok", rows: [f], fetchedAt: "2026-12-17T12:00:00.000Z", truncated: { fetched: 1, reason: "page_cap", read: pages * 25, of: 3_000 } };
    };
    const r = await billFilings([{ type: "s", number: 1367, congress: 119 }], deps, [null]);
    const budget = RESULTS_CEILING / 25;
    expect(given.reduce((n, p) => n + p, 0)).toBeLessThanOrEqual(budget + given.length);
    expect(given.at(-1)).toBe(1); // past the ceiling: the newest page only
    expect(r.result.status).toBe("ok");
    if (r.result.status !== "ok") return;
    expect(r.result.truncated).toMatchObject({ reason: "ceiling", of: 3_000 * given.length });
    expect(r.result.truncated?.read).toBeLessThanOrEqual(RESULTS_CEILING + given.length * 25);
  });
});

// Decision 040: the agent's search must answer before its turn is cut off. With a time budget, a bill search that lda.gov holds up
// answers at the budget with the filings read so far, newest first, marked busy, and the note tells the model to say it is partial.
describe("a bill search with a time budget", () => {
  it("lda.gov holds the 2025 searches past the budget: the 2026 filings already read come back at once, marked busy", async () => {
    const { deps } = fakeLda([NOW_DOT, NOW_SPACE]);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.filing_year === 2025 ? new Promise(() => {}) : real(q, o)); // a Retry-After that never ends
    const t0 = Date.now();
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, { ...deps, budgetMs: 150 });
    expect(Date.now() - t0).toBeLessThan(1_000);
    expect(r.status).toBe("ok");
    const out = r as unknown as { records: { ref: string }[]; busy?: boolean; bill: { note: string } };
    expect(out.records.map((x) => x.ref)).toEqual([`lda:${NOW_SPACE.filing_uuid}`]);
    expect(out.busy).toBe(true);
    expect(out.bill.note).toMatch(/This list is partial: lda.gov was busy/);
  });

  it("with no budget (the bill card), the same search waits for every answer", async () => {
    const { deps } = fakeLda([NOW_DOT, NOW_SPACE]);
    const real = deps.sources.searchFilings;
    deps.sources.searchFilings = async (q, o) => (q.filing_year === 2025 ? (await new Promise((d) => setTimeout(d, 200)), real(q, o)) : real(q, o));
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, deps);
    const out = r as unknown as { records: { ref: string }[]; busy?: boolean };
    expect(out.records.map((x) => x.ref).sort()).toEqual([`lda:${NOW_DOT.filing_uuid}`, `lda:${NOW_SPACE.filing_uuid}`].sort());
    expect(out.busy).toBeUndefined();
  });
});

// Task 12, step 3: the agent's search says how many filings it has read so far that the finished list would count: the bill's
// own (no near match, nothing from before the bill was introduced) and the question's own filters. A count of filings read never
// goes down, so no running count may be above the finished one (fix round 1).
describe("a bill search's count while it runs", () => {
  const NEAR = filing("00000000-0000-4000-8000-000000000029", 2026, "S. 1367 of the 110th Congress, a different bill");

  it("tells onRead the filings read so far that would be counted; every running count is at most the finished count", async () => {
    const { deps } = fakeLda([OLD, NOW_DOT, NOW_SPACE, HOUSE_ONLY, NEAR], () => false, "NO FAKES Act of 2025");
    const heard: number[] = [];
    const r = await searchLobbying({ client_name: "CLIENT 26", filing_specific_lobbying_issues: "S. 1367" }, { ...deps, onRead: (rows) => heard.push(rows.length) });
    const total = r.status === "ok" ? r.records.length : 0;
    expect(total).toBe(1); // NOW_SPACE: NOW_DOT's first quarter ended before the bill was introduced; NEAR is another Congress's; the rest fail the filter
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.every((n) => n <= total)).toBe(true);
    expect(heard.at(-1)).toBe(total);
  });

  it("with no filter and no near match, the last count is the whole list", async () => {
    const { deps } = fakeLda([OLD, NOW_DOT, NOW_SPACE]);
    const heard: number[] = [];
    const r = await searchLobbying({ filing_specific_lobbying_issues: "S. 1367" }, { ...deps, onRead: (rows) => heard.push(rows.length) });
    expect(heard.at(-1)).toBe(r.status === "ok" ? r.records.length : -1);
    expect(heard.every((n, i) => i === 0 || n >= (heard[i - 1] as number))).toBe(true);
  });
});
