// The recorded committee-money reads shared by the money tests: real recordings (tests/fixtures/fec, tests/fixtures/lda,
// 2026-12-18) read through the real source functions; only the roster and the people are small stand-ins for the 24-seat snapshot.
import { readFileSync } from "node:fs";
import type { MoneyDeps } from "@/lib/money/committee-money";
import { getCommittee, getContributionsFrom, getDisbursements, getEmployerGifts, getJointTransfers, getUnlinkedJointGifts, type FecCandidateCommittee } from "@/lib/sources/fec";
import { getContributionsByLobbyist, getOwnContributionReports, isCompany, type ClientLobbyist } from "@/lib/sources/lda";
import type { ConfirmedCompany } from "@/lib/money/companies";
import { pacEvidence, type PacEvidence } from "@/lib/money/pac-evidence";
import type { Legislator } from "@/lib/sources/legislators";

export const fx = (p: string) => readFileSync(`tests/fixtures/${p}`, "utf8");
export const json = (body: string, status = 200) => new Response(body, { status });
export const EMPTY_FEC = JSON.stringify({ results: [], pagination: { last_indexes: null } });
export const thenEmpty = (body: string) => {
  let n = 0;
  return (async () => json(n++ % 2 === 0 ? body : EMPTY_FEC)) as unknown as typeof fetch;
};

export const WARNER: Legislator = { bioguide: "W000805", fec: ["S6VA00093"], name: "Mark R. Warner", first: "Mark", last: "Warner", party: "Democrat", state: "VA", chamber: "sen", appointed: false };
export const ROUNDS: Legislator = { bioguide: "R000605", fec: ["S4SD00049"], name: "Mike Rounds", first: "Marion", last: "Rounds", nickname: "Mike", party: "Republican", state: "SD", chamber: "sen", appointed: false };
export const RICKETTS: Legislator = { bioguide: "R000618", fec: ["S6NE00129"], name: "Pete Ricketts", first: "Pete", last: "Ricketts", party: "Republican", state: "NE", chamber: "sen", appointed: false };
export const SCOTT: Legislator = { bioguide: "S001184", fec: ["H0SC01279", "S4SC00240"], name: "Tim Scott", first: "Tim", last: "Scott", party: "Republican", state: "SC", chamber: "sen", appointed: false };
export const PEOPLE: Record<string, Legislator> = { W000805: WARNER, R000605: ROUNDS, R000618: RICKETTS, S001184: SCOTT };

