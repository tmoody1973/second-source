import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import { parseStatement, stringArg } from "@/lib/map/statements";
import { committeeMoney, type CommitteeMoney, type MemberMoney } from "@/lib/money/committee-money";
import { companyBySlug, type ConfirmedCompany } from "@/lib/money/companies";
import { committeeMapChecks, committeeMapLines } from "@/lib/money/map";
import type { PacEvidence } from "@/lib/money/pac-evidence";
import { resetHttpState } from "@/lib/sources/http";
import type { StreamEvent } from "@/lib/stream/events";
import { deps, FOUR, Q, recordedEvidence, STATES } from "./recorded";

// Every case runs on the real recordings (tests/fixtures/fec, tests/fixtures/lda, 2026-12-18) read through the real source functions,
// the real committeeMoney and pacEvidence, with the four-seat roster stand-in of the money tests. Variants the recordings do not
// contain are made from that real answer and labelled IN MEMORY.
const company = companyBySlug("anthropic") as ConfirmedCompany;
const PAC = "C00946111";
let money: CommitteeMoney;
let evidence: PacEvidence;

const read = async (state: keyof typeof STATES = "recorded") => committeeMoney(Q, deps({ ...FOUR, ...STATES[state] }));

beforeEach(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
  money = await read();
  evidence = (await recordedEvidence(company))!;
});
afterEach(() => vi.unstubAllEnvs());

const lines = (confirmed: boolean | null, m: CommitteeMoney = money) => committeeMapLines({ money: m, company, pac: { evidence, confirmed } });
const parsed = (ls: readonly string[]) => ls.map((l) => {
  const p = parseStatement(l.trim());
  if (!p) throw new Error(`not one statement: ${l}`);
  return p;
});
const nodes = (ls: readonly string[]) => parsed(ls).filter((p) => p.component === "MapNode");
const links = (ls: readonly string[]) => parsed(ls).filter((p) => p.component === "MapLink");
const ids = (ls: readonly string[]) => nodes(ls).map((p) => stringArg(p.args[0])!);
const member = (m: CommitteeMoney, id: string) => m.members.find((x) => x.bioguide === id)!;
const withMember = (m: CommitteeMoney, id: string, f: (x: MemberMoney) => MemberMoney): CommitteeMoney => ({ ...m, members: m.members.map((x) => (x.bioguide === id ? f(x) : x)) });
const hasPacRows = (x: MemberMoney) => x.pac.status === "checked" && x.pac.rows.length > 0;
const hasEmployeeRows = (x: MemberMoney) => x.employees.status === "checked" && x.employees.rows.length > 0;

/** The lines through the same check the model's lines pass, with the checks Task 8 hands it. */
async function check(ls: readonly string[], m: CommitteeMoney = money, confirmed: boolean | null = true, withBacking = false): Promise<StreamEvent[]> {
  const out: StreamEvent[] = [];
  const source = (async function* () { yield ls.join(""); })();
  const { backing, ...rest } = committeeMapChecks(m, { evidence, confirmed });
  for await (const e of checkStream(source, { ...rest, ...(withBacking ? { backing } : {}), maxNewNodes: 100, existingNodeIds: new Set() })) out.push(e);
  return out;
}

describe("committeeMapLines: the recordings are what the tests assume", () => {
  it("Warner has employee-gift rows and PAC rows; some member has PAC rows", () => {
    expect(hasEmployeeRows(member(money, "W000805"))).toBe(true);
    expect(money.members.some(hasPacRows)).toBe(true);
  });
});

