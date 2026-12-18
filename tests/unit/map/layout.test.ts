// Task 24a: the map reads left to right, one column per kind: bill, organization, lobbying firm, lobbyists.
import { describe, expect, it } from "vitest";
import type { LinkView, NodeView } from "@/lib/map/display";
import { BOX_H, BOX_W, columnOf, mapScene, NOTE_H, ROW_GAP, TOP_ORGS, type MapScene } from "@/lib/map/layout";

const node = (id: string, kind: string, label = id): NodeView => ({ id, kind, label, tier: "tentative" });
let n = 0;
/** A solid link with its filing's facts, as the server stamps them (lib/map/check-stream.ts). */
const filed = (from: string, to: string, relationship: string, o: Partial<LinkView> = {}): LinkView => ({
  from, to, relationship, recordRef: `lda:00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`, tier: "ground_truth",
  filedPeriod: "Q2 2025", filedDate: "2025-07-20", onBehalfOf: false, selfFiled: false, ...o,
});

// The NO FAKES map as the live answer drew it on 2026-12-17 (names and ids from the filings; amounts as filed).
const BILL = node("bill:s1367-119", "bill", "S. 1367 NO FAKES Act of 2025");
const NVG = node("registrant:76833", "lobbying_firm", "NVG, LLC");
const GETTY = node("client:61382", "organization", "GETTY IMAGES INC.");
const AAIM = node("client:204666", "organization", "AMERICAN ASSOCIATION OF INDEPENDENT MUSIC");
const PIN = node("client:61226", "organization", "PINTEREST, INC.");
const noFakes = (): { nodes: NodeView[]; links: LinkView[] } => ({
  nodes: [NVG, GETTY, AAIM, PIN, BILL],
  links: [
    filed(NVG.id, GETTY.id, "hired", { filedUsd: 40000, filedKind: "income", filedFirm: 76833, filedClient: 61382 }),
    filed(NVG.id, AAIM.id, "hired", { filedUsd: 20000, filedKind: "income", filedFirm: 76833, filedClient: 204666 }),
    filed(GETTY.id, BILL.id, "lobbied_on", { filedUsd: 40000, filedKind: "income", filedFirm: 76833, filedClient: 61382 }),
    filed(AAIM.id, BILL.id, "lobbied_on", { filedUsd: 20000, filedKind: "income", filedFirm: 76833, filedClient: 204666 }),
    // Pinterest files for itself: the filing's client_self_select is true
    filed(PIN.id, BILL.id, "lobbied_on", { filedUsd: 200000, filedKind: "expenses", filedFirm: 401108841, filedClient: 61226, selfFiled: true }),
  ],
});

const box = (s: MapScene, id: string) => {
  const b = s.boxes.find((x) => x.id === id);
  if (!b) throw new Error(`no box ${id}`);
  return b;
};
const ids = (s: MapScene) => s.boxes.map((b) => b.id);
const placedOf = (s: MapScene) => new Map(s.boxes.map((b) => [b.id, { x: b.x, y: b.y }]));

describe("columns", () => {
  it("one column per kind, left to right: bill, organization, lobbying firm, lobbyist", () => {
    expect(["bill", "organization", "lobbying_firm", "lobbyist"].map(columnOf)).toEqual([0, 1, 2, 3]);
    expect(columnOf("member")).toBe(0);
    expect(columnOf("committee")).toBe(0);
    expect(columnOf("lead")).toBe(4);
  });

  it("lays the NO FAKES map out bill, then organizations, then the firm, and the bill is the first box", () => {
    const { nodes, links } = noFakes();
    const s = mapScene(nodes, links);
    expect(box(s, BILL.id).x).toBeLessThan(box(s, GETTY.id).x);
    expect(box(s, GETTY.id).x).toBe(box(s, PIN.id).x);
    expect(box(s, GETTY.id).x).toBeLessThan(box(s, NVG.id).x);
    const first = [...s.boxes].sort((a, b) => a.x - b.x || a.y - b.y)[0];
    expect(first?.id).toBe(BILL.id);
  });

  it("no two boxes overlap", () => {
    const { nodes, links } = noFakes();
    const bs = mapScene(nodes, links).boxes;
    for (const a of bs) for (const b of bs) if (a !== b) expect(Math.abs(a.x - b.x) >= BOX_W || Math.abs(a.y - b.y) >= BOX_H, `${a.id} ${b.id}`).toBe(true);
  });
});

