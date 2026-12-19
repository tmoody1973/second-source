import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { committeeBoard } from "@/lib/money/board";
import { committeeMoney, type CommitteeMoney } from "@/lib/money/committee-money";
import { companyBySlug, type ConfirmedCompany } from "@/lib/money/companies";
import type { PacEvidence } from "@/lib/money/pac-evidence";
import { UNATTRIBUTED_LABEL, UNATTRIBUTED_NOTE } from "@/lib/money/channels";
import { committeeBoardProps, type BoardCell, type CommitteeBoardProps, type PacCell } from "@/lib/openui/committee-board-schema";
import { resetHttpState } from "@/lib/sources/http";
import { NO_MEMBER_UNCONFIRMED } from "@/lib/money/board/words";
import { deps, FOUR, Q, recordedEvidence } from "./recorded";

// Every case here runs on the real recordings (tests/fixtures/fec, tests/fixtures/lda, 2026-12-18) read through the real source
// functions and the real committeeMoney and pacEvidence; the roster is the four-seat stand-in of the money tests.
const company = companyBySlug("anthropic") as ConfirmedCompany;
let money: CommitteeMoney;
let evidence: PacEvidence;

beforeEach(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
  money = await committeeMoney(Q, deps(FOUR));
  evidence = (await recordedEvidence(company))!;
});
afterEach(() => vi.unstubAllEnvs());

const board = (confirmed: boolean | null, plain = false, m: CommitteeMoney = money) => committeeBoard({ money: m, company, pac: { evidence, confirmed }, plain });
const row = (p: CommitteeBoardProps, id: string) => p.rows.find((r) => r.bioguideId === id)!;
const figure = (c: BoardCell) => {
  if (c.kind !== "figure") throw new Error(`expected a figure, got ${c.kind}`);
  return c;
};
const pacFigure = (c: PacCell) => {
  if (c.kind !== "figure") throw new Error(`expected a figure, got ${c.kind}`);
  return c;
};