describe("committeeMapLines: the PAC only after a person says yes", () => {
  it("unconfirmed (null): no PAC box and no line", () => {
    const ls = lines(null);
    expect(ids(ls).some((id) => id.startsWith("fec_committee:"))).toBe(false);
    expect(links(ls)).toHaveLength(0);
  });
  it("declined (false): no PAC box and no line", () => {
    const ls = lines(false);
    expect(ids(ls).some((id) => id.startsWith("fec_committee:"))).toBe(false);
    expect(links(ls)).toHaveLength(0);
  });
  it("unconfirmed: a member with only PAC rows is not drawn (the rows are not accepted)", () => {
    const only = money.members.filter((x) => hasPacRows(x) && !hasEmployeeRows(x)).map((x) => `member:${x.bioguide}`);
    for (const id of only) expect(ids(lines(null))).not.toContain(id);
  });
  it("confirmed: the PAC box, under FEC's own name for it", () => {
    const pac = nodes(lines(true)).find((p) => stringArg(p.args[0]) === `fec_committee:${PAC}`)!;
    expect(stringArg(pac.args[2])).toBe(evidence.committee.name);
  });
  it("never draws a company-to-PAC line", () => {
    for (const l of links(lines(true))) {
      expect([stringArg(l.args[0]), stringArg(l.args[1])].some((e) => e!.startsWith("client:"))).toBe(false);
    }
  });
  it("throws when the confirmed PAC is not the one the money was read with (a caller's mistake)", () => {
    const other = { ...money, company: { ...money.company, pacCommitteeId: "C00000001" } };
    expect(() => lines(true, other)).toThrow();
  });
});

describe("committeeMapLines: boxes", () => {
  it("company (its client record on the forms), committee (the roster's code and name), then members", () => {
    const ls = lines(true);
    const client = money.lobbyistsNamed[0]!.forms[0]!.client;
    const n = nodes(ls);
    expect(n[0]!.args.slice(0, 3).map((a) => stringArg(a))).toEqual([`client:${client.id}`, "organization", client.name]);
    const c = n.find((p) => stringArg(p.args[0]) === "committee:SSBK")!;
    expect(stringArg(c.args[1])).toBe("committee");
    expect(stringArg(c.args[2])).toBe(money.committee.name);
  });
  it("a committee code the roster does not have draws no committee box (IN MEMORY)", () => {
    expect(ids(lines(true, { ...money, committee: { code: "SXXX", name: null } })).some((id) => id.startsWith("committee:"))).toBe(false);
    expect(ids(lines(true, { ...money, committee: { code: "ssbk", name: "X" } })).some((id) => id.startsWith("committee:"))).toBe(false);
  });
  it("no client record on the forms: no company box (IN MEMORY: no lobbyists named)", () => {
    expect(ids(lines(true, { ...money, lobbyistsNamed: [] })).some((id) => id.startsWith("client:"))).toBe(false);
  });
  it("members: those with an employee-gift row or a PAC row the check accepts, alphabetical by last name, under the roster's name", () => {
    const ls = lines(true);
    const drawn = nodes(ls).filter((p) => stringArg(p.args[0])!.startsWith("member:"));
    const want = money.members.filter((x) => hasEmployeeRows(x) || hasPacRows(x));
    expect(drawn.length).toBe(want.length);
    const last = (id: string) => member(money, id.slice(7)).lastName!;
    const order = drawn.map((p) => stringArg(p.args[0])!);
    expect(order).toEqual([...order].sort((a, b) => last(a).localeCompare(last(b)) || a.localeCompare(b)));
    for (const p of drawn) expect(stringArg(p.args[2])).toBe(member(money, stringArg(p.args[0])!.slice(7)).name);
  });
  it("a member with only lobbyists' gifts is not drawn (IN MEMORY: Warner's FEC rows emptied, lobbyist items added)", async () => {
    const m = withMember(await read("lobbyistItems"), "W000805", (x) => ({
      ...x,
      employees: x.employees.status === "checked" ? { ...x.employees, rows: [], total: 0 } : x.employees,
      pac: x.pac.status === "checked" ? { ...x.pac, rows: [], total: 0 } : x.pac,
    }));
    const w = member(m, "W000805");
    expect(w.lobbyists.status === "checked" && w.lobbyists.rows.length > 0).toBe(true);
    expect(ids(lines(true, m))).not.toContain("member:W000805");
  });
  it("a member whose employee channel could not be read is not drawn, and nothing is drawn for them", async () => {
    const m = await read("employeesUnread");
    expect(member(m, "W000805").employees.status).toBe("could_not_check");
    const ls = lines(true, m);
    expect(ids(ls)).not.toContain("member:W000805");
    expect(ls.join("")).not.toContain("W000805");
  });
  it("a member with no FEC candidate id is not drawn", async () => {
    const m = await read("noCandidateId");
    expect(member(m, "R000605").employees.status).toBe("could_not_check");
    expect(lines(true, m).join("")).not.toContain("R000605");
  });
  it("the PAC's report unread: no member is drawn on PAC rows and no line exists", async () => {
    const m = await read("pacUnread");
    const ls = lines(true, m);
    expect(links(ls)).toHaveLength(0);
    expect(ids(ls).filter((id) => id.startsWith("member:"))).toHaveLength(0);
  });
});

