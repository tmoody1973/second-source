import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getContributionsByLobbyist, lobbyistsOnClientForms } from "@/lib/sources/lda";
import { resetHttpState } from "@/lib/sources/http";

// Real lda.gov answers recorded 2026-12-18, trimmed (contact addresses dropped): one lobbyist's LD-203 reports for 2025 and
// 2026, and five of Anthropic's 2026 LD-2 forms.
const fx = (p: string) => readFileSync(`tests/fixtures/lda/${p}`, "utf8");
const json = (body: string, status = 200) => new Response(body, { status });
const LD203 = JSON.parse(fx("contributions-lobbyist-65360.json")) as { results: { filing_year: number }[] };
const EMPTY = JSON.stringify({ count: 0, next: null, results: [] });
const noSleep = async () => {};

/** Answers each filing_year with that year's reports from the recording. */
const byYear = (async (u: URL) => {
  const y = Number(new URL(String(u)).searchParams.get("filing_year"));
  const results = LD203.results.filter((f) => f.filing_year === y);
  return json(JSON.stringify({ count: results.length, next: null, results }));
}) as unknown as typeof fetch;

beforeEach(() => {
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
});
afterEach(() => vi.unstubAllEnvs());

describe("getContributionsByLobbyist", () => {
  it("asks by the lobbyist's id and filing year, and reads each item with its form's link and posting date", async () => {
    const urls: URL[] = [];
    const r = await getContributionsByLobbyist(65360, [2026], {
      fetchImpl: (async (u: URL) => (urls.push(new URL(String(u))), byYear(u))) as typeof fetch,
    });
    expect(urls[0]!.pathname).toBe("/api/v1/contributions/");
    expect(urls[0]!.searchParams.get("lobbyist_id")).toBe("65360");
    expect(urls[0]!.searchParams.get("filing_year")).toBe("2026");
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows).toHaveLength(4);
    expect(r.rows[0]).toEqual({
      filing_uuid: "4d903138-6ae7-4171-8ab3-7dbcbfcce404",
      filing_type: "MM",
      filing_year: 2026,
      filing_period: "mid_year",
      dt_posted: "2026-07-30T13:27:51-04:00",
      filing_document_url: "https://lda.gov/filings/public/contribution/4d903138-6ae7-4171-8ab3-7dbcbfcce404/print/",
      registrant: { id: expect.any(Number), name: "BALLARD PARTNERS" },
      lobbyist: { id: 65360, name: expect.stringContaining("BALLARD") },
      contribution_type: "feca",
      contribution_type_display: "FECA",
      contributor_name: "SELF",
      payee_name: "RANDY FINE FOR CONGRESS",
      honoree_name: "Congressman Randy Fine",
      amount: 3500,
      date: "2026-06-22",
    });
  });

  it("a year-end amendment (YA) replaces the year-end report it amends: its items are read once, from the amendment", async () => {
    const r = await getContributionsByLobbyist(65360, [2025], { fetchImpl: byYear });
    if (r.status !== "ok") throw new Error("expected ok");
    const yearEnd = r.rows.filter((x) => x.filing_period === "year_end");
    expect(new Set(yearEnd.map((x) => x.filing_uuid))).toEqual(new Set(["24e0823c-1c9f-48ed-b507-70a84d17cb94"]));
    expect(yearEnd.map((x) => x.payee_name).sort()).toEqual(["ASHLEY MOODY VICTORY FUND", "COTTON MAJORITY COMMITTEE", "FEELY FOR CONGRESS", "REPUBLICAN NATIONAL COMMITTEE"]);
    expect(yearEnd[0]?.amends).toEqual(["5b2514f8-fb10-4333-b4aa-6acc7745d0a8"]);
    expect(r.rows.filter((x) => x.filing_period === "mid_year")).toHaveLength(7);
  });

  it("drops an item whose amount is not a number rather than guessing one", async () => {
    const j = JSON.parse(fx("contributions-lobbyist-65360.json"));
    const f = j.results.find((x: { filing_year: number }) => x.filing_year === 2026);
    f.contribution_items[0].amount = "";
    const r = await getContributionsByLobbyist(65360, [2026], { fetchImpl: async () => json(JSON.stringify({ count: 1, next: null, results: [f] })) });
    expect(r.status === "ok" && r.rows).toHaveLength(3);
  });

  it("none when the lobbyist filed no contribution items; could not check when a year does not answer", async () => {
    expect((await getContributionsByLobbyist(1, [2026], { fetchImpl: async () => json(EMPTY) })).status).toBe("none");
    const r = await getContributionsByLobbyist(65360, [2025, 2026], {
      sleepImpl: noSleep,
      fetchImpl: (async (u: URL) => (new URL(String(u)).searchParams.get("filing_year") === "2026" ? json("{}", 500) : byYear(u))) as typeof fetch,
    });
    expect(r).toMatchObject({ status: "could_not_check", source: "lda" });
  });

  it("never follows a next link to another host with the key", async () => {
    const r = await getContributionsByLobbyist(65360, [2026], {
      fetchImpl: async () => json(JSON.stringify({ count: 30, next: "https://evil.example/api/v1/contributions/?page=2", results: LD203.results.filter((f) => f.filing_year === 2026) })),
    });
    expect(r).toMatchObject({ status: "could_not_check", reason: "bad_request" });
  });
});