describe("in-house filers", () => {
  const SELF_R = node("registrant:401108841", "lobbying_firm", "PINTEREST, INC.");
  const hiredSelf = (selfFiled: boolean) => filed(SELF_R.id, PIN.id, "hired", { filedUsd: 200000, filedKind: "expenses", filedFirm: 401108841, filedClient: 61226, selfFiled });

  it("one box with an in-house tag when the filing marks the client as the registrant itself", () => {
    const { nodes, links } = noFakes();
    const s = mapScene([...nodes, SELF_R], [...links, hiredSelf(true)]);
    expect(ids(s)).not.toContain(SELF_R.id);
    expect(box(s, PIN.id).inHouse).toBe(true);
    expect(box(s, PIN.id).merged).toEqual([SELF_R.id]);
    expect(s.routes.some((r) => r.from === r.to)).toBe(false); // the filing that joins them is not drawn as a loop
  });

  it("never merges on the name: same name, filing not self-filed, two boxes", () => {
    const s = mapScene([PIN, SELF_R], [hiredSelf(false)]);
    expect(ids(s).sort()).toEqual([PIN.id, SELF_R.id].sort());
    expect(box(s, PIN.id).inHouse).toBe(false);
  });

  it("tags the organization in-house from its own self-filed filing when no registrant box is drawn", () => {
    const { nodes, links } = noFakes();
    expect(box(mapScene(nodes, links), PIN.id).inHouse).toBe(true);
    expect(box(mapScene(nodes, links), GETTY.id).inHouse).toBe(false);
  });

  it("a dashed link never merges or tags", () => {
    const s = mapScene([PIN, SELF_R], [{ ...hiredSelf(true), tier: "tentative" }]);
    expect(ids(s)).toContain(SELF_R.id);
    expect(box(s, PIN.id).inHouse).toBe(false);
  });
});

describe("a box counts only filings that name it as the client (review C1)", () => {
  // R files for itself (client C) and, as a firm, for an outside client D.
  const R = node("registrant:500", "lobbying_firm", "ACME TRADE GROUP");
  const C = node("client:600", "organization", "ACME TRADE GROUP");
  const D = node("client:700", "organization", "ACME AFFILIATE");
  const self = filed(R.id, C.id, "hired", { filedUsd: 100000, filedKind: "expenses", filedFirm: 500, filedClient: 600, selfFiled: true });
  const forD = filed(R.id, D.id, "hired", { filedUsd: 30000, filedKind: "income", filedFirm: 500, filedClient: 700 });

  it("a merged in-house box leaves out what its registrant was paid by another client", () => {
    const s = mapScene([R, C, D], [self, forD]);
    expect(box(s, C.id).amountUsd).toBe(100000);
    expect(box(s, D.id).amountUsd).toBe(30000);
  });

  it("a registrant that files for itself and for others stays a firm, with no figure from its clients' filings", () => {
    const bill = node("bill:s1367-119", "bill");
    const s = mapScene([R, D, bill], [forD, filed(R.id, bill.id, "lobbied_on", { filedUsd: 100000, filedKind: "expenses", filedFirm: 500, filedClient: 600, selfFiled: true })]);
    expect(box(s, R.id).inHouse).toBe(true); // the tag stays: one of its filings is its own
    expect(box(s, R.id).column).toBe(2);
    expect(box(s, R.id).amountUsd).toBeNull();
  });

  it("a registrant box drawn only through its own self-filed filings is an organization with its own figure", () => {
    const bill = node("bill:s1367-119", "bill");
    const s = mapScene([R, bill], [filed(R.id, bill.id, "lobbied_on", { filedUsd: 100000, filedKind: "expenses", filedFirm: 500, filedClient: 600, selfFiled: true })]);
    expect(box(s, R.id).column).toBe(1);
    expect(box(s, R.id).amountUsd).toBe(100000);
  });
});