describe("committeeMapLines: a PAC report read only in part", () => {
  it("members with a row in the part read keep their line (the recorded Schedule B cut at the page cap)", async () => {
    const m = await read("pacPageCap");
    expect(money.members.some((x) => x.pac.status === "checked" && x.pac.partial)).toBe(false);
    expect(member(m, "W000805").pac).toMatchObject({ status: "checked", partial: true });
    const ls = lines(true, m);
    expect(links(ls).map((l) => stringArg(l.args[1]))).toEqual(["member:R000618", "member:W000805"]);
    expect((await check(ls, m)).filter((e) => e.type !== "statements")).toEqual([]);
  });
  it("a member with no PAC row in the part read is not drawn, even with employee rows (IN MEMORY: page-cap read, Warner's PAC rows emptied)", async () => {
    const m = withMember(await read("pacPageCap"), "W000805", (x) => (x.pac.status === "checked" ? { ...x, pac: { ...x.pac, rows: [], total: 0 } } : x));
    expect(hasEmployeeRows(member(m, "W000805"))).toBe(true);
    expect(lines(true, m).join("")).not.toContain("W000805");
    // unconfirmed, the PAC is not shown, so its partial read does not matter: Warner is drawn on his employee rows
    expect(ids(lines(null, m))).toContain("member:W000805");
  });
});

describe("committeeMapChecks: what the check is handed", () => {
  it("every drawn box id is backed, under the name the line gives it, from this read only", async () => {
    const { backing } = committeeMapChecks(money, { evidence, confirmed: true });
    for (const p of nodes(lines(true))) expect(await backing(stringArg(p.args[0])!)).toBe(stringArg(p.args[2]));
  });
  it("the PAC box is not backed when the PAC is unconfirmed or declined", async () => {
    for (const confirmed of [null, false]) expect(await committeeMapChecks(money, { evidence, confirmed }).backing(`fec_committee:${PAC}`)).toBeNull();
  });
  it("ids outside this read are not backed: another member, another client, another committee, another PAC", async () => {
    const { backing } = committeeMapChecks(money, { evidence, confirmed: true });
    for (const id of ["member:X000000", "client:1", "committee:SSFI", "fec_committee:C00000001", "lobbyist:65360", "bill:s1-119"]) expect(await backing(id)).toBeNull();
  });
  it("the lines pass checkStream WITH the backing on recorded data, nothing dropped, confirmed or not", async () => {
    for (const confirmed of [true, null, false]) {
      expect((await check(lines(confirmed), money, confirmed, true)).filter((e) => e.type !== "statements")).toEqual([]);
    }
  });
  it("no FEC check unless the PAC is confirmed: a confirmed line is dropped when the check is handed null or false", async () => {
    expect(committeeMapChecks(money, { evidence, confirmed: true }).fec).toBeTypeOf("function");
    for (const confirmed of [null, false]) {
      expect(committeeMapChecks(money, { evidence, confirmed }).fec).toBeUndefined();
      const events = await check(lines(true), money, confirmed);
      expect(events.filter((e) => e.type === "link_dropped")).toHaveLength(links(lines(true)).length);
    }
    expect((await check(lines(true), money, true)).filter((e) => e.type === "link_dropped")).toEqual([]);
  });
});

