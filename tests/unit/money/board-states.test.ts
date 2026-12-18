import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { committeeBoard } from "@/lib/money/board";
import { committeeMoney, type CommitteeMoney, type MoneyDeps } from "@/lib/money/committee-money";
import { companyBySlug, type ConfirmedCompany } from "@/lib/money/companies";
import type { PacEvidence } from "@/lib/money/pac-evidence";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { getDisbursements, getEmployerGifts } from "@/lib/sources/fec";
import { resetHttpState } from "@/lib/sources/http";
import { getContributionsByLobbyist, type ClientLobbyist } from "@/lib/sources/lda";
import type { Legislator } from "@/lib/sources/legislators";
import { deps, employerByCommittee, FOUR, fx, ldaByYear, lobbyist, once, PEOPLE, Q, recordedEvidence, ROUNDS, scheduleB } from "./recorded";

// The states the recordings do not contain, made IN MEMORY by handing the real committeeMoney a reader that fails, stops at a page
// cap or leaves an id out (each labelled below); every other read in these cases is the real recording.
const company = companyBySlug("anthropic") as ConfirmedCompany;
const unreadFec = { status: "could_not_check", source: "fec", reason: "rate_limited" } as const;
const OTHER: ClientLobbyist = { ...lobbyist, id: 153908, name: "OTHER LOBBYIST", firstQuarterNamed: "2026-Q2", firstNamedOn: "2026-04-01" };