export const committees: FecCandidateCommittee[] = [
  { committee_id: "C00438713", name: "FRIENDS OF MARK WARNER", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S6VA00093"] },
  { committee_id: "C00412791", name: "FORWARD TOGETHER PAC", designation: "D", committee_type: "Q", link: "sponsor", candidate_ids: ["S6VA00093"] },
  { committee_id: "C00532465", name: "ROUNDS FOR SENATE", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S4SD00049"] },
  { committee_id: "C00832436", name: "PETE RICKETTS FOR SENATE", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S6NE00129"] },
  { committee_id: "C00540302", name: "TIM SCOTT FOR SENATE", designation: "P", committee_type: "S", link: "candidate", candidate_ids: ["S4SC00240"] },
];

export const lobbyist: ClientLobbyist = {
  id: 65360, name: "BRIAN BALLARD", firstQuarterNamed: "2026-Q1", firstNamedOn: "2026-01-01", clientNames: ["ANTHROPIC, PBC"],
  forms: [{ filing_uuid: "ca8b4015-a7ac-47e8-a198-9c6ffd429694", filing_type: "Q1", filing_year: 2026, filing_period: "first_quarter", client: { id: 72378, name: "ANTHROPIC, PBC" }, registrant: { id: 401104288, name: "BALLARD PARTNERS" } }],
};

/** lda.gov answers each filing_year with that year's reports only. */
export const ldaByYear = (j: { results: { filing_year: number }[] }) =>
  (async (u: URL) => {
    const y = Number(new URL(String(u)).searchParams.get("filing_year"));
    const results = j.results.filter((f) => f.filing_year === y);
    return json(JSON.stringify({ count: results.length, next: null, results }));
  }) as unknown as typeof fetch;

/** The PAC's own Schedule B: page 1, then page 2 when asked with page 1's last_indexes, then an empty page. */
export const scheduleB = (async (u: URL) => {
  const at = new URL(String(u)).searchParams.get("last_index");
  return json(at === null ? fx("fec/schedule-b-C00946111-2026-page1.json") : at === "4090120261595617356" ? fx("fec/schedule-b-C00946111-2026-page2.json") : EMPTY_FEC);
}) as unknown as typeof fetch;

/** Employer rows by committee: Warner's committee and the Pete Ricketts Victory Fund answer with their recordings. */
export const employerByCommittee = (async (u: URL) => {
  const ids = new URL(String(u)).searchParams.getAll("committee_id");
  const has = (id: string) => ids.includes(id);
  return json(has("C00832949") ? fx("fec/schedule-a-employer-anthropic-C00832949.json") : has("C00438713") ? fx("fec/schedule-a-employer-anthropic-C00438713.json") : EMPTY_FEC);
}) as unknown as typeof fetch;
/** The recorded Anthropic-employer gifts to two J committees, answered as one page of the query that names no committee. */
export const unlinkedJointRows = (async () => {
  const [a, b] = ["C00772228", "C00487207"].map((id) => JSON.parse(fx(`fec/schedule-a-joint-employer-anthropic-${id}.json`)) as { results: unknown[] });
  return json(JSON.stringify({ results: [...a!.results, ...b!.results], pagination: { last_indexes: { last_index: "1" } } }));
}) as unknown as typeof fetch;
export const once = (f: typeof fetch) => {
  const seen = new Set<string>();
  return (async (u: URL) => {
    const k = String(u);
    if (seen.has(k)) return json(EMPTY_FEC);
    seen.add(k);
    return f(u);
  }) as unknown as typeof fetch;
};

export const deps = (over: Partial<MoneyDeps> = {}): Partial<MoneyDeps> => ({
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
/** The recorded lobbying forms kept as lda.ts's lobbyistsOnClientForms keeps them: only forms whose client is one of the asked
 *  names (isCompany); every other client record is a near client, and its lobbyists are in no list. The plain stub above keeps the
 *  recorded lobbyist whatever is asked; the resolver path (decision 066), which asks only the typed name, needs the real rule. */
export const byClientName: MoneyDeps["lobbyistsOnClientForms"] = async (q, years) => {
  const r = await deps().lobbyistsOnClientForms!(q, years);
  if (r.status !== "ok") return r;
  const counts = (c: { id: number; name: string }) => isCompany(c.name, q.companyNames) || (q.clientIds ?? []).includes(c.id); // decision 067: or confirmed by id
  const kept = r.rows.map((l) => ({ ...l, forms: l.forms.filter((f) => counts(f.client)) })).filter((l) => l.forms.length > 0);
  const droppedForms = r.rows.flatMap((l) => l.forms).filter((f) => !counts(f.client));
  // Each dropped client's form count, from the recorded forms (by filing uuid); the stub's own near client has no forms recorded.
  const dropped = droppedForms.map((f) => ({ ...f.client, forms: new Set(droppedForms.filter((x) => x.client.id === f.client.id).map((x) => x.filing_uuid)).size }));
  const nearClients = [...new Map([...r.nearClients, ...dropped].map((c) => [c.id, c])).values()].sort((a, b) => a.id - b.id);
  return kept.length === 0 ? { status: "none", fetchedAt: r.fetchedAt, nearClients } : { ...r, rows: kept, nearClients };
};
export const FOUR = { members: () => ["W000805", "R000605", "R000618", "S001184"].map((bioguide) => ({ bioguide, title: null })) };
export const Q = { committeeCode: "SSBK", company: { clientName: "Anthropic", employerSpellings: ["ANTHROPIC"], pacCommitteeId: "C00946111" }, since: "2025-01-01" };

/** The PAC evidence read through the real source functions from the recorded FEC committee record and the company's own LD-203s. */
export const recordedEvidence = (co: ConfirmedCompany): Promise<PacEvidence | null> =>
  pacEvidence(co, {
    getCommittee: (id) => getCommittee(id, { fetchImpl: (async () => json(fx("fec/committee-C00946111.json"))) as unknown as typeof fetch }),
    getOwnReports: (names, years) => getOwnContributionReports(names, years, {
      fetchImpl: (async (u: URL) => json(fx(`lda/contributions-registrant-anthropic-${new URL(String(u)).searchParams.get("filing_year")}-own.json`))) as unknown as typeof fetch,
      sleepImpl: async () => {},
    }),
  }, new Date("2026-12-18T00:00:00Z"));

// The board states the recordings do not contain, made IN MEMORY by handing the real committeeMoney a reader that fails, stops at a
// page cap or leaves an id out (each labelled); every other read in these states is the real recording.
export const unreadFec = { status: "could_not_check", source: "fec", reason: "rate_limited" } as const;
export const OTHER: ClientLobbyist = { ...lobbyist, id: 153908, name: "OTHER LOBBYIST", firstQuarterNamed: "2026-Q2", firstNamedOn: "2026-04-01" };

/** IN MEMORY: lobbyist items added to the recorded reports (the recording ties none to these four senators), as the money tests do. */
export const withLobbyistItems = (): Partial<MoneyDeps> => {
  const j = JSON.parse(fx("lda/contributions-lobbyist-65360.json"));
  const base = j.results.find((f: { filing_year: number }) => f.filing_year === 2026).contribution_items[0];
  const toWarner = { payee_name: "FRIENDS OF MARK WARNER", honoree_name: "Senator Mark Warner" };
  for (const f of j.results as { filing_year: number; filing_type: string; contribution_items: object[] }[]) {
    if (f.filing_year === 2025 && f.filing_type === "YA") f.contribution_items.push({ ...base, ...toWarner, amount: "2000.00", date: "2025-06-01" });
    if (f.filing_year === 2026) f.contribution_items.push(
      { ...base, ...toWarner, amount: "3300.00", date: "2026-03-02" },
      { ...base, ...toWarner, contribution_type: "me", contribution_type_display: "Meeting Expenses", amount: "800.00", date: "2026-03-04" },
    );
  }
  return { getContributionsByLobbyist: (id, years) => getContributionsByLobbyist(id, years, { fetchImpl: ldaByYear(j) }) };
};

export const STATES: Record<string, Partial<MoneyDeps>> = {
  lobbyistItems: withLobbyistItems(),
  /** IN MEMORY: the first recorded employee row with its filing image removed. */
  employeeUnlinked: { getEmployerGifts: async (q) => {
    const g = await getEmployerGifts(q, { fetchImpl: once(employerByCommittee) });
    return { ...g, rows: g.rows.map((x, i) => (i === 0 ? { ...x, pdf_url: null } : x)) };
  } },
  /** IN MEMORY: every recorded employee row with its filing image removed: found, but nothing counted. */
  employeeAllUnlinked: { getEmployerGifts: async (q) => {
    const g = await getEmployerGifts(q, { fetchImpl: once(employerByCommittee) });
    return { ...g, rows: g.rows.map((x) => ({ ...x, pdf_url: null })) };
  } },
  recorded: {},
  employeesUnread: { getEmployerGifts: async () => ({ rows: [], employersAsFiled: [], checked: [], truncated: [], fetchedAt: "t", unchecked: [{ committeeIds: ["C00438713", "C00412791"], reason: unreadFec }] }) },
  jointUnread: { getJointTransfers: async (q) => ({ rows: [], checked: [], truncated: [], fetchedAt: "t", unchecked: [{ committeeIds: [...q.committeeIds], reason: unreadFec }] }) },
  pacUnread: { getDisbursements: async () => unreadFec },
  lobbyistsUnread: { lobbyistsOnClientForms: async () => ({ status: "could_not_check", source: "lda", reason: "rate_limited", nearClients: [] }) },
  committeesUnread: { getCandidateCommittees: async () => unreadFec },
  noCandidateId: { legislator: async (id) => (id === "R000605" ? { ...ROUNDS, fec: [] } : PEOPLE[id] ?? null) },
  notInLegislators: { legislator: async (id) => (id === "R000605" ? null : PEOPLE[id] ?? null) },
  pacPageCap: { getDisbursements: (q) => getDisbursements({ ...q, maxPages: 1 }, { fetchImpl: scheduleB }) },
  oneLobbyistUnread: {
    lobbyistsOnClientForms: async () => ({ status: "ok", rows: [lobbyist, OTHER], fetchedAt: "t", nearClients: [] }),
    getContributionsByLobbyist: async (id, years) => (id === OTHER.id ? { status: "could_not_check", source: "lda", reason: "rate_limited" } : deps().getContributionsByLobbyist!(id, years)),
  },
  unattributedUnread: { getUnlinkedJointGifts: async () => unreadFec },
  /** IN MEMORY: the receiving committees' Schedule A cut at the page cap after the first three rows, none of them on these
   *  members' committees: the part not read may hold their rows. */
  pacReceivedPageCap: { getContributionsFrom: async (q) => {
    const r = await getContributionsFrom(q, { fetchImpl: thenEmpty(fx("fec/contributions-from-C00946111.json")) });
    return r.status === "ok" ? { ...r, rows: r.rows.slice(0, 3), truncated: { fetched: 3, reason: "page_cap" as const } } : r;
  } },
  pacReceivedUnread: { getContributionsFrom: async () => unreadFec },
  unattributedPageCapEmpty: { getUnlinkedJointGifts: async () => ({ status: "ok", rows: [], fetchedAt: "t", truncated: { fetched: 0, reason: "page_cap" } }) },
};
