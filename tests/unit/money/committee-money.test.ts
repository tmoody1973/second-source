import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { committeeMoney, recipientTier, twoYearPeriodsSince, type MoneyDeps } from "@/lib/money/committee-money";
import { getEmployerGifts, getContributionsFrom, type FecCandidateCommittee } from "@/lib/sources/fec";
import { getContributionsByLobbyist, type ClientLobbyist, type LdaContributionItem } from "@/lib/sources/lda";
import { resetHttpState } from "@/lib/sources/http";
import type { Legislator } from "@/lib/sources/legislators";

// Real recordings (tests/fixtures/fec, tests/fixtures/lda, 2026-12-18) read through the real source functions; only the
// roster and the people are small stand-ins for the 24-seat snapshot.
const fx = (p: string) => readFileSync(`tests/fixtures/${p}`, "utf8");
const json = (body: string, status = 200) => new Response(body, { status });
const EMPTY_FEC = JSON.stringify({ results: [], pagination: { last_indexes: null } });
const thenEmpty = (body: string) => {
  let n = 0;
  return (async () => json(n++ % 2 === 0 ? body : EMPTY_FEC)) as unknown as typeof fetch;
};

const WARNER: Legislator = { bioguide: "W000805", fec: ["S6VA00093"], name: "Mark R. Warner", first: "Mark", last: "Warner", party: "Democrat", state: "VA", chamber: "sen", appointed: false };
const ROUNDS: Legislator = { bioguide: "R000605", fec: ["S4SD00049"], name: "Mike Rounds", first: "Marion", last: "Rounds", nickname: "Mike", party: "Republican", state: "SD", chamber: "sen", appointed: false };
const PEOPLE: Record<string, Legislator> = { W000805: WARNER, R000605: ROUNDS };