/** IN MEMORY: lobbyist items added to the recorded reports (the recording ties none to these four senators), as the money tests do. */
const withLobbyistItems = (): Partial<MoneyDeps> => {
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

const STATES: Record<string, Partial<MoneyDeps>> = {
  lobbyistItems: withLobbyistItems(),
  /** IN MEMORY: the first recorded employee row with its filing image removed. */
  employeeUnlinked: { getEmployerGifts: async (q) => {
    const g = await getEmployerGifts(q, { fetchImpl: once(employerByCommittee) });
    return { ...g, rows: g.rows.map((x, i) => (i === 0 ? { ...x, pdf_url: null } : x)) };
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
  unattributedPageCapEmpty: { getUnlinkedJointGifts: async () => ({ status: "ok", rows: [], fetchedAt: "t", truncated: { fetched: 0, reason: "page_cap" } }) },
};

let evidence: PacEvidence;
const money: Record<string, CommitteeMoney> = {};

beforeAll(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
  evidence = (await recordedEvidence(company))!;
  // Each read starts with a fresh limiter, as one live board would: twelve reads in a row would wait on FEC's per-minute cap.
  for (const [k, over] of Object.entries(STATES)) {
    resetHttpState();
    money[k] = await committeeMoney(Q, deps({ ...FOUR, ...over }));
  }
});
afterAll(() => vi.unstubAllEnvs());

const board = (state: string, confirmed: boolean | null = true, plain = false, e: PacEvidence = evidence) =>
  committeeBoard({ money: money[state]!, company, pac: { evidence: e, confirmed }, plain });
const rows = (p: CommitteeBoardProps) => p.rows;
const all = (e: PacEvidence = evidence) =>
  Object.keys(STATES).flatMap((s) => [null, true, false].flatMap((c) => [false, true].map((plain) => ({ name: `${s} ${c} ${plain ? "plain" : "detailed"}`, p: board(s, c, plain, e) }))));

describe("could not check is never 'no records' and never $0 (Review Focus 1, rule 5)", () => {
  const cases: [string, string, (r: CommitteeBoardProps["rows"][number]) => { kind: string }][] = [
    ["employees", "employeesUnread", (r) => r.employees],
    ["via joint committee", "jointUnread", (r) => r.viaJoint.cell],
    ["PAC", "pacUnread", (r) => r.pac],
    ["lobbyists", "lobbyistsUnread", (r) => r.lobbyists],
  ];
  it.each(cases)("%s: an unread channel is could_not_check with a reason, no amount, in both wordings", (_, state, cell) => {
    for (const plain of [false, true]) {
      const p = board(state, true, plain);
      const hit = rows(p).map(cell).filter((c) => c.kind === "could_not_check");
      expect(hit.length).toBeGreaterThan(0);
      for (const c of hit) {
        expect(c).not.toHaveProperty("amountUsd");
        expect(c).toMatchObject({ reason: expect.any(String), note: expect.stringMatching(/could not/i) });
        expect(JSON.stringify(c)).not.toMatch(/no records found|\$0/i);
      }
    }
  });

  it("employees: only the member whose committee went unread is could_not_check; the others keep their answer", () => {
    const p = board("employeesUnread");
    expect(p.rows.find((r) => r.bioguideId === "W000805")!.employees.kind).toBe("could_not_check");
    expect(p.rows.find((r) => r.bioguideId === "R000605")!.employees.kind).toBe("none");
  });

  it("a committee list that could not be read leaves every money cell could_not_check, never none", () => {
    for (const r of board("committeesUnread").rows) for (const c of [r.employees, r.viaJoint.cell, r.pac, r.lobbyists]) expect(c.kind).toBe("could_not_check");
  });

  it("no FEC candidate id, or a seat missing from the legislators list: could_not_check with the fixed reason, said in plain words", () => {
    for (const [state, reason] of [["noCandidateId", "no_candidate_id"], ["notInLegislators", "not_in_legislators"]] as const) {
      const ro = board(state, true, true).rows.find((r) => r.bioguideId === "R000605")!;
      for (const c of [ro.employees, ro.viaJoint.cell, ro.pac]) expect(c).toMatchObject({ kind: "could_not_check", reason });
      expect((ro.employees as { note: string }).note).not.toContain(reason);
    }
  });

  it("lobbyists' gifts that matched no member: could_not_check when lda.gov's forms or the committee list could not be read, never a count", () => {
    for (const state of ["lobbyistsUnread", "committeesUnread", "notInLegislators"]) for (const plain of [false, true]) {
      const g = board(state, true, plain).details.giftsMatchingNoMember;
      expect(g, state).toMatchObject({ kind: "could_not_check", reason: expect.any(String), note: expect.stringMatching(/could not/i) });
      expect(g).not.toHaveProperty("count");
    }
  });

  it("lobbyists' gifts that matched no member: partial when a lobbyist's reports went unread", () => {
    expect(board("oneLobbyistUnread").details.giftsMatchingNoMember).toMatchObject({ kind: "checked", partial: true });
    expect(board("recorded").details.giftsMatchingNoMember).not.toHaveProperty("partial");
  });

  it("the shared joint-committee block: could_not_check when no member's transfers were read, never an empty list", () => {
    for (const state of ["jointUnread", "committeesUnread"]) for (const plain of [false, true]) {
      const s = board(state, true, plain).shared.result;
      expect(s, state).toMatchObject({ kind: "could_not_check", reason: expect.any(String), note: expect.stringMatching(/could not/i) });
      expect(s).not.toHaveProperty("committees");
    }
  });

  it("the shared joint-committee block: partial when one member's transfers could not be read, the committees found still listed", () => {
    const s = board("noCandidateId").shared.result;
    if (s.kind !== "checked") throw new Error("expected checked");
    expect(s.partial).toBe(true);
    expect(s.committees.map((c) => c.committeeId)).toEqual(["C00837518"]);
  });

  it("the unattributed block that could not be read is could_not_check, with no count", () => {
    const u = board("unattributedUnread").details.unattributed.result;
    expect(u.kind).toBe("could_not_check");
    expect(u).not.toHaveProperty("committeeCount");
  });
});

describe("partial reads are marked, and a partial none is never 'no records found'", () => {
  it("a PAC report cut at the page cap: figures marked partial; a member on the unread page is a partial none", () => {
    const p = board("pacPageCap");
    expect(p.rows.find((r) => r.bioguideId === "R000605")!.pac).toEqual({ kind: "none", partial: true }); // Rounds is on page 2
    const figures = p.rows.map((r) => r.pac).filter((c) => c.kind === "figure");
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.every((c) => (c as { partial?: true }).partial === true)).toBe(true);
    expect(p.labels.partialNone).not.toMatch(/^no records found$/i);
    expect(p.caveats.map((c) => c.key)).toContain("partial");
  });

  it("one lobbyist's reports unread: the lobbyists' column is partial and the lobbyist is named in details", () => {
    const p = board("oneLobbyistUnread");
    expect(p.rows.every((r) => r.lobbyists.kind !== "could_not_check" && (r.lobbyists as { partial?: true }).partial === true)).toBe(true);
    expect(p.details.unreadLobbyists).toEqual([{ id: 153908, name: "OTHER LOBBYIST", reason: "rate_limited" }]);
  });

  it("an unattributed read cut short with nothing kept is a partial empty block, not 'none'", () => {
    expect(board("unattributedPageCapEmpty").details.unattributed.result).toEqual({ kind: "checked", committeeCount: 0, committees: [], partial: true });
  });
});

describe("lobbyists' gifts and rows set apart (in-memory items on the recorded reports)", () => {
  it("a counted lobbyist's gift opens its own lda.gov form; earlier gifts and other item types are apart, never in the figure", () => {
    const p = board("lobbyistItems");
    const w = p.rows.find((r) => r.bioguideId === "W000805")!.lobbyists;
    if (w.kind !== "figure") throw new Error("expected figure");
    expect(w).toMatchObject({ amountUsd: 3300, rowCount: 1 });
    expect(w.sourceRefs[0]).toMatchObject({ ref: expect.stringMatching(/^lda:/), url: expect.stringMatching(/^https:\/\/lda\.gov\//), label: expect.stringContaining("BRIAN BALLARD") });
    const apart = p.apart.lines.filter((l) => l.column === "lobbyists").map((l) => [l.kind, l.type, l.amountUsd]);
    expect(apart).toEqual([["before_named", null, 2000], ["other_type", "Meeting Expenses", 800]]);
    expect(p.caveats.map((c) => c.key)).toEqual(expect.arrayContaining(["name_on_form", "apart"]));
  });

  it("a gift whose form has no payee names the honoree as the honoree, never as the payee (in-memory: payee blanked)", () => {
    const m = money.lobbyistItems!;
    const blanked: CommitteeMoney = {
      ...m,
      members: m.members.map((x) => x.lobbyists.status !== "checked" ? x
        : { ...x, lobbyists: { ...x.lobbyists, rows: x.lobbyists.rows.map((r) => ({ ...r, payee_name: null })) } }),
    };
    const w = committeeBoard({ money: blanked, company, pac: { evidence, confirmed: true }, plain: false }).rows.find((r) => r.bioguideId === "W000805")!.lobbyists;
    if (w.kind !== "figure") throw new Error("expected figure");
    expect(w.sourceRefs[0]!.label).toBe("BRIAN BALLARD, honoree Senator Mark Warner");
  });

  it("a row with no filing link is counted nowhere and listed in details by its record", () => {
    const p = board("employeeUnlinked");
    const w = p.rows.find((r) => r.bioguideId === "W000805")!.employees;
    if (w.kind !== "figure") throw new Error("expected figure");
    expect(w.unlinkedRows).toBe(1);
    // The same in-memory edit also drops the link of the first row read for the Ricketts joint committee.
    const mine = p.details.unlinked.filter((u) => u.bioguideId === "W000805");
    expect(mine).toEqual([{ bioguideId: "W000805", name: "Mark R. Warner", column: "employees", count: 1, refs: [expect.stringMatching(/^fec:/)] }]);
    expect(w.sourceRefs.map((s) => s.ref)).not.toContain(mine[0]!.refs[0]);
    expect(p.details.unlinked.find((u) => u.bioguideId === "R000618")).toMatchObject({ column: "viaJoint", count: 1 });
  });
});

describe("recipient committees by id (decision 057)", () => {
  it("a PAC gift to a committee the member sponsors names that committee and says it is sponsored by this member (in-memory: Warner's row relabelled to his leadership PAC)", () => {
    const m = money.recorded!;
    const relabelled: CommitteeMoney = {
      ...m,
      members: m.members.map((x) => x.bioguide !== "W000805" || x.pac.status !== "checked" ? x
        : { ...x, pac: { ...x.pac, rows: x.pac.rows.map((r) => ({ ...r, recipient_committee_id: "C00412791", recipient_name: "FORWARD TOGETHER PAC" })) } }),
    };
    const p = committeeBoard({ money: relabelled, company, pac: { evidence, confirmed: true }, plain: false });
    const w = p.rows.find((r) => r.bioguideId === "W000805")!.pac;
    if (w.kind !== "figure") throw new Error("expected figure");
    expect(w.recipients).toEqual([{ committeeId: "C00412791", name: "FORWARD TOGETHER PAC", sponsoredByMember: true }]);
    expect(w.sourceRefs[0]!.label).toContain("committee sponsored by this member");
    expect(p.caveats.map((c) => c.key)).toContain("sponsored");
  });

  it("alphabetical by the roster's last name, not the last word of the name (in-memory people, no FEC ids)", async () => {
    const people: Record<string, Legislator> = {
      C001113: { bioguide: "C001113", fec: [], name: "Catherine Cortez Masto", first: "Catherine", last: "Cortez Masto", party: "Democrat", state: "NV", chamber: "sen", appointed: false },
      H000601: { bioguide: "H000601", fec: [], name: "Bill Hagerty", first: "Bill", last: "Hagerty", party: "Republican", state: "TN", chamber: "sen", appointed: false },
    };
    const m = await committeeMoney(Q, deps({ members: () => [{ bioguide: "H000601", title: null }, { bioguide: "C001113", title: null }], legislator: async (id) => people[id] ?? null }));
    const p = committeeBoard({ money: m, company, pac: { evidence, confirmed: null }, plain: false });
    expect(p.rows.map((r) => r.bioguideId)).toEqual(["C001113", "H000601"]);
  });
});

describe("wording (Review Focus 2, rule 4)", () => {
  const BANNED = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];

  it("the shared caveat speaks of members' committees, never of money given to a person (minor fix c)", () => {
    for (const plain of [false, true]) {
      const t = board("recorded", true, plain).caveats.find((c) => c.key === "shared")!.text;
      expect(t).toMatch(/committees/);
      expect(t).not.toMatch(/transferred to more than one member\b/);
    }
  });

  it("no string the builder produces, in any state, answer or wording, holds a banned phrase", () => {
    const grades: PacEvidence[] = [
      evidence,
      { ...evidence, fec: { status: "could_not_check", reason: "timeout" }, ld203: { status: "read", reportsRead: 2, mentionsPac: false }, listedOnCompanyLd203: [], unread: ["fec"], grade: "not_graded" },
      { ...evidence, fec: { status: "read", mentionsCompany: false }, ld203: { status: "read", reportsRead: 2, mentionsPac: false }, listedOnCompanyLd203: [], unread: [], grade: "name_only" },
      { ...evidence, ld203: { status: "could_not_check", reason: "page_cap" }, listedOnCompanyLd203: [], unread: ["ld203"], grade: "one_source" },
    ]; // in-memory grades: the recordings hold only the two-filings case
    for (const e of grades) for (const { name, p } of all(e)) {
      const text = JSON.stringify(p).toLowerCase();
      for (const b of BANNED) expect(text.includes(b), `${name}: "${b}"`).toBe(false);
    }
  });
});

describe("the plain-words version (\"Everyone\")", () => {
  const TEXT = new Set(["note", "text", "says", "heading", "gradeText", "answerText", "question", "lines", "howCounted", "labels", "label", "plain", "caveats", "tag"]);
  const facts = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(facts) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !TEXT.has(k)).map(([k, x]) => [k, facts(x)])) : v;

  it("carries the same facts as the detailed version", () => {
    for (const s of Object.keys(STATES)) for (const c of [null, true, false]) expect(facts(board(s, c, true))).toEqual(facts(board(s, c, false)));
  });

  it("drops no caveat: every caveat the detailed props carry has a plain-words counterpart, and every caveat the data holds is listed", () => {
    const detected = (p: CommitteeBoardProps): string[] => {
      const cells = JSON.stringify({ rows: p.rows, shared: p.shared, u: p.details.unattributed, g: p.details.giftsMatchingNoMember });
      const u = p.details.unattributed.result;
      return [
        cells.includes('"kind":"could_not_check"') && "could_not_check",
        cells.includes('"partial":true') && "partial",
        p.details.nearClients.length > 0 && "near_client",
        p.shared.result.kind === "checked" && p.shared.result.committees.length > 0 && "shared",
        (u.kind === "could_not_check" || u.committeeCount > 0 || u.partial) && "unattributed",
        p.pacQuestion.answer === "waiting" && "pac_unconfirmed",
        p.pacQuestion.answer === "no" && "pac_declined",
        p.details.near.length > 0 && "near",
        p.details.unlinked.length > 0 && "unlinked",
        p.details.unreadLobbyists.length > 0 && "unread_lobbyists",
        p.apart.lines.length > 0 && "apart",
        p.rows.some((r) => r.lobbyists.kind === "figure") && "name_on_form",
      ].filter((k): k is string => typeof k === "string");
    };
    for (const s of Object.keys(STATES)) for (const c of [null, true, false]) {
      const [d, pl] = [board(s, c, false), board(s, c, true)];
      const keys = d.caveats.map((x) => x.key);
      expect(keys, s).toEqual(expect.arrayContaining(detected(d)));
      expect(pl.caveats.map((x) => x.key), s).toEqual(keys);
      for (const x of pl.caveats) expect(x.text.length).toBeGreaterThan(0);
    }
  });
});