describe("committeeMapLines: links", () => {
  it("one PAC-to-member line per pair, citing the first accepted row, never a name-matched end", () => {
    const ls = lines(true);
    const box = new Set(ids(ls));
    const pairs = links(ls).map((l) => `${stringArg(l.args[0])}|${stringArg(l.args[1])}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const l of links(ls)) {
      const [from, to, rel, ref] = [0, 1, 2, 3].map((i) => stringArg(l.args[i])!);
      expect([from, rel]).toEqual([`fec_committee:${PAC}`, "donated_to"]);
      expect(box.has(from) && box.has(to)).toBe(true);
      const m = member(money, to.slice(7));
      if (m.pac.status !== "checked") throw new Error("expected checked");
      const rows = m.pac.rows.filter((r) => r.date !== null).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.sub_id.localeCompare(b.sub_id));
      expect(ref).toBe(`fec:${rows[0]!.sub_id}`);
      // the row's recipient is one of this member's committees by id, and the committee's candidate ids are this member's
      const c = m.committees.find((x) => x.committee_id === rows[0]!.recipient_committee_id)!;
      expect(c.candidate_ids.some((id) => m.fecCandidateIds.includes(id))).toBe(true);
    }
  });
  it("several rows for one pair are still one line, citing the oldest row (IN MEMORY: a second, earlier copy of Warner's row)", async () => {
    const m = withMember(money, "W000805", (x) => x.pac.status !== "checked" ? x : { ...x, pac: { ...x.pac, rows: [...x.pac.rows, { ...x.pac.rows[0]!, sub_id: "1000000000000000001", date: "2025-02-03" }] } });
    const ls = lines(true, m);
    const w = links(ls).filter((l) => stringArg(l.args[1]) === "member:W000805");
    expect(w).toHaveLength(1);
    expect(stringArg(w[0]!.args[3])).toBe("fec:1000000000000000001");
    expect((await check(ls, m)).filter((e) => e.type !== "statements")).toEqual([]);
  });
  it("line count equals the boxes plus the distinct PAC and member pairs", () => {
    const ls = lines(true);
    const membersDrawn = money.members.filter((x) => hasEmployeeRows(x) || hasPacRows(x)).length;
    const pairs = money.members.filter(hasPacRows).length;
    const boxes = 1 /* company */ + 1 /* PAC */ + 1 /* committee */ + membersDrawn;
    expect(nodes(ls)).toHaveLength(boxes);
    expect(links(ls)).toHaveLength(pairs);
    expect(ls).toHaveLength(boxes + pairs);
  });
  it("a member box names the recipient committee as FEC files it", () => {
    for (const x of money.members.filter(hasPacRows)) {
      const n = nodes(lines(true)).find((p) => stringArg(p.args[0]) === `member:${x.bioguide}`)!;
      if (x.pac.status !== "checked") throw new Error("expected checked");
      const names = x.committees.filter((c) => x.pac.status === "checked" && x.pac.rows.some((r) => r.recipient_committee_id === c.committee_id)).map((c) => c.name);
      for (const name of names) expect(stringArg(n.args[3])).toContain(name);
    }
  });
  it("a sponsor-linked committee gets the sponsor label (IN MEMORY: one Warner PAC row sent to his recorded leadership PAC)", () => {
    const lead = member(money, "W000805").committees.find((c) => c.link === "sponsor")!;
    const m = withMember(money, "W000805", (x) => x.pac.status !== "checked" ? x : { ...x, pac: { ...x.pac, rows: x.pac.rows.map((r, i) => (i === 0 ? { ...r, recipient_committee_id: lead.committee_id } : r)) } });
    const n = nodes(lines(true, m)).find((p) => stringArg(p.args[0]) === "member:W000805")!;
    expect(stringArg(n.args[3])).toContain(`${lead.name} (committee sponsored by this member)`);
    // the plain campaign committee carries no sponsor label
    expect(stringArg(nodes(lines(true)).find((p) => stringArg(p.args[0]) === "member:W000805")!.args[3])).not.toContain("sponsored");
  });
  it("shared and unattributed joint committees are never a member line or named on a member box", () => {
    const text = lines(true).join("");
    const jointIds = [...money.sharedJointCommittees.map((c) => c.committee_id), ...(money.unattributed.status === "checked" ? money.unattributed.rows.map((c) => c.committeeId) : [])];
    expect(jointIds.length).toBeGreaterThan(0);
    for (const id of jointIds) expect(text).not.toContain(id);
    const jointNames = [...money.sharedJointCommittees.map((c) => c.name), ...(money.unattributed.status === "checked" ? money.unattributed.rows.map((c) => c.committeeName) : [])];
    for (const name of jointNames) expect(text).not.toContain(name);
  });
  it("a PAC row to a committee not filed under the member is not a line (IN MEMORY: recipient id changed to an unattributed joint committee)", () => {
    const jfc = money.unattributed.status === "checked" ? money.unattributed.rows[0]!.committeeId : "C00772228";
    const m = withMember(money, "W000805", (x) => x.pac.status !== "checked" ? x : { ...x, employees: { ...x.employees, status: "checked", rows: [] } as MemberMoney["employees"], pac: { ...x.pac, rows: x.pac.rows.map((r) => ({ ...r, recipient_committee_id: jfc })) } });
    const ls = lines(true, m);
    expect(links(ls).some((l) => stringArg(l.args[1]) === "member:W000805")).toBe(false);
    expect(ids(ls)).not.toContain("member:W000805");
  });
});

describe("committeeMapLines: the same check as the model's lines", () => {
  it("every line passes checkStream on recorded data: nothing dropped, nodes as written, every link solid", async () => {
    const ls = lines(true);
    const events = await check(ls);
    expect(events.filter((e) => e.type !== "statements")).toEqual([]);
    const out = events.flatMap((e) => (e.type === "statements" ? [e.text] : []));
    expect(out).toHaveLength(ls.length);
    const byName = new Map(parsed(out).map((p) => [p.name, p]));
    for (const p of parsed(ls)) {
      const got = byName.get(p.name)!;
      if (p.component === "MapNode") expect(got.args).toEqual(p.args);
      else expect(stringArg(got.args[4])).toBe("ground_truth");
    }
  });
  it("a forged link (Warner's row on another member's box) is dropped by the check", async () => {
    const ls = lines(true);
    const warner = links(ls).find((l) => stringArg(l.args[1]) === "member:W000805")!;
    const other = nodes(ls).map((p) => stringArg(p.args[0])!).find((id) => id.startsWith("member:") && id !== "member:W000805");
    const target = other ?? "member:R000605";
    const forged = `forged = MapLink(${JSON.stringify(`fec_committee:${PAC}`)}, ${JSON.stringify(target)}, "donated_to", ${warner.args[3]}, "tentative")\n`;
    const extra = other ? [] : [`rounds = MapNode("member:R000605", "member", "Mike Rounds", null, "tentative")\n`];
    const events = await check([...ls, ...extra, forged]);
    expect(events).toContainEqual(expect.objectContaining({ type: "link_dropped", from: `fec_committee:${PAC}`, to: target, reason: "record_does_not_show_link" }));
  });
  it("without the FEC checks (a model's line with no FecCheck) the same link is dropped: fail closed", async () => {
    const ls = lines(true);
    const out: StreamEvent[] = [];
    const source = (async function* () { yield ls.join(""); })();
    for await (const e of checkStream(source, { lookup: committeeMapChecks(money, { evidence, confirmed: true }).lookup, maxNewNodes: 100, existingNodeIds: new Set() })) out.push(e);
    expect(out.filter((e) => e.type === "link_dropped")).toHaveLength(links(ls).length);
  });
});

describe("committeeMapLines: stable, pure and in records-and-dates words", () => {
  it("the same input gives the same lines, and the input is not changed", () => {
    const before = JSON.stringify(money);
    const a = lines(true);
    expect(lines(true)).toEqual(a);
    expect(JSON.stringify(money)).toBe(before);
  });
  it("no banned phrase in any line, confirmed or not", () => {
    const banned = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];
    for (const c of [true, false, null]) {
      const text = lines(c).join("").toLowerCase();
      for (const b of banned) expect(text).not.toContain(b);
    }
  });
  it("no dollar figure on any box or line", () => {
    expect(lines(true).join("")).not.toMatch(/\$|USD|dollars/);
  });
});

describe("committeeMapLines: a company with no PAC set up (decision 066)", () => {
  it("draws no PAC box and no PAC line, and its checks hand over no FEC line check", () => {
    const ls = committeeMapLines({ money, company, pac: null });
    expect(ids(ls).some((id) => id.startsWith("fec_committee:"))).toBe(false);
    expect(links(ls)).toHaveLength(0);
    expect(committeeMapChecks(money, null).fec).toBeUndefined();
  });
});