const committees: FecCandidateCommittee[] = [
  { committee_id: "C00438713", name: "FRIENDS OF MARK WARNER", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S6VA00093"] },
  { committee_id: "C00412791", name: "FORWARD TOGETHER PAC", designation: "D", committee_type: "Q", link: "sponsor", candidate_ids: ["S6VA00093"] },
  { committee_id: "C00532465", name: "ROUNDS FOR SENATE", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S4SD00049"] },
];

const lobbyist: ClientLobbyist = {
  id: 65360, name: "BRIAN BALLARD", firstQuarterNamed: "2026-Q1", firstNamedOn: "2026-01-01", clientNames: ["ANTHROPIC, PBC"],
  forms: [{ filing_uuid: "ca8b4015-a7ac-47e8-a198-9c6ffd429694", filing_type: "Q1", filing_year: 2026, filing_period: "first_quarter", client: { id: 72378, name: "ANTHROPIC, PBC" }, registrant: { id: 401104288, name: "BALLARD PARTNERS" } }],
};

/** lda.gov answers each filing_year with that year's reports only. */
const ldaByYear = (j: { results: { filing_year: number }[] }) =>
  (async (u: URL) => {
    const y = Number(new URL(String(u)).searchParams.get("filing_year"));
    const results = j.results.filter((f) => f.filing_year === y);
    return json(JSON.stringify({ count: results.length, next: null, results }));
  }) as unknown as typeof fetch;

const deps = (over: Partial<MoneyDeps> = {}): Partial<MoneyDeps> => ({
  members: () => [{ bioguide: "W000805", title: null }, { bioguide: "R000605", title: null }],
  legislator: async (id) => PEOPLE[id] ?? null,
  today: () => "2026-12-18",
  getCandidateCommittees: async () => ({ status: "ok", rows: committees, fetchedAt: "t" }),
  // Warner's committee answers with the recorded Anthropic-employer rows; Rounds's with none.
  getEmployerGifts: (q) => getEmployerGifts(q, { fetchImpl: thenEmpty(fx("fec/schedule-a-employer-anthropic-C00438713.json")) }),
  getContributionsFrom: (q) => getContributionsFrom(q, { fetchImpl: thenEmpty(fx("fec/contributions-from-C00946111.json")) }),
  lobbyistsOnClientForms: async () => ({ status: "ok", rows: [lobbyist], fetchedAt: "t", nearClients: [{ id: 54583, name: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" }] }),
  getContributionsByLobbyist: async (id, years) => {
    const j = JSON.parse(fx("lda/contributions-lobbyist-65360.json"));
    return getContributionsByLobbyist(id, years, { fetchImpl: ldaByYear(j) });
  },
  ...over,
});
const Q = { committeeCode: "SSBK", company: { clientName: "Anthropic", employerSpellings: ["ANTHROPIC"], pacCommitteeId: "C00946111" }, since: "2025-01-01" };

beforeEach(() => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
});
afterEach(() => vi.unstubAllEnvs());

describe("twoYearPeriodsSince", () => {
  it("names each FEC two-year period from the since date to today", () => {
    expect(twoYearPeriodsSince("2025-01-01", "2026-12-18")).toEqual([2026]);
    expect(twoYearPeriodsSince("2024-03-01", "2026-12-18")).toEqual([2024, 2026]);
    expect(twoYearPeriodsSince("2026-06-01", "2027-02-01")).toEqual([2026, 2028]);
  });
});

describe("recipientTier", () => {
  const item = (payee: string | null, honoree: string | null) => ({ payee_name: payee, honoree_name: honoree }) as LdaContributionItem;
  const warnerNames = { committeeNames: ["FRIENDS OF MARK WARNER", "FORWARD TOGETHER PAC"], legislator: WARNER };

  it("exact: the payee written on the form is one of the senator's FEC committee names, punctuation and case aside", () => {
    expect(recipientTier(item("Friends of Mark Warner", "x"), warnerNames)).toEqual({ tier: "name_on_form", by: "exact_committee_name" });
    expect(recipientTier(item("Forward Together PAC.", null), warnerNames)).toEqual({ tier: "name_on_form", by: "exact_committee_name" });
  });

  it("honoree: the honoree is the senator's name as the members list writes it, after a title such as 'U.S. Senator'", () => {
    expect(recipientTier(item("WARNER VICTORY FUND", "U.S. Senator Mark Warner"), warnerNames)).toEqual({ tier: "name_on_form", by: "honoree_name" });
    expect(recipientTier(item("X", "The Honorable Mark R. Warner"), warnerNames)).toEqual({ tier: "name_on_form", by: "honoree_name" });
    expect(recipientTier(item("X", "Sen. Mark Warner (D-VA)"), warnerNames)).toEqual({ tier: "name_on_form", by: "honoree_name" });
    expect(recipientTier(item("X", "Senator Mike Rounds"), { committeeNames: ["ROUNDS FOR SENATE"], legislator: ROUNDS })).toEqual({ tier: "name_on_form", by: "honoree_name" });
  });

  it("near: only the last name is on the form; listed apart for a person to decide, never counted", () => {
    const r = recipientTier(item("WARNER VICTORY FUND", "Mr. Warner"), warnerNames);
    expect(r.tier).toBe("near");
    if (r.tier === "near") expect(r.why).toContain("WARNER");
  });

  it("none: the senator's names are not on the form (a word inside another word does not count)", () => {
    expect(recipientTier(item("COTTON MAJORITY COMMITTEE", "U.S. Senator Tom Cotton"), warnerNames)).toEqual({ tier: "none" });
    expect(recipientTier(item("WARNERS FOR AMERICA", "Warnerville"), warnerNames)).toEqual({ tier: "none" });
  });
});

describe("committeeMoney", () => {
  it("returns the roster seats with their date and says what they are not", async () => {
    const r = await committeeMoney(Q, deps());
    expect(r.rosterAsOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.seats.count).toBe(2);
    expect(r.seats.note).toMatch(/not a record of who attended or spoke/i);
    expect(r.members.map((m) => m.bioguide)).toEqual(["W000805", "R000605"]);
  });

  it("employee gifts: rows on the senator's own committees; memo lines (a joint committee's share) listed apart with their own sum, never in the total", async () => {
    const r = await committeeMoney(Q, deps());
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    if (w.employees.status !== "checked") throw new Error("expected checked");
    expect(w.employees.rows.every((x) => x.memo_code !== "X")).toBe(true);
    expect(w.employees.memo.rows.map((x) => x.memo_code)).toEqual(["X", "X"]);
    expect(w.employees.memo.total).toBe(7000);
    expect(w.employees.total).toBe(w.employees.rows.reduce((s, x) => s + x.amount, 0));
    expect(w.employees.rows.every((x) => x.pdf_url?.startsWith("https://docquery.fec.gov/"))).toBe(true);
    expect(r.employersAsFiled.map((e) => e.employer)).toEqual(["ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC"]);
  });

  it("zero only when the source answered: an unread committee makes that senator's channel could-not-check", async () => {
    const r = await committeeMoney(Q, deps({
      getEmployerGifts: async () => ({
        rows: [], employersAsFiled: [], checked: ["C00532465"], truncated: [], fetchedAt: "t",
        unchecked: [{ committeeIds: ["C00438713", "C00412791"], reason: { status: "could_not_check", source: "fec", reason: "rate_limited" } }],
      }),
    }));
    const [w, ro] = r.members;
    expect(w!.employees.status).toBe("could_not_check");
    expect(w!.employees).not.toHaveProperty("total");
    expect(ro!.employees).toEqual({ status: "checked", total: 0, rows: [], memo: { total: 0, rows: [] } });
  });

  it("a committee list that could not be read leaves every money channel could-not-check", async () => {
    const r = await committeeMoney(Q, deps({ getCandidateCommittees: async () => ({ status: "could_not_check", source: "fec", reason: "timeout" }) }));
    for (const m of r.members) {
      expect(m.employees.status).toBe("could_not_check");
      expect(m.pac.status).toBe("could_not_check");
      expect(m.lobbyists.status).toBe("could_not_check");
    }
  });

  it("the PAC channel: the company PAC's gifts as the receiving committee filed them, refunds kept as filed", async () => {
    const r = await committeeMoney(Q, deps());
    const ro = r.members.find((m) => m.bioguide === "R000605")!;
    if (ro.pac.status !== "checked") throw new Error("expected checked");
    expect(ro.pac.rows.map((x) => x.amount).sort()).toEqual([-1500, 1500, 1500]);
    expect(ro.pac.total).toBe(1500);
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    expect(w.pac).toMatchObject({ status: "checked", total: 2500 });
  });

  it("no PAC id given: the channel says it was not asked, not zero", async () => {
    const r = await committeeMoney({ ...Q, company: { ...Q.company, pacCommitteeId: undefined } }, deps());
    expect(r.members[0]!.pac).toEqual({ status: "not_asked", reason: expect.any(String) });
  });

  it("lobbyist gifts: tied to a senator only by a name on the form, each row with its tier, its form's link and the lobbyist", async () => {
    const item = { payee_name: "FRIENDS OF MARK WARNER", honoree_name: "Senator Mark Warner", amount: 3300, date: "2026-03-02" };
    const near = { payee_name: "WARNER VICTORY FUND", honoree_name: "Mr. Warner", amount: 1000, date: "2026-03-03" };
    const j = JSON.parse(fx("lda/contributions-lobbyist-65360.json"));
    const mm26 = j.results.find((f: { filing_year: number }) => f.filing_year === 2026);
    mm26.contribution_items.push({ ...mm26.contribution_items[0], ...item, amount: "3300.00" }, { ...mm26.contribution_items[0], ...near, amount: "1000.00" });
    const r = await committeeMoney(Q, deps({ getContributionsByLobbyist: (id, years) => getContributionsByLobbyist(id, years, { fetchImpl: ldaByYear(j) }) }));
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    if (w.lobbyists.status !== "checked") throw new Error("expected checked");
    expect(w.lobbyists.rows).toHaveLength(1);
    expect(w.lobbyists.rows[0]).toMatchObject({ amount: 3300, tier: "name_on_form", by: "exact_committee_name", lobbyist: { id: 65360 }, onOrAfterFirstNamed: true, filing_document_url: expect.stringMatching(/^https:\/\/lda\.gov\//) });
    expect(w.lobbyists.total).toBe(3300);
    expect(w.lobbyists.near.map((x) => x.amount)).toEqual([1000]);
    expect(w.lobbyists.named).toEqual([{ id: 65360, name: "BRIAN BALLARD" }]);
    expect(r.lobbyistsNamed.map((l) => l.id)).toEqual([65360]);
    expect(r.nearClients).toEqual([{ id: 54583, name: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" }]);
    // The other items on the reports went to people outside the committee: counted, not drawn.
    expect(r.lobbyistGiftsElsewhere).toBeGreaterThan(0);
  });

  it("an unread lobbyist report leaves the lobbyist channel could-not-check for every senator", async () => {
    const r = await committeeMoney(Q, deps({ getContributionsByLobbyist: async () => ({ status: "could_not_check", source: "lda", reason: "rate_limited" }) }));
    expect(r.members.every((m) => m.lobbyists.status === "could_not_check")).toBe(true);
  });

  it("keeps the three channels apart: no total anywhere outside a channel, and nothing named as a combined figure", async () => {
    const r = await committeeMoney(Q, deps());
    const totalsAt: string[] = [];
    const walk = (v: unknown, path: string) => {
      if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
      if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
        expect(k).not.toMatch(/combined|grand|overall|sum/i);
        if (k === "total") totalsAt.push(path);
        walk(x, `${path}.${k}`);
      }
    };
    walk(r, "r");
    expect(totalsAt.length).toBeGreaterThan(0);
    // A channel's total, or the memo lines' own sum inside it: each a sum of the rows beside it.
    expect(totalsAt.every((p) => /\.members\[\d+\]\.(employees|pac|lobbyists)(\.memo)?$/.test(p))).toBe(true);
  });
});