describe("an in-house filer is one box through any line its own filing backs (review I2)", () => {
  const R = node("registrant:401108841", "lobbying_firm", "PINTEREST, INC.");
  const C = node("client:61226", "organization", "PINTEREST, INC.");
  const bill = node("bill:s1367-119", "bill", "S. 1367");
  const own = { filedUsd: 200000, filedKind: "expenses" as const, filedFirm: 401108841, filedClient: 61226, selfFiled: true, recordRef: "lda:98e5f9ac-0000-0000-0000-000000000001" };
  it("merges on two lobbied_on lines with no hired line, counts the filing once and draws one line", () => {
    const s = mapScene([R, C, bill], [filed(R.id, bill.id, "lobbied_on", own), filed(C.id, bill.id, "lobbied_on", own)]);
    expect(s.boxes.map((b) => b.id).sort()).toEqual([bill.id, C.id]);
    expect(box(s, C.id).amountUsd).toBe(200000);
    expect(box(s, C.id).inHouseRef).toBe(own.recordRef);
    expect(s.routes.filter((r) => r.from === C.id && r.to === bill.id)).toHaveLength(1);
  });
});

describe("one line per filing between two boxes: the solid one wins over a dashed copy", () => {
  const R = node("registrant:401108841", "lobbying_firm", "PINTEREST, INC.");
  const C = node("client:61226", "organization", "PINTEREST, INC.");
  const bill = node("bill:s1367-119", "bill", "S. 1367");
  const own = { filedUsd: 200000, filedKind: "expenses" as const, filedFirm: 401108841, filedClient: 61226, selfFiled: true, recordRef: "lda:98e5f9ac-0000-0000-0000-000000000002" };
  it("a merged box's dashed line drawn before its solid line on the same filing: the one line drawn is solid", () => {
    const dashed = { ...filed(C.id, bill.id, "lobbied_on", own), tier: "tentative" as const };
    const solid = filed(R.id, bill.id, "lobbied_on", own);
    const hired = filed(R.id, C.id, "hired", own);
    for (const order of [[dashed, solid, hired], [hired, solid, dashed]]) {
      const lines = mapScene([R, C, bill], order).routes.filter((r) => r.from === C.id && r.to === bill.id);
      expect(lines.map((r) => r.link.tier)).toEqual(["ground_truth"]);
    }
  });
  it("the same two boxes and filing, dashed then solid, with no merge: one solid line", () => {
    const firm = node("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)");
    const org = node("client:70592", "organization", "FANUC AMERICA CORPORATION");
    const solid = filed(firm.id, org.id, "hired", { filedFirm: 76855, filedClient: 70592 });
    const lines = mapScene([firm, org], [{ ...solid, tier: "tentative" }, solid]).routes;
    expect(lines.map((r) => r.link.tier)).toEqual(["ground_truth"]);
  });
});

describe("an amendment replaces the report it amends, as in the panel (review I1)", () => {
  const firm = node("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)");
  const org = node("client:70592", "organization", "FANUC AMERICA CORPORATION");
  const q2 = { filedFirm: 76855, filedClient: 70592, filedKind: "income" as const };
  it("counts only the latest amendment of a quarter's report", () => {
    const report = filed(firm.id, org.id, "hired", { ...q2, filedUsd: 40000, filedType: "Q2", filedDate: "2025-07-20" });
    const amended = filed(firm.id, org.id, "hired", { ...q2, filedUsd: 45000, filedType: "2A", filedDate: "2025-09-01" });
    expect(box(mapScene([firm, org], [report, amended]), org.id).amountUsd).toBe(45000);
  });
  it("two amendments posted the same day: the later-posted one counts, by the full posting time as the panel compares it, in either order", () => {
    const morning = filed(firm.id, org.id, "hired", { ...q2, filedUsd: 41000, filedType: "2A", filedDate: "2025-09-01", filedPosted: "2025-09-01T09:00:00-04:00" });
    const evening = filed(firm.id, org.id, "hired", { ...q2, filedUsd: 45000, filedType: "2A", filedDate: "2025-09-01", filedPosted: "2025-09-01T15:30:00-04:00" });
    expect(box(mapScene([firm, org], [morning, evening]), org.id).amountUsd).toBe(45000);
    expect(box(mapScene([firm, org], [evening, morning]), org.id).amountUsd).toBe(45000);
  });
  it("keeps two quarters' reports apart", () => {
    const a = filed(firm.id, org.id, "hired", { ...q2, filedUsd: 40000, filedType: "Q2" });
    const b = filed(firm.id, org.id, "hired", { ...q2, filedUsd: 30000, filedType: "Q3", filedPeriod: "Q3 2025" });
    expect(box(mapScene([firm, org], [a, b]), org.id).amountUsd).toBe(70000);
  });
});