describe("LD-203 item types", () => {
  it("reads each item's type with lda.gov's own name for it (a K&L Gates lobbyist's 2026 mid-year report, recorded 2026-12-18)", async () => {
    const r = await getContributionsByLobbyist(153036, [2026], { fetchImpl: (async () => json(fx("contributions-he-9b7810a6.json"))) as unknown as typeof fetch });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows.map((i) => [i.contribution_type, i.contribution_type_display, i.amount])).toEqual([
      ["he", "Honorary Expenses", 250],
      ["he", "Honorary Expenses", 125],
    ]);
  });
});

describe("lobbyistsOnClientForms", () => {
  const forms = (async (u: URL) => (new URL(String(u)).searchParams.get("filing_year") === "2026" ? json(fx("filings-client-anthropic-2026.json")) : json(EMPTY))) as unknown as typeof fetch;

  const COMPANY = { search: "Anthropic", companyNames: ["Anthropic", "Anthropic, PBC"] };

  it("lists each lobbyist id once, with the forms that name them and the client names those forms carry", async () => {
    const r = await lobbyistsOnClientForms(COMPANY, [2025, 2026], { fetchImpl: forms });
    if (r.status !== "ok") throw new Error("expected ok");
    const by = Object.fromEntries(r.rows.map((l) => [l.id, l]));
    expect(by[65360]).toMatchObject({ name: "BRIAN BALLARD", firstQuarterNamed: "2026-Q1", firstNamedOn: "2026-01-01", clientNames: ["ANTHROPIC, PBC"] });
    expect(by[65360]?.forms.map((f) => f.filing_uuid).sort()).toEqual(["8db3955e-600c-4e0a-8944-91a7878ae110", "ca8b4015-a7ac-47e8-a198-9c6ffd429694"]);
    expect(by[153908]).toMatchObject({ firstQuarterNamed: "2026-Q2", firstNamedOn: "2026-04-01" });
    expect(new Set(r.rows.map((l) => l.id)).size).toBe(r.rows.length);
  });

  it("counts a client record only when its name is the company's, exactly or by family; any other client the substring search returned is a near client and its lobbyists are not counted", async () => {
    const r = await lobbyistsOnClientForms(COMPANY, [2025, 2026], { fetchImpl: forms });
    if (r.status !== "ok") throw new Error("expected ok");
    // lda.gov's client search is by substring: client 54583, "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC", comes back too.
    expect(r.nearClients.map(({ id, name }) => ({ id, name }))).toEqual([{ id: 54583, name: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" }]);
    // Its lobbyist (id 96834, named only on that form) is not among the company's lobbyists.
    expect(r.rows.map((l) => l.id)).not.toContain(96834);
    expect(r.rows.flatMap((l) => l.forms.map((f) => f.client.id))).not.toContain(54583);
  });

  it("the match is by name family only: given just \"Anthropic\", the \"ANTHROPIC, PBC\" records are near clients too", async () => {
    const r = await lobbyistsOnClientForms({ search: "Anthropic", companyNames: ["Anthropic"] }, [2026], { fetchImpl: forms });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.nearClients.map((c) => c.id).sort()).toEqual([54583, 70749, 72378]);
    expect(r.rows.every((l) => l.forms.every((f) => f.client.id === 59201))).toBe(true);
  });

  // Decision 067: a person confirms a near client by its lda.gov client id, never by its name; each near client says how many forms
  // lda.gov holds for it, so the person can see what ticking it would count.
  it("a client record a person confirmed by its lda.gov id counts whatever its name; each near client carries its own form count", async () => {
    const r = await lobbyistsOnClientForms({ search: "Anthropic", companyNames: ["Anthropic"], clientIds: [72378] }, [2026], { fetchImpl: forms });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows.flatMap((l) => l.forms.map((f) => f.client.id))).toContain(72378);
    expect(r.nearClients.map((c) => c.id)).toEqual([54583, 70749]);
    const filed = JSON.parse(fx("filings-client-anthropic-2026.json")) as { results: { filing_uuid: string; client?: { id: number } }[] };
    const formsOf = (id: number) => new Set(filed.results.filter((f) => f.client?.id === id).map((f) => f.filing_uuid)).size;
    for (const c of r.nearClients) expect(c.forms).toBe(formsOf(c.id));
    expect(r.nearClients.every((c) => (c.forms ?? 0) > 0)).toBe(true);
  });

  it("could not check when a year's forms do not answer", async () => {
    const r = await lobbyistsOnClientForms(COMPANY, [2025, 2026], {
      sleepImpl: noSleep,
      fetchImpl: (async (u: URL) => (new URL(String(u)).searchParams.get("filing_year") === "2025" ? json("{}", 500) : forms(u))) as typeof fetch,
    });
    expect(r.status).toBe("could_not_check");
  });
});
