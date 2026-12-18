import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { committeeMoney, recipientTier, twoYearPeriodsSince, type MoneyDeps } from "@/lib/money/committee-money";
import { getCandidateCommittees, getContributionsFrom, getDisbursements, getEmployerGifts, getJointTransfers, getUnlinkedJointGifts, type FecCandidateCommittee } from "@/lib/sources/fec";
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
const RICKETTS: Legislator = { bioguide: "R000618", fec: ["S6NE00129"], name: "Pete Ricketts", first: "Pete", last: "Ricketts", party: "Republican", state: "NE", chamber: "sen", appointed: false };
const SCOTT: Legislator = { bioguide: "S001184", fec: ["H0SC01279", "S4SC00240"], name: "Tim Scott", first: "Tim", last: "Scott", party: "Republican", state: "SC", chamber: "sen", appointed: false };
const PEOPLE: Record<string, Legislator> = { W000805: WARNER, R000605: ROUNDS, R000618: RICKETTS, S001184: SCOTT };

const committees: FecCandidateCommittee[] = [
  { committee_id: "C00438713", name: "FRIENDS OF MARK WARNER", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S6VA00093"] },
  { committee_id: "C00412791", name: "FORWARD TOGETHER PAC", designation: "D", committee_type: "Q", link: "sponsor", candidate_ids: ["S6VA00093"] },
  { committee_id: "C00532465", name: "ROUNDS FOR SENATE", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S4SD00049"] },
  { committee_id: "C00832436", name: "PETE RICKETTS FOR SENATE", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S6NE00129"] },
  { committee_id: "C00540302", name: "TIM SCOTT FOR SENATE", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S4SC00240"] },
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

/** The PAC's own Schedule B: page 1, then page 2 when asked with page 1's last_indexes, then an empty page. */
const scheduleB = (async (u: URL) => {
  const at = new URL(String(u)).searchParams.get("last_index");
  return json(at === null ? fx("fec/schedule-b-C00946111-2026-page1.json") : at === "4090120261595617356" ? fx("fec/schedule-b-C00946111-2026-page2.json") : EMPTY_FEC);
}) as unknown as typeof fetch;

/** Employer rows by committee: Warner's committee and the Pete Ricketts Victory Fund answer with their recordings. */
const employerByCommittee = (async (u: URL) => {
  const ids = new URL(String(u)).searchParams.getAll("committee_id");
  const has = (id: string) => ids.includes(id);
  return json(has("C00832949") ? fx("fec/schedule-a-employer-anthropic-C00832949.json") : has("C00438713") ? fx("fec/schedule-a-employer-anthropic-C00438713.json") : EMPTY_FEC);
}) as unknown as typeof fetch;
/** The recorded Anthropic-employer gifts to two J committees, answered as one page of the query that names no committee. */
const unlinkedJointRows = (async () => {
  const [a, b] = ["C00772228", "C00487207"].map((id) => JSON.parse(fx(`fec/schedule-a-joint-employer-anthropic-${id}.json`)) as { results: unknown[] });
  return json(JSON.stringify({ results: [...a!.results, ...b!.results], pagination: { last_indexes: { last_index: "1" } } }));
}) as unknown as typeof fetch;
const once = (f: typeof fetch) => {
  const seen = new Set<string>();
  return (async (u: URL) => {
    const k = String(u);
    if (seen.has(k)) return json(EMPTY_FEC);
    seen.add(k);
    return f(u);
  }) as unknown as typeof fetch;
};

const deps = (over: Partial<MoneyDeps> = {}): Partial<MoneyDeps> => ({
  members: () => [{ bioguide: "W000805", title: null }, { bioguide: "R000605", title: null }],
  legislator: async (id) => PEOPLE[id] ?? null,
  today: () => "2026-12-18",
  getCandidateCommittees: async () => ({ status: "ok", rows: committees, fetchedAt: "t" }),
  // Warner's committee and the Ricketts joint committee answer with the recorded Anthropic-employer rows; others with none.
  getEmployerGifts: (q) => getEmployerGifts(q, { fetchImpl: once(employerByCommittee) }),
  getContributionsFrom: (q) => getContributionsFrom(q, { fetchImpl: thenEmpty(fx("fec/contributions-from-C00946111.json")) }),
  getDisbursements: (q) => getDisbursements(q, { fetchImpl: scheduleB }),
  getJointTransfers: (q) => getJointTransfers(q, { fetchImpl: thenEmpty(fx("fec/schedule-a-transfers-line12-2026.json")) }),
  // The recorded rows of the J committees (TEAM CRAMER, which FEC files under no candidate id, and the Van Hollen Victory Fund, which it does).
  getUnlinkedJointGifts: (q) => getUnlinkedJointGifts(q, { fetchImpl: once(unlinkedJointRows) }),
  lobbyistsOnClientForms: async () => ({ status: "ok", rows: [lobbyist], fetchedAt: "t", nearClients: [{ id: 54583, name: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" }] }),
  getContributionsByLobbyist: async (id, years) => {
    const j = JSON.parse(fx("lda/contributions-lobbyist-65360.json"));
    return getContributionsByLobbyist(id, years, { fetchImpl: ldaByYear(j) });
  },
  ...over,
});
const FOUR = { members: () => ["W000805", "R000605", "R000618", "S001184"].map((bioguide) => ({ bioguide, title: null })) };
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

  it("an A committee FEC files under the member's candidate id is read in the employee channel; one that is not his own is never asked", async () => {
    const MCCORMICK: Legislator = { bioguide: "M001243", fec: ["S2PA00661"], name: "David McCormick", first: "David", last: "McCormick", party: "Republican", state: "PA", chamber: "sen", appointed: false };
    const empty = JSON.stringify({ results: [], pagination: { pages: 1 } });
    const real = JSON.parse(fx("fec/committees-by-candidate-S2PA00661-2026.json")) as { results: Record<string, unknown>[] };
    // In memory on a recorded row (marked): a second A committee that only names the member as its sponsor, so it is not his own.
    const notOwn = { ...real.results[0]!, committee_id: "C00000001", candidate_ids: [], sponsor_candidate_ids: ["S2PA00661"] };
    const asked: string[] = [];
    // The recorded Warner rows, relabelled in memory to the A committee so the real function keeps them (marked).
    const rows = (JSON.parse(fx("fec/schedule-a-employer-anthropic-C00438713.json")) as { results: Record<string, unknown>[] }).results
      .map((x) => ({ ...x, committee_id: "C00800623", committee: { name: "DAVE MCCORMICK FOR US SENATE" } }));
    const r = await committeeMoney(Q, deps({
      members: () => [{ bioguide: "M001243", title: null }],
      legislator: async () => MCCORMICK,
      getCandidateCommittees: (ids, cycle) => getCandidateCommittees(ids, cycle, {
        fetchImpl: (async (u: URL) => json(new URL(String(u)).searchParams.has("sponsor_candidate_id")
          ? JSON.stringify({ results: [notOwn], pagination: { pages: 1 } }) : JSON.stringify({ ...real, results: real.results }))) as typeof fetch,
      }),
      getEmployerGifts: (q) => getEmployerGifts(q, {
        fetchImpl: once((async (u: URL) => {
          const ids = new URL(String(u)).searchParams.getAll("committee_id");
          asked.push(...ids);
          return json(ids.includes("C00800623") ? JSON.stringify({ results: rows, pagination: { last_indexes: null } }) : empty);
        }) as unknown as typeof fetch),
      }),
    }));
    const m = r.members[0]!;
    expect(m.committees.map((c) => [c.committee_id, c.designation])).toEqual([["C00800623", "A"], ["C00851980", "P"]]);
    if (m.employees.status !== "checked") throw new Error("expected checked");
    expect(m.employees.rows.length).toBeGreaterThan(0);
    expect(m.employees.rows.every((x) => x.committee_id === "C00800623")).toBe(true);
    expect(asked).not.toContain("C00000001");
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
    expect(ro!.employees).toEqual({ status: "checked", total: 0, rows: [], memo: { total: 0, rows: [] }, unlinked: { count: 0, rows: [] } });
  });

  it("a committee list that could not be read leaves every money channel could-not-check", async () => {
    const r = await committeeMoney(Q, deps({ getCandidateCommittees: async () => ({ status: "could_not_check", source: "fec", reason: "timeout" }) }));
    for (const m of r.members) {
      expect(m.employees.status).toBe("could_not_check");
      expect(m.pac.status).toBe("could_not_check");
      expect(m.lobbyists.status).toBe("could_not_check");
    }
  });

  it("the PAC channel reads the PAC's own Schedule B by the recipient committee id the PAC filed, every page, each row with its link and date", async () => {
    const r = await committeeMoney(Q, deps());
    const ro = r.members.find((m) => m.bioguide === "R000605")!;
    if (ro.pac.status !== "checked") throw new Error("expected checked");
    expect(ro.pac.label).toBe("as the PAC filed it");
    // Rounds is on page 2 of the PAC's report: read only because every page is read.
    expect(ro.pac.rows.map((x) => [x.recipient_committee_id, x.amount, x.date])).toEqual([["C00532465", 1500, "2026-07-07"]]);
    expect(ro.pac.rows[0]!.pdf_url).toMatch(/^https:\/\/docquery\.fec\.gov\//);
    expect(ro.pac.total).toBe(1500);
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    expect(w.pac).toMatchObject({ status: "checked", total: 2500 });
  });

  it("the receiving committees' side is a cross-check only: its own figure, never added to the PAC's", async () => {
    const r = await committeeMoney(Q, deps());
    const ro = r.members.find((m) => m.bioguide === "R000605")!;
    if (ro.pac.status !== "checked") throw new Error("expected checked");
    // Rounds's report lists 1,500, a 1,500 refund and 1,500 again: 1,500 net, beside the PAC's own 1,500, not added to it.
    expect(ro.pac.receivedSideTotal).toBe(1500);
    expect(ro.pac.total).toBe(1500);
  });

  it("a PAC report FEC does not answer makes the channel could-not-check, whatever the receiving side says", async () => {
    const r = await committeeMoney(Q, deps({ getDisbursements: async () => ({ status: "could_not_check", source: "fec", reason: "rate_limited" }) }));
    expect(r.members.every((m) => m.pac.status === "could_not_check")).toBe(true);
  });

  it("a PAC report cut short by the page cap is marked partial", async () => {
    const r = await committeeMoney(Q, deps({ getDisbursements: (q) => getDisbursements({ ...q, maxPages: 1 }, { fetchImpl: scheduleB }) }));
    expect(r.members[0]!.pac).toMatchObject({ status: "checked", partial: true });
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

  // Items built in memory on top of the recorded reports (the recording has none of these shapes for these senators).
  const withItems = (add2025: object[], add2026: object[], patch2026: object = {}) => {
    const j = JSON.parse(fx("lda/contributions-lobbyist-65360.json"));
    const base = j.results.find((f: { filing_year: number }) => f.filing_year === 2026).contribution_items[0];
    for (const f of j.results as { filing_year: number; filing_type: string; contribution_items: object[] }[]) {
      if (f.filing_year === 2025 && f.filing_type === "YA") f.contribution_items.push(...add2025.map((x) => ({ ...base, ...x })));
      if (f.filing_year === 2026) {
        f.contribution_items.push(...add2026.map((x) => ({ ...base, ...x })));
        Object.assign(f, patch2026);
      }
    }
    return deps({ getContributionsByLobbyist: (id, years) => getContributionsByLobbyist(id, years, { fetchImpl: ldaByYear(j) }) });
  };
  const toWarner = { payee_name: "FRIENDS OF MARK WARNER", honoree_name: "Senator Mark Warner" };

  it("only FECA contributions are counted; other item types are returned apart, by the form's own type name, with their own sum", async () => {
    const r = await committeeMoney(Q, withItems([], [
      { ...toWarner, amount: "3300.00", date: "2026-03-02" },
      { ...toWarner, contribution_type: "me", contribution_type_display: "Meeting Expenses", amount: "800.00", date: "2026-03-04" },
      { ...toWarner, contribution_type: "he", contribution_type_display: "Honorary Expenses", amount: "250.00", date: "2026-03-05" },
    ]));
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    if (w.lobbyists.status !== "checked") throw new Error("expected checked");
    expect(w.lobbyists.total).toBe(3300);
    expect(w.lobbyists.otherItems.map((o) => [o.type, o.total, o.rows.length])).toEqual([["Honorary Expenses", 250, 1], ["Meeting Expenses", 800, 1]]);
  });

  it("first-named rule: gifts dated before the first quarter the company's forms name the lobbyist are returned apart in before_named", async () => {
    const r = await committeeMoney(Q, withItems([{ ...toWarner, amount: "2000.00", date: "2025-06-01" }], [{ ...toWarner, amount: "3300.00", date: "2026-03-02" }]));
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    if (w.lobbyists.status !== "checked") throw new Error("expected checked");
    expect(w.lobbyists.total).toBe(3300);
    expect(w.lobbyists.before_named).toMatchObject({ total: 2000, rows: [expect.objectContaining({ date: "2025-06-01", onOrAfterFirstNamed: false })] });
    expect(w.lobbyists.rule).toMatch(/first .*quarter.*named/i);
  });

  it("a gift on a report with no filing link is returned in unlinked and counted nowhere", async () => {
    const r = await committeeMoney(Q, withItems([], [{ ...toWarner, amount: "3300.00", date: "2026-03-02" }], { filing_document_url: null }));
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    if (w.lobbyists.status !== "checked") throw new Error("expected checked");
    expect(w.lobbyists.total).toBe(0);
    expect(w.lobbyists.unlinked.count).toBe(1);
    expect(w.lobbyists.unlinked.rows[0]).toMatchObject({ amount: 3300 });
  });

  it("an employee row with no filing image is returned in unlinked and counted nowhere", async () => {
    const r = await committeeMoney(Q, deps({
      getEmployerGifts: async (q) => {
        const g = await getEmployerGifts(q, { fetchImpl: once(employerByCommittee) });
        return { ...g, rows: g.rows.map((x, i) => (i === 0 ? { ...x, pdf_url: null } : x)) };
      },
    }));
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    if (w.employees.status !== "checked") throw new Error("expected checked");
    expect(w.employees.unlinked.count).toBe(1);
    expect([...w.employees.rows, ...w.employees.memo.rows].every((x) => x.pdf_url !== null)).toBe(true);
  });

  it("one unread lobbyist report marks only that lobbyist unread: the channel stays checked, partial, and names who was not read", async () => {
    const other: ClientLobbyist = { ...lobbyist, id: 153908, name: "OTHER LOBBYIST", firstQuarterNamed: "2026-Q2", firstNamedOn: "2026-04-01" };
    const read = withItems([], [{ ...toWarner, amount: "3300.00", date: "2026-03-02" }]);
    const r = await committeeMoney(Q, {
      ...read,
      lobbyistsOnClientForms: async () => ({ status: "ok", rows: [lobbyist, other], fetchedAt: "t", nearClients: [] }),
      getContributionsByLobbyist: async (id, years) => (id === 153908 ? { status: "could_not_check", source: "lda", reason: "rate_limited" } : read.getContributionsByLobbyist!(id, years)),
    });
    const w = r.members.find((m) => m.bioguide === "W000805")!;
    expect(w.lobbyists).toMatchObject({ status: "checked", total: 3300, partial: true, unreadLobbyists: [{ id: 153908, name: "OTHER LOBBYIST", reason: "rate_limited" }] });
    const all = await committeeMoney(Q, read);
    expect(all.members.find((m) => m.bioguide === "W000805")!.lobbyists).toMatchObject({ status: "checked", unreadLobbyists: [] });
  });

  it("forms that could not be read leave the lobbyist channel could-not-check for every senator", async () => {
    const r = await committeeMoney(Q, deps({ lobbyistsOnClientForms: async () => ({ status: "could_not_check", source: "lda", reason: "rate_limited", nearClients: [] }) }));
    expect(r.members.every((m) => m.lobbyists.status === "could_not_check")).toBe(true);
  });

  it("joint fundraising: Anthropic-employer gifts to a joint committee that transfers to one member are that member's, labelled via joint committee, by the joint committee's id", async () => {
    const r = await committeeMoney(Q, deps(FOUR));
    const ri = r.members.find((m) => m.bioguide === "R000618")!;
    if (ri.viaJoint.status !== "checked") throw new Error("expected checked");
    expect(ri.viaJoint.committees.map((c) => [c.committee_id, c.name, c.label, c.total])).toEqual([["C00832949", "PETE RICKETTS VICTORY FUND", "via joint committee", 57000]]);
    expect(ri.viaJoint.total).toBe(57000);
    expect(ri.viaJoint.committees[0]!.rows.every((x) => x.committee_id === "C00832949" && x.pdf_url)).toBe(true);
    // Not added to the gifts on his own committee.
    expect(ri.employees).toMatchObject({ status: "checked", total: 0 });
  });

  it("a joint committee that transfers to more than one member is shared: its own sum, listed apart, never attributed to one member", async () => {
    const r = await committeeMoney(Q, deps(FOUR));
    expect(r.sharedJointCommittees.map((c) => [c.committee_id, c.name, c.label, [...c.transfersTo].sort()])).toEqual([["C00837518", "NRSC VICTORY", "shared joint committee", ["R000618", "S001184"]]]);
    const ri = r.members.find((m) => m.bioguide === "R000618")!;
    if (ri.viaJoint.status !== "checked") throw new Error("expected checked");
    expect(ri.viaJoint.committees.map((c) => c.committee_id)).not.toContain("C00837518");
    expect(ri.viaJoint.shared).toEqual([{ committee_id: "C00837518", name: "NRSC VICTORY" }]);
  });

  it("a joint committee that is already one of the member's own committees is not read again", async () => {
    const asked: string[][] = [];
    const own = [...committees, { committee_id: "C00832949", name: "PETE RICKETTS VICTORY FUND", designation: "J", committee_type: "N", link: "candidate" as const, candidate_ids: ["S6NE00129"] }];
    const r = await committeeMoney(Q, deps({
      ...FOUR,
      getCandidateCommittees: async () => ({ status: "ok", rows: own, fetchedAt: "t" }),
      getEmployerGifts: (q) => (asked.push([...q.committeeIds]), getEmployerGifts(q, { fetchImpl: once(employerByCommittee) })),
    }));
    expect(asked.filter((ids) => ids.includes("C00832949"))).toHaveLength(1);
    const ri = r.members.find((m) => m.bioguide === "R000618")!;
    expect(ri.employees).toMatchObject({ status: "checked", total: 57000 });
    expect(ri.viaJoint).toMatchObject({ status: "checked", total: 0, committees: [] });
  });

  it("transfers that could not be read leave the joint channel could-not-check", async () => {
    const r = await committeeMoney(Q, deps({ ...FOUR, getJointTransfers: async (q) => ({ rows: [], checked: [], truncated: [], fetchedAt: "t", unchecked: [{ committeeIds: [...q.committeeIds], reason: { status: "could_not_check", source: "fec", reason: "timeout" } }] }) }));
    expect(r.members.every((m) => m.viaJoint.status === "could_not_check")).toBe(true);
  });

  it("no FEC candidate id: both FEC channels say could not check with reason no_candidate_id, never a checked zero", async () => {
    const r = await committeeMoney(Q, deps({ legislator: async (id) => (id === "R000605" ? { ...ROUNDS, fec: [] } : PEOPLE[id] ?? null) }));
    const ro = r.members.find((m) => m.bioguide === "R000605")!;
    for (const ch of [ro.employees, ro.pac, ro.viaJoint]) expect(ch).toMatchObject({ status: "could_not_check", reason: "no_candidate_id" });
    expect(ro.lobbyists.status).toBe("checked");
    expect(r.members.find((m) => m.bioguide === "W000805")!.employees.status).toBe("checked");
  });

  it("a roster seat missing from the legislators snapshot: could not check, reason not_in_legislators, in every channel", async () => {
    const r = await committeeMoney(Q, deps({ legislator: async (id) => (id === "R000605" ? null : PEOPLE[id] ?? null) }));
    const ro = r.members.find((m) => m.bioguide === "R000605")!;
    for (const ch of [ro.employees, ro.pac, ro.viaJoint, ro.lobbyists]) expect(ch).toMatchObject({ status: "could_not_check", reason: "not_in_legislators" });
  });

  it("no candidate id for anyone: nothing is asked of FEC and every FEC channel is could-not-check, no_candidate_id", async () => {
    const asked = vi.fn();
    const r = await committeeMoney(Q, deps({
      legislator: async (id) => (PEOPLE[id] ? { ...PEOPLE[id]!, fec: [] } : null),
      getCandidateCommittees: async () => (asked(), { status: "ok", rows: committees, fetchedAt: "t" }),
    }));
    expect(asked).not.toHaveBeenCalled();
    for (const m of r.members) for (const ch of [m.employees, m.pac, m.viaJoint]) expect(ch).toMatchObject({ status: "could_not_check", reason: "no_candidate_id" });
  });

  it("keeps the channels apart: no total anywhere outside a channel, and nothing named as a combined figure", async () => {
    const r = await committeeMoney(Q, deps(FOUR));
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
    // A channel's total, or a set-apart sum inside it (memo lines, before_named, one other item type, one joint committee), or
    // one shared joint committee's own sum, or the block of committees FEC files under no candidate (the sum of its own committees
    // only, read apart from every member): each the sum of the rows beside it.
    const allowed = /^r\.(members\[\d+\]\.(employees|pac|lobbyists|viaJoint)(\.memo|\.before_named|\.otherItems\[\d+\]|\.committees\[\d+\](\.memo)?)?|sharedJointCommittees\[\d+\](\.memo)?|unattributed)$/;
    expect(totalsAt.filter((p) => !allowed.test(p))).toEqual([]);
    expect(totalsAt.some((p) => p.includes("viaJoint"))).toBe(true);
  });
});

describe("committeeMoney: joint committees FEC links to no member (decision 056)", () => {
  const CRAMER = "C00772228";
  /** The real read, then its rows relabelled to another committee id in memory (marked in each test). */
  const relabelled = (id: string): Partial<MoneyDeps> => ({
    getUnlinkedJointGifts: async (q) => {
      const r = await getUnlinkedJointGifts(q, { fetchImpl: once(unlinkedJointRows) });
      if (r.status !== "ok") return r;
      return { ...r, rows: [...r.rows, ...r.rows.map((x) => ({ ...x, sub_id: `${x.sub_id}-copy`, committee_id: id }))] };
    },
  });

  it("a J committee with no candidate id and Anthropic-employer gifts appears apart, with its own sum and each row's filing", async () => {
    const r = await committeeMoney(Q, deps(FOUR));
    if (r.unattributed.status !== "checked") throw new Error("expected checked");
    expect(r.unattributed.rows.map((c) => [c.committeeId, c.committeeName, c.designation, c.amountUsd, c.rowCount])).toEqual([[CRAMER, "TEAM CRAMER", "J", 50000, 6]]);
    const c = r.unattributed.rows[0]!;
    expect(c.rows).toHaveLength(6);
    expect(c.rows.every((x) => x.sub_id && x.date && x.amount > 0 && x.pdf_url?.startsWith("https://docquery.fec.gov/"))).toBe(true);
    expect(r.unattributed.total).toBe(50000);
  });

  it("it is credited to no member: not in any employee, joint or shared channel", async () => {
    const r = await committeeMoney(Q, deps(FOUR));
    for (const m of r.members) {
      if (m.employees.status === "checked") expect(m.employees.rows.map((x) => x.committee_id)).not.toContain(CRAMER);
      if (m.viaJoint.status === "checked") expect([...m.viaJoint.committees.map((x) => x.committee_id), ...m.viaJoint.shared.map((x) => x.committee_id)]).not.toContain(CRAMER);
    }
    expect(r.sharedJointCommittees.map((c) => c.committee_id)).not.toContain(CRAMER);
    // Nothing on a block carries a member's name, party or state.
    expect(JSON.stringify(r.unattributed)).not.toMatch(/bioguide|"party"|"state"/);
  });

  it("a shared joint committee already shown is not shown again here (in-memory: its rows relabelled to NRSC VICTORY)", async () => {
    const r = await committeeMoney(Q, deps({ ...FOUR, ...relabelled("C00837518") }));
    expect(r.sharedJointCommittees.map((c) => c.committee_id)).toEqual(["C00837518"]);
    if (r.unattributed.status !== "checked") throw new Error("expected checked");
    expect(r.unattributed.rows.map((c) => c.committeeId)).toEqual([CRAMER]);
  });

  it("a joint committee read as a member's own committee, or reached by a transfer to one, is not repeated (in-memory relabel to the Ricketts Victory Fund)", async () => {
    const r = await committeeMoney(Q, deps({ ...FOUR, ...relabelled("C00832949") }));
    if (r.unattributed.status !== "checked") throw new Error("expected checked");
    expect(r.unattributed.rows.map((c) => c.committeeId)).toEqual([CRAMER]);
    const own = [...committees, { committee_id: "C00832949", name: "PETE RICKETTS VICTORY FUND", designation: "J", committee_type: "N", link: "candidate" as const, candidate_ids: ["S6NE00129"] }];
    const r2 = await committeeMoney(Q, deps({ ...FOUR, ...relabelled("C00832949"), getCandidateCommittees: async () => ({ status: "ok", rows: own, fetchedAt: "t" }) }));
    if (r2.unattributed.status !== "checked") throw new Error("expected checked");
    expect(r2.unattributed.rows.map((c) => c.committeeId)).toEqual([CRAMER]);
  });

  it("the company's own PAC is never listed here, even if a row names it (in-memory relabel)", async () => {
    const r = await committeeMoney(Q, deps({ ...FOUR, ...relabelled("C00946111") }));
    if (r.unattributed.status !== "checked") throw new Error("expected checked");
    expect(r.unattributed.rows.map((c) => c.committeeId)).toEqual([CRAMER]);
  });

  it("a source that did not answer is could-not-check, never an empty list or $0", async () => {
    const down = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    const r = await committeeMoney(Q, deps({ ...FOUR, getUnlinkedJointGifts: (q) => getUnlinkedJointGifts(q, { fetchImpl: down, sleepImpl: async () => {} }) }));
    expect(r.unattributed).toMatchObject({ status: "could_not_check", rowsRead: [] });
    expect(r.unattributed).not.toHaveProperty("total");
  });

  it("an answer with nothing in it is an empty list: no records found", async () => {
    const r = await committeeMoney(Q, deps({ ...FOUR, getUnlinkedJointGifts: async () => ({ status: "none", fetchedAt: "t" }) }));
    expect(r.unattributed).toMatchObject({ status: "checked", total: 0, rows: [] });
  });

  it("a read cut short that kept no committee is a partial empty block, not 'no records found'", async () => {
    const r = await committeeMoney(Q, deps({ ...FOUR, getUnlinkedJointGifts: async () => ({ status: "ok", rows: [], fetchedAt: "t", truncated: { fetched: 0, reason: "page_cap" } }) }));
    expect(r.unattributed).toMatchObject({ status: "checked", total: 0, rows: [], partial: true });
  });

  it("the block cannot move any member's figure", async () => {
    const without = await committeeMoney(Q, deps({ ...FOUR, getUnlinkedJointGifts: async () => ({ status: "none", fetchedAt: "t" }) }));
    const withIt = await committeeMoney(Q, deps(FOUR));
    expect(withIt.members).toEqual(without.members);
  });

  it("joint fundraising: a transfer onto a member's A committee is read (an A committee is read like a principal one)", async () => {
    // In memory: the recorded transfers, relabelled to land on an A committee that is the only committee of the member.
    const aOnly: FecCandidateCommittee[] = [{ committee_id: "C00800623", name: "RICKETTS AUTHORIZED", designation: "A", committee_type: "S", link: "candidate", candidate_ids: ["S6NE00129"] }];
    const transfers = JSON.parse(fx("fec/schedule-a-transfers-line12-2026.json")) as { results: Record<string, unknown>[] };
    const onA = JSON.stringify({ ...transfers, results: transfers.results.map((x) => ({ ...x, committee_id: "C00800623" })) });
    const asked: string[][] = [];
    const r = await committeeMoney(Q, deps({
      members: () => [{ bioguide: "R000618", title: null }],
      getCandidateCommittees: async () => ({ status: "ok", rows: aOnly, fetchedAt: "t" }),
      getJointTransfers: (q) => (asked.push([...q.committeeIds]), getJointTransfers(q, { fetchImpl: thenEmpty(onA) })),
    }));
    expect(asked.flat()).toContain("C00800623");
    const ri = r.members[0]!;
    if (ri.viaJoint.status !== "checked") throw new Error("expected checked");
    expect(ri.viaJoint.committees.map((c) => c.committee_id)).toContain("C00832949"); // every recorded transfer was relabelled onto the one A committee
  });
});