// Ruling 5 (2026-12-18, decisions 038 and 039): a bill question's organization column follows the rank the server wrote on each
// client box's own statement, top to bottom, unfolded.
describe("organizations in a bill question's rank order", () => {
  it("orders the column by the boxes' rank, not dollars, shows every organization, and keeps others after them by dollars", () => {
    const { nodes, links } = noFakes();
    const ranks = new Map([[AAIM.id, 1], [GETTY.id, 2]]);
    const s = mapScene(nodes.map((n) => (ranks.has(n.id) ? { ...n, rank: ranks.get(n.id) } : n)), links);
    const orgs = s.boxes.filter((b) => b.column === 1).sort((a, b) => a.y - b.y);
    expect(orgs.map((b) => b.id)).toEqual([AAIM.id, GETTY.id, PIN.id]);
    expect(s.more).toBeNull();
  });
  it("more than TOP_ORGS ranked organizations are all shown, with no fold", () => {
    const orgs = Array.from({ length: TOP_ORGS + 3 }, (_, i) => node(`client:${i + 1}`, "organization", `ORG ${i + 1}`));
    const s = mapScene(orgs.map((o, i) => ({ ...o, rank: orgs.length - i })), []);
    expect(s.boxes.filter((b) => b.column === 1)).toHaveLength(TOP_ORGS + 3);
    expect(s.boxes.filter((b) => b.column === 1).sort((a, b) => a.y - b.y)[0]?.id).toBe(`client:${TOP_ORGS + 3}`);
    expect(s.more).toBeNull();
  });
});

describe("organizations ranked by reported dollars", () => {
  it("orders the column by the dollars on their own filings, each filing counted once", () => {
    const { nodes, links } = noFakes();
    const s = mapScene(nodes, links);
    const orgs = s.boxes.filter((b) => b.column === 1).sort((a, b) => a.y - b.y);
    expect(orgs.map((b) => b.id)).toEqual([PIN.id, GETTY.id, AAIM.id]);
    // Getty's one filing backs two lines (hired, lobbied_on): $40,000, not $80,000
    expect(box(s, GETTY.id).amountUsd).toBe(40000);
    expect(box(s, PIN.id).amountUsd).toBe(200000);
  });

  it("uses the panel's counting rules: a repeated amount counts once, on-behalf-of stays out", () => {
    const a = node("client:1", "organization", "A");
    const f = node("registrant:9", "lobbying_firm", "F");
    const same = { filedUsd: 10000, filedKind: "income" as const, filedFirm: 9, filedClient: 1 };
    const s = mapScene([a, f], [filed(f.id, a.id, "hired", same), filed(f.id, a.id, "hired", { ...same, filedDate: "2025-08-01" })]);
    expect(box(s, a.id).amountUsd).toBe(10000);
    const obo = mapScene([a, f], [filed(f.id, a.id, "hired", { ...same, onBehalfOf: true })]);
    expect(box(obo, a.id).amountUsd).toBeNull();
  });

  it("no amount on any filing: no figure, never $0", () => {
    const s = mapScene([GETTY, NVG], [filed(NVG.id, GETTY.id, "hired", { filedFirm: 76833, filedClient: 61382 })]);
    expect(box(s, GETTY.id).amountUsd).toBeNull();
  });

  it(`shows the top ${TOP_ORGS}, the rest behind "+ N more", and all of them when asked`, () => {
    const f = node("registrant:9", "lobbying_firm", "F");
    const orgs = Array.from({ length: 8 }, (_, i) => node(`client:${i + 1}`, "organization", `ORG ${i + 1}`));
    const links = orgs.map((o, i) => filed(f.id, o.id, "hired", { filedUsd: (i + 1) * 1000, filedKind: "income", filedFirm: 9, filedClient: i + 1 }));
    const s = mapScene([f, ...orgs], links);
    expect(s.boxes.filter((b) => b.column === 1)).toHaveLength(TOP_ORGS);
    expect(ids(s)).not.toContain("client:1"); // the two smallest are behind the button
    expect(s.more).toMatchObject({ hidden: 2, expanded: false });
    const all = mapScene([f, ...orgs], links, { allOrgs: true });
    expect(all.boxes.filter((b) => b.column === 1)).toHaveLength(8);
    expect(all.more).toMatchObject({ hidden: 0, expanded: true });
    expect(mapScene(noFakes().nodes, noFakes().links).more).toBeNull();
  });

  it("a firm drawn only for hidden organizations is hidden with them; a firm with no lines yet stays", () => {
    const big = node("registrant:9", "lobbying_firm", "BIG");
    const small = node("registrant:8", "lobbying_firm", "SMALL");
    const lone = node("registrant:7", "lobbying_firm", "LONE");
    const orgs = Array.from({ length: 7 }, (_, i) => node(`client:${i + 1}`, "organization", `ORG ${i + 1}`));
    const links = orgs.map((o, i) => filed(i === 0 ? small.id : big.id, o.id, "hired", { filedUsd: (i + 1) * 1000, filedKind: "income", filedFirm: i === 0 ? 8 : 9, filedClient: i + 1 }));
    const s = mapScene([big, small, lone, ...orgs], links);
    expect(ids(s)).not.toContain(small.id);
    expect(ids(s)).toContain(big.id);
    expect(ids(s)).toContain(lone.id);
  });
});