describe("committeeBoard: rows", () => {
  it("parses against the schema the board component will register", () => {
    for (const confirmed of [null, true, false]) for (const plain of [false, true]) expect(() => committeeBoardProps.parse(board(confirmed, plain))).not.toThrow();
  });

  it("one row per seat, alphabetical by last name, each with ids, name, party, state and the three columns", () => {
    const p = board(true);
    expect(p.rows.map((r) => r.bioguideId)).toEqual(["R000618", "R000605", "S001184", "W000805"]); // Ricketts, Rounds, Scott, Warner
    expect(row(p, "W000805")).toMatchObject({ name: "Mark R. Warner", party: "Democrat", state: "VA" });
    for (const r of p.rows) for (const k of ["employees", "viaJoint", "pac", "lobbyists"] as const) expect(r).toHaveProperty(k);
    expect(p.columns.map((c) => c.key)).toEqual(["employees", "pac", "lobbyists"]);
  });

  it("an employee figure is the channel's own total and lists every counted row with its own filing address", () => {
    const w = money.members.find((m) => m.bioguide === "W000805")!;
    if (w.employees.status !== "checked") throw new Error("expected checked");
    const cell = figure(row(board(true), "W000805").employees);
    expect(cell.amountUsd).toBe(w.employees.total);
    expect(cell.rowCount).toBe(w.employees.rows.length);
    expect(cell.sourceRefs.map((s) => s.ref)).toEqual(w.employees.rows.map((x) => `fec:${x.sub_id}`));
    expect(cell.sourceRefs.every((s) => s.url.startsWith("https://docquery.fec.gov/"))).toBe(true);
    expect(cell.unlinkedRows).toBe(w.employees.unlinked.count);
  });

  it("a joint committee that transferred to one member is a second line in the employee column, by its own name and id, never added", () => {
    const r = row(board(true), "R000618");
    expect(r.viaJoint.committees).toEqual([{ committeeId: "C00832949", name: "PETE RICKETTS VICTORY FUND", amountUsd: 57000, rowCount: expect.any(Number) }]);
    expect(figure(r.viaJoint.cell).amountUsd).toBe(57000);
    expect(r.employees).toEqual({ kind: "none" }); // his own committee: the source answered with nothing, and 57,000 is not added to it
  });

  it("a confirmed PAC: each figure as the PAC filed it, opening the PAC's own Schedule B rows, with the receiving committee's own name", () => {
    const p = board(true);
    const w = pacFigure(row(p, "W000805").pac);
    expect(w.amountUsd).toBe(2500);
    expect(w.sourceRefs).toEqual([expect.objectContaining({ ref: expect.stringMatching(/^fec:/), url: expect.stringMatching(/^https:\/\/docquery\.fec\.gov\//), amountUsd: 2500 })]);
    expect(w.recipients).toEqual([{ committeeId: "C00438713", name: "FRIENDS OF MARK WARNER", sponsoredByMember: false }]);
    expect(pacFigure(row(p, "R000605").pac).amountUsd).toBe(1500);
    expect(p.columns.find((c) => c.key === "pac")!.says).toContain("as the PAC filed it");
  });

  it("the lobbyists' column is tagged 'name on form'", () => {
    expect(board(true).columns.find((c) => c.key === "lobbyists")!.tag).toBe("name on form");
  });
});

describe("committeeBoard: the PAC waits for a person (rule 3)", () => {
  const pacSubIds = () => money.members.flatMap((m) => (m.pac.status === "checked" ? [...m.pac.rows, ...m.pac.memo.rows, ...m.pac.unlinked.rows] : [])).map((x) => x.sub_id);

  it("not answered: every PAC cell is waiting; the other columns still show; no PAC row read before the answer appears", () => {
    expect(pacSubIds().length).toBeGreaterThan(0); // the money was read with the PAC id, so the guard is real
    const p = board(null);
    expect(p.rows.every((r) => r.pac.kind === "waiting_for_confirmation")).toBe(true);
    expect(figure(row(p, "W000805").employees).amountUsd).toBeGreaterThan(0);
    expect(figure(row(p, "R000618").viaJoint.cell).amountUsd).toBe(57000);
    const text = JSON.stringify(p);
    for (const id of pacSubIds()) expect(text).not.toContain(id);
    expect(p.details.pacCrossCheck).toBeNull();
    expect(p.apart.lines.some((l) => l.column === "pac")).toBe(false);
    expect(p.pacQuestion!.answer).toBe("waiting");
    expect(p.labels.waiting).toBe("Waiting for you to confirm the PAC");
  });

  it("answered no: every PAC cell says the person did not confirm, in plain words, and shows no figure", () => {
    for (const plain of [false, true]) {
      const p = board(false, plain);
      expect(p.rows.every((r) => r.pac.kind === "not_confirmed")).toBe(true);
      expect(p.labels.notConfirmed).toMatch(/not the company's/);
      const text = JSON.stringify(p);
      for (const id of pacSubIds()) expect(text).not.toContain(id);
      expect(p.details.pacCrossCheck).toBeNull();
    }
  });

  it("the question carries what each filing said, and never says the PAC is the company's", () => {
    const q = board(null).pacQuestion!;
    expect(q).toMatchObject({ committeeId: "C00946111", grade: evidence.grade, question: "Is this PAC Anthropic's?" });
    expect(q.sources.map((s) => s.source)).toEqual(["fec", "ld203"]);
    expect(q.sources[0]!.text).toContain("FEC lists this committee as affiliated with ANTHROPIC PBC");
    const ld = q.sources[1]!;
    if (evidence.listedOnCompanyLd203.length > 0) {
      expect(ld.says).toBe("names_it");
      expect(ld.refs.map((r) => r.ref)).toEqual(evidence.listedOnCompanyLd203.map((l) => `lda:${l.filingUuid}`));
    }
    expect(JSON.stringify(q)).not.toMatch(/Anthropic's PAC|owned|controls/i);
  });

  it("refuses a confirmation for a PAC other than the one the money was read with", () => {
    const other = { ...money, company: { ...money.company, pacCommitteeId: "C00000001" } };
    expect(() => board(true, false, other)).toThrow(/C00946111/);
  });
});

describe("committeeBoard: blocks under the table", () => {
  it("a joint committee that transferred to several members appears once, in shared, never in a member row (Review Focus 7)", () => {
    const p = board(true);
    if (p.shared.result.kind !== "checked") throw new Error("expected checked");
    expect(p.shared.result).not.toHaveProperty("partial");
    expect(p.shared.result.committees.map((c) => [c.committeeId, c.name, c.membersTransferredTo])).toEqual([["C00837518", "NRSC VICTORY", 2]]);
    expect(p.shared.result.committees[0]!.cell).toEqual({ kind: "none" }); // its reports carry no counted row: the builder says none
    expect(p.shared.label).toBe("shared joint committee");
    const rows = JSON.stringify(p.rows);
    expect(rows).not.toContain("C00837518");
    expect(rows).not.toContain("NRSC VICTORY");
    const shared = money.sharedJointCommittees[0]!;
    for (const x of shared.rows) expect(rows).not.toContain(x.sub_id);
    expect(JSON.stringify(p).split("C00837518").length - 1).toBe(1); // its id once, on the shared block
  });

  it("joint committees FEC links to no member: only in details, the exported label, a count and no dollar sum, alphabetical", () => {
    const p = board(true);
    const u = p.details.unattributed;
    expect(u.label).toBe(UNATTRIBUTED_LABEL);
    expect(u.note).toBe(UNATTRIBUTED_NOTE);
    if (u.result.kind !== "checked") throw new Error("expected checked");
    expect(u.result.committeeCount).toBe(1);
    // Q asks "ANTHROPIC" only: the one "ANTHROPIC PBC" row FEC returned with it is not counted (filedUnder, decision 066).
    expect(u.result.committees.map((c) => [c.committeeId, c.committeeName, c.amountUsd, c.rowCount])).toEqual([["C00772228", "TEAM CRAMER", 40000, 5]]);
    expect(Object.keys(u.result)).not.toContain("amountUsd");
    expect(JSON.stringify(p.rows)).not.toContain("C00772228");
    expect(JSON.stringify(p.shared)).not.toContain("C00772228");
  });

  it("how this was counted: employer spellings, near clients, lobbyists' gifts that matched no member, the PAC cross-check only when confirmed", () => {
    const p = board(true);
    expect(p.details.employersAsFiled).toEqual(money.employersAsFiled);
    expect(p.details.nearClients).toEqual([{ id: 54583, name: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" }]);
    // Near client 54583 sits outside Anthropic's confirmed client names, so the count says the not-counted lobbyists are left out.
    expect(p.details.giftsMatchingNoMember).toEqual({ kind: "checked", count: money.lobbyistGiftsElsewhere, waiting: NO_MEMBER_UNCONFIRMED[0] });
    expect(p.details.pacCrossCheck?.rows.find((r) => r.bioguideId === "R000605")).toEqual({ bioguideId: "R000605", name: "Mike Rounds", result: { kind: "figure", amountUsd: 1500 } });
    expect(p.details.pacCrossCheck?.rows.find((r) => r.bioguideId === "S001184")?.result).toEqual({ kind: "none" }); // nothing on his side: none, from the builder
    expect(p.details.howCounted.length).toBeGreaterThan(0);
    // Visitors read this: no data-layer code names (minor fix a).
    for (const plain of [false, true]) expect(board(true, plain).details.howCounted.join(" ")).not.toMatch(/before_named|otherItems|unlinked|type feca/);
  });

  // Final review Important 4: Anthropic as set up has no client question, yet lda.gov listed near client 54583, whose lobbyists were
  // never read. A lobbyists cell that would say "no records found" says not counted instead (rule 5), in words for a confirmed company.
  it("a company set up with a near client: no lobbyists cell reads none; it is not counted, with words that point to no question", () => {
    expect(money.nearClients.map((c) => c.id)).toEqual([54583]);
    const without = { ...money, nearClients: [] };
    for (const plain of [false, true]) {
      for (const confirmed of [null, true, false] as const) {
        const p = board(confirmed, plain);
        const before = board(confirmed, plain, without);
        expect(before.rows.some((r) => r.lobbyists.kind === "none")).toBe(true); // the recordings do have such cells
        expect(p.rows.some((r) => r.lobbyists.kind === "none")).toBe(false);
        p.rows.forEach((r, i) => {
          const was = before.rows[i]!;
          expect(r.lobbyists).toEqual(was.lobbyists.kind === "none" && !was.lobbyists.partial ? { kind: "not_counted" } : was.lobbyists);
          expect({ ...r, lobbyists: null }).toEqual({ ...was, lobbyists: null }); // the other columns are unchanged
        });
        expect(p.clientQuestion).toBeNull();
        const words = [p.labels.notCounted, p.details.giftsMatchingNoMember.kind === "checked" ? (p.details.giftsMatchingNoMember.waiting ?? "") : ""].join(" ");
        expect(p.labels.notCounted).toMatch(/1 client/);
        expect(words).not.toMatch(/as typed|answer|tick|question/i);
        expect(committeeBoardProps.safeParse(p).success).toBe(true);
      }
    }
  });

  it("footer: the seats and the roster's own date, where it comes from, and that the three are never added", () => {
    const p = board(true);
    expect(p.footer).toMatchObject({ seats: 4, rosterAsOf: money.rosterAsOf });
    expect(p.footer.lines[0]).toBe(`4 seats as listed by congress-legislators on ${money.rosterAsOf}; not a record of who spoke at any hearing.`);
    expect(p.footer.lines.join(" ")).toMatch(/congress-legislators snapshot/);
    expect(p.footer.lines.join(" ")).toMatch(/never added/);
  });

  it("footer: true whether or not a column is sorted, in both wordings: alphabetical is only the opening order, a sort is not a ranking", () => {
    for (const plain of [false, true]) {
      const lines = board(true, plain).footer.lines;
      const alpha = lines.filter((l) => /alphabetical/i.test(l));
      expect(alpha.length, plain ? "plain" : "detailed").toBe(1);
      expect(alpha[0]).toMatch(/\b(opens|open|start|starts)\b/i);
      expect(alpha[0]).toMatch(/sort/i);
      expect(alpha[0]).toMatch(/not a ranking|not rank/i);
    }
  });
});

describe("committeeBoard: no total across channels", () => {
  it("no key in the props adds channels or names a combined figure", () => {
    const keys: string[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
        keys.push(k);
        walk(x);
      }
    };
    for (const c of [null, true, false]) walk(board(c));
    expect(keys.filter((k) => /total|sum|combined|grand|overall|all ?channels/i.test(k))).toEqual([]);
    expect(Object.keys(committeeBoardProps.shape).filter((k) => /total|sum/i.test(k))).toEqual([]);
  });

  it("does not change the money it is given", () => {
    const before = structuredClone(money);
    for (const c of [null, true, false]) for (const plain of [false, true]) board(c, plain);
    expect(money).toEqual(before);
  });
});

describe("committeeBoard: a company resolved by its spellings has no PAC set up (decision 066)", () => {
  // The recorded money read with no PAC id, as a resolved company's is: its PAC channel was never asked.
  const noPac = () => committeeBoard({ money: { ...money, company: { ...money.company, pacCommitteeId: undefined }, members: money.members.map((m) => ({ ...m, pac: { status: "not_asked" as const, reason: "no PAC committee id was given for the company" } })) }, company: { ...company, candidatePac: undefined }, pac: null, plain: false });

  it("every PAC cell says no PAC is set up, there is no PAC question, and it parses", () => {
    for (const plain of [false, true]) {
      const p = committeeBoard({ money, company, pac: null, plain });
      expect(() => committeeBoardProps.parse(p)).not.toThrow();
    }
    const p = noPac();
    expect(p.rows.every((r) => r.pac.kind === "no_pac")).toBe(true);
    expect(p.pacQuestion).toBeNull();
    expect(p.details.pacCrossCheck).toBeNull();
    expect(p.caveats.map((c) => c.key)).toContain("no_pac");
    expect(p.caveats.map((c) => c.key)).not.toContain("pac_unconfirmed");
    expect(p.caveats.map((c) => c.key)).not.toContain("pac_declined");
    expect(p.labels.noPac).toMatch(/No PAC/);
    expect(p.saved.pacCaveat).toBeNull();
  });

  it("never says no records found or waiting for a PAC it does not look for", () => {
    const p = noPac();
    const text = JSON.stringify({ rows: p.rows, caveats: p.caveats, pacQuestion: p.pacQuestion, saved: p.saved.pacCaveat }); // what is drawn
    expect(text).not.toContain("Waiting for you to confirm the PAC");
    expect(text).not.toMatch(/answered (yes|no)/);
  });
});