describe("lobbyists fold under their firm", () => {
  const lob = (i: number) => node(`lobbyist:${i}`, "lobbyist", `LOBBYIST ${i}`);
  const withLobbyists = () => {
    const { nodes, links } = noFakes();
    return { nodes: [...nodes, lob(1), lob(2)], links: [...links, filed(NVG.id, "lobbyist:1", "lists_lobbyist"), filed(NVG.id, "lobbyist:2", "lists_lobbyist")] };
  };

  it("are hidden and counted on the firm until it is opened", () => {
    const { nodes, links } = withLobbyists();
    const s = mapScene(nodes, links);
    expect(ids(s)).not.toContain("lobbyist:1");
    expect(box(s, NVG.id).folded).toBe(2);
    const open = mapScene(nodes, links, { opened: new Set([NVG.id]) });
    expect(box(open, "lobbyist:1").column).toBe(3);
    expect(box(open, "lobbyist:1").x).toBeGreaterThan(box(open, NVG.id).x);
    expect(box(open, NVG.id).folded).toBe(0);
  });
});

describe("while boxes stream in", () => {
  it("boxes already drawn keep their place as more arrive, and new ones join the end of their column", () => {
    const { nodes, links } = noFakes();
    const before = mapScene(nodes.slice(0, 3), []);
    const after = mapScene(nodes, links, { placed: placedOf(before) });
    for (const b of before.boxes) expect({ x: box(after, b.id).x, y: box(after, b.id).y }, b.id).toEqual({ x: b.x, y: b.y });
  });

  it("once the stream ends the order is computed again from the records", () => {
    const { nodes, links } = noFakes();
    const early = mapScene([GETTY, AAIM], []);
    const streaming = mapScene(nodes, links, { placed: placedOf(early) });
    const settled = mapScene(nodes, links);
    expect(box(streaming, PIN.id).y).toBeGreaterThan(box(streaming, GETTY.id).y);
    expect(box(settled, PIN.id).y).toBeLessThan(box(settled, GETTY.id).y);
  });

  it("the column of a box depends only on its kind (and the in-house tag), however the boxes arrived", () => {
    const { nodes, links } = noFakes();
    const a = mapScene(nodes, links);
    const b = mapScene([...nodes].reverse(), [...links].reverse());
    for (const x of a.boxes) expect(box(b, x.id).column).toBe(x.column);
  });
});

// Quality review 12 (missing test 8): a box with a family note under it is NOTE_H taller, so the next box in its column keeps the
// full row gap below the note.
describe("a family note's room", () => {
  it("leaves at least ROW_GAP between a family note and the next box in the column", () => {
    const fam = (id: number, rank: number, notDrawn: number): NodeView => ({ id: `client:${id}`, kind: "organization", label: "ACME", tier: "tentative", rank, familyForms: 5, familyRecords: 3, notDrawn });
    const nodes = [fam(1, 1, 0), fam(2, 2, 1), { id: "client:3", kind: "organization", label: "OTHER", tier: "tentative", rank: 3, familyForms: 2, familyRecords: 1, notDrawn: 0 } as NodeView];
    const s = mapScene(nodes, []);
    const [a, b, c] = ["client:1", "client:2", "client:3"].map((id) => s.boxes.find((x) => x.id === id));
    expect(b?.familyEnd).toBe(true);
    expect(a?.familyEnd).toBeUndefined();
    expect((c?.y ?? 0) - ((b?.y ?? 0) + BOX_H + NOTE_H)).toBeGreaterThanOrEqual(ROW_GAP);
  });
});
